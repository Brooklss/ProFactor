// Local SQLite (node:sqlite) for fast reads, optionally mirrored to a free Turso database
// so the data survives on hosts whose disk is wiped on restart (like Render's free plan).
//
// Without TURSO_DATABASE_URL this is plain local SQLite, exactly as before.
// With it:
//   - at startup, if Turso has data, the local copy is rebuilt from Turso (Turso is the source of truth)
//   - if Turso is empty and the local file has data, the local data is uploaded once (migration)
//   - every write is applied locally right away and then sent to Turso in order, in the background
import { DatabaseSync } from 'node:sqlite';

const READ = /^\s*(SELECT|PRAGMA|WITH\s[\s\S]*?\bSELECT\b(?![\s\S]*\b(INSERT|UPDATE|DELETE)\b))/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function openDB(file, schema, { tables, url = process.env.TURSO_DATABASE_URL, token = process.env.TURSO_AUTH_TOKEN, log = console } = {}) {
  const local = new DatabaseSync(file);
  local.exec(schema);
  if (!url) return { db: local, remote: null, flush: async () => { } };

  const { createClient } = await import('@libsql/client');
  const remote = createClient({ url, authToken: token, intMode: 'number' });
  await remote.executeMultiple(schema.replace(/^\s*PRAGMA[^;]*;/gim, ''));

  const count = async t => Number((await remote.execute(`SELECT COUNT(*) AS n FROM ${t}`)).rows[0].n);
  let remoteRows = 0;
  for (const t of tables) remoteRows += await count(t);
  const localRows = tables.reduce((s, t) => s + local.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0);

  if (remoteRows > 0) {
    // rebuild the local copy from Turso
    local.exec('BEGIN');
    try {
      for (const t of tables) {
        local.exec(`DELETE FROM ${t}`);
        const rs = await remote.execute(`SELECT * FROM ${t}`);
        if (!rs.rows.length) continue;
        const cols = rs.columns;
        const have = new Set(local.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name));
        for (const c of cols) if (!have.has(c)) local.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`);
        const ins = local.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
        for (const r of rs.rows) ins.run(...cols.map((c, i) => r[i] ?? null));
      }
      local.exec('COMMIT');
    } catch (e) { local.exec('ROLLBACK'); throw e; }
    log.log(`Database: loaded ${remoteRows} rows from Turso`);
  } else if (localRows > 0) {
    // first run against an empty Turso database: upload what we have
    for (const t of tables) {
      const rows = local.prepare(`SELECT * FROM ${t}`).all();
      if (!rows.length) continue;
      const cols = Object.keys(rows[0]);
      const sql = `INSERT OR REPLACE INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`;
      for (let i = 0; i < rows.length; i += 100)
        await remote.batch(rows.slice(i, i + 100).map(r => ({ sql, args: cols.map(c => r[c] ?? null) })), 'write');
    }
    log.log(`Database: uploaded ${localRows} local rows to Turso`);
  } else log.log('Database: Turso connected (empty)');

  // ---- write mirroring ----
  const queue = [];
  let running = null;
  const push = (sql, args) => { queue.push({ sql, args }); if (!running) running = drain().finally(() => { running = null; }); };
  async function drain() {
    let wait = 1000;
    while (queue.length) {
      const batch = queue.slice(0, 50);
      try {
        await remote.batch(batch, 'write');
        queue.splice(0, batch.length); wait = 1000;
      } catch (e) {
        if (/SQLITE_|SQL_PARSE|constraint/i.test(`${e.code} ${e.message}`)) {
          // a statement Turso rejects: send one by one and skip only the bad one
          for (const s of batch) {
            try { await remote.execute(s); } catch (e2) {
              if (!/SQLITE_|SQL_PARSE|constraint/i.test(`${e2.code} ${e2.message}`)) throw e2;
              log.warn('Turso skipped a write:', e2.message);
            }
            queue.shift();
          }
        } else {
          log.warn(`Turso unreachable (${e.message}); retrying in ${wait / 1000}s`);
          await sleep(wait); wait = Math.min(wait * 2, 60000);
        }
      }
    }
  }

  const clean = a => a.map(v => v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
  const db = {
    exec(sql) { local.exec(sql); if (!READ.test(sql)) push(sql, []); },
    prepare(sql) {
      const st = local.prepare(sql);
      if (READ.test(sql)) return st;
      return {
        run(...a) { const r = st.run(...a); if (r.changes) push(sql, clean(a)); return r; },
        get: (...a) => st.get(...a),
        all: (...a) => st.all(...a),
      };
    },
  };
  return { db, remote, flush: async () => { while (queue.length || running) await (running || sleep(50)); } };
}
