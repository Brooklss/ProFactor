// Friends: account sign-in, challenges, leaderboards, chat + cheers.
import { S, getAuth, setAuth, apiFetch, sync, syncStatus, replaceAll, merge } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox } from '../ui.js';
import { esc, num, today, addDays, prettyDate, shortDate, ago, dayDiff } from '../util.js';
import { loggingStreak } from '../calc.js';

const state = { challenges: null, loading: false, err: '', cfg: { challengeTypes: {} }, feed: null, feedAll: false, cheered: {} };
const rerender = () => window.dispatchEvent(new Event('pf:render'));
export function setFriendsConfig(c) { state.cfg = c; }

export async function loadChallenges() {
  if (!getAuth()) return;
  state.loading = true;
  try { state.challenges = (await apiFetch('/api/challenges')).challenges; state.err = ''; localStorage.setItem('pf:challenges', JSON.stringify(state.challenges)); }
  catch (e) {
    if (!navigator.onLine || e instanceof TypeError) { state.err = 'You’re offline. Showing the last saved leaderboards; they update when you reconnect.'; try { state.challenges ||= JSON.parse(localStorage.getItem('pf:challenges') || '[]'); } catch { } }
    else state.err = e.message;
  }
  state.loading = false; rerender();
  loadFeed();
}
async function loadFeed() {
  try { state.feed = await apiFetch('/api/feed'); localStorage.setItem('pf:feed', JSON.stringify(state.feed)); }
  catch { try { state.feed ||= JSON.parse(localStorage.getItem('pf:feed') || 'null'); } catch { } state.feed ||= { items: [], users: {} }; }
  rerender();
}
const kFmt = kg => { const lb = S().profile?.units !== 'metric'; const v = lb ? kg * 2.20462 : kg; return (v >= 1000 ? num(v / 1000, 1) + 'k' : num(v)) + (lb ? ' lb' : ' kg'); };
function feedLine(it, isMe) {
  const t = it.titles?.length ? `<b>${esc(it.titles.join(', '))}</b>` : '';
  if (it.kind === 'lift') return { ic: 'dumbbell', c: 'var(--purple)', txt: `finished ${t || `${it.n} workout${it.n > 1 ? 's' : ''}`}${it.vol ? ` · ${kFmt(it.vol)} lifted` : ''}`, what: it.titles?.[0] || 'their workout' };
  if (it.kind === 'cardio') return { ic: 'heart', c: 'var(--p)', txt: `did ${t || `${it.n} cardio session${it.n > 1 ? 's' : ''}`} · ${it.min} min`, what: it.titles?.[0] || 'their cardio' };
  if (it.kind === 'nutrition') return { ic: 'check', c: 'var(--ok)', txt: it.cal && it.p ? 'hit calories <i>and</i> protein' : it.cal ? 'hit their calorie target' : 'hit their protein target', what: 'nailing their targets' };
  if (it.kind === 'event') return { ic: 'trophy', c: 'var(--gold)', txt: `${esc(it.text)} · <span class="muted">${esc(it.challenge)}</span>` };
  return { ic: it.cheer ? 'spark' : 'chat', c: it.cheer ? 'var(--gold)' : 'var(--blue)', txt: `${it.cheer ? '' : '“'}${esc(it.text)}${it.cheer ? '' : '”'} · <span class="muted">${esc(it.challenge)}</span>` };
}
function feedHTML() {
  const f = state.feed;
  if (!f) return '';
  const items = f.items || [];
  const shown = state.feedAll ? items : items.slice(0, 6);
  const when = it => it.date ? (it.date === today() ? 'today' : it.date === addDays(today(), -1) ? 'yesterday' : shortDate(it.date)) : ago(it.at);
  return `<div class="card feed"><div class="card-head"><h3>Activity</h3><span class="muted small">last 2 weeks</span></div>
    ${items.length ? shown.map(it => {
      const u = f.users[it.u] || { display: '?', color: '#888' }, isMe = it.u === f.me, L = feedLine(it, isMe);
      const key = `${it.u}|${it.kind}|${it.date || it.at}`;
      const canCheer = !isMe && L.what && (it.kind === 'lift' || it.kind === 'cardio' || it.kind === 'nutrition');
      return `<div class="feed-row"><span class="avatar sm" style="background:${u.color}">${esc(u.display[0].toUpperCase())}</span>
        <div class="grow"><div class="small"><b>${isMe ? 'You' : esc(u.display)}</b> ${L.txt}</div><div class="tiny muted"><span style="color:${L.c}">${icon(L.ic, 11)}</span> ${when(it)}</div></div>
        ${canCheer ? `<button class="cheer-btn ${state.cheered[key] ? 'on' : ''}" ${state.cheered[key] ? 'disabled' : ''} aria-label="Cheer" data-a="${A(async () => { try { await apiFetch('/api/feed/cheer', { method: 'POST', body: { to: it.u, what: L.what } }); state.cheered[key] = 1; toast('Cheer sent'); loadFeed(); } catch (e) { toast(e.message); } })}">👏</button>` : ''}</div>`;
    }).join('') : `<div class="muted small" style="padding:6px 0">${f.friends ? 'Nothing yet. Workouts, cardio and days on target show up here.' : 'Join or create a challenge and your friends’ workouts and wins will show up here.'}</div>`}
    ${items.length > 6 ? `<button class="link" style="margin-top:6px" data-a="${A(() => { state.feedAll = !state.feedAll; rerender(); })}">${state.feedAll ? 'Show less' : `Show ${items.length - 6} more`}</button>` : ''}</div>`;
}

export function renderFriends() {
  const a = getAuth();
  if (!a) return `<header class="top"><h1>Friends</h1></header>${authHTML()}`;
  if (state.challenges == null && !state.loading) loadChallenges();
  const list = state.challenges || [];
  const active = list.filter(c => c.end >= today()), past = list.filter(c => c.end < today());
  return `<header class="top"><h1>Friends</h1><button class="icon-btn" data-a="${A(loadChallenges)}">${icon('sync', 20)}</button></header>
    <div class="card me-card"><span class="avatar" style="background:${a.user.color}">${esc((a.user.display || a.user.username)[0].toUpperCase())}</span>
      <div class="grow"><b>${esc(a.user.display || a.user.username)}</b><div class="muted small">@${esc(a.user.username)} · ${loggingStreak()}-day streak</div></div>
      <span class="muted tiny">${syncStatus.state === 'ok' ? 'Synced ' + ago(syncStatus.at) : syncStatus.state === 'error' ? 'Sync error' : syncStatus.state === 'syncing' ? 'Syncing…' : syncStatus.state === 'offline' ? 'Offline · syncs later' : ''}</span></div>
    <div class="row gap"><button class="btn grow" data-a="${A(openCreate)}">${icon('trophy', 16)} New challenge</button><button class="btn ghost grow" data-a="${A(openJoin)}">Join with code</button></div>
    ${state.err ? `<div class="empty">${esc(state.err)}</div>` : ''}
    ${feedHTML()}
    ${state.loading && !list.length ? '<div class="loading"><span class="spinner"></span></div>' : ''}
    ${active.length ? `<div class="section-label">Active</div>${active.map(challengeCard).join('')}` : (!state.loading ? `<div class="card pad center"><div style="font-size:42px">🏆</div><b>Compete with friends</b><p class="muted small">Create a challenge, share the code, and race on logging streaks, protein, weight loss, steps, HIIT sessions or VO2 max gains. Only daily summaries are shared, never your food diary.</p></div>` : '')}
    ${past.length ? `<div class="section-label">Finished</div>${past.map(challengeCard).join('')}` : ''}`;
}

function challengeCard(c) {
  const daysLeft = dayDiff(today(), c.end);
  const started = c.start <= today();
  const meIdx = c.board.findIndex(b => b.id === getAuth()?.user.id);
  return `<button class="card challenge" data-a="${A(() => openChallenge(c.id))}">
    <div class="row between"><b>${esc(c.name)}</b><span class="pill">${esc(c.typeLabel)}</span></div>
    <div class="muted small">${!started ? `Starts ${prettyDate(c.start)}` : daysLeft >= 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : `Ended ${shortDate(c.end)}`} · ${c.board.length} member${c.board.length === 1 ? '' : 's'}${meIdx >= 0 ? ` · you're #${meIdx + 1}` : ''}</div>
    <div class="podium">${c.board.slice(0, 3).map((b, i) => `<div class="pod"><span class="medal">${['🥇', '🥈', '🥉'][i]}</span><span class="avatar sm" style="background:${b.color}">${esc(b.display[0].toUpperCase())}</span><span class="small">${esc(b.display)}</span><b class="small">${fmtScore(c, b.score)}</b></div>`).join('')}</div>
  </button>`;
}
function fmtScore(c, s) {
  if (c.type === 'weightloss' || c.type === 'weightgain') return `${s >= 0 ? '' : ''}${num(s, 2)}%`;
  if (c.type === 'vo2') return `${s >= 0 ? '+' : ''}${num(s, 1)}`;
  if (c.type === 'cardio') return `${num(s)} min`;
  if (c.type === 'steps') return num(s);
  if (c.type === 'points') return `${num(s)} pts`;
  if (c.type === 'hiit' || c.type === 'lifts') return `${num(s)}`;
  if (c.type === 'volume') return `${num(s / 1000, 1)}t`;
  return `${num(s)} d`;
}
const TYPE_HELP = {
  points: 'Daily points: logged (2), protein target (2), calories within 10% (2), water goal (1), step goal (1), each workout: lifting, HIIT or cardio (3, max 2/day).',
  logging: 'One point per day with food logged.',
  protein: 'Days you hit at least 95% of your protein target.',
  adherence: 'Days your calories land within ±10% of your target.',
  weightloss: 'Percent drop in trend weight from start to now. Fair across body sizes.',
  weightgain: 'Percent gain in trend weight (for bulking crews).',
  steps: 'Total steps logged during the challenge.',
  water: 'Days you hit your water goal.',
  lifts: 'Number of strength workouts logged.',
  volume: 'Total weight lifted (sets × reps × weight, warm-ups excluded), shown in tonnes.',
  hiit: 'Number of HIIT or cardio sessions completed.',
  cardio: 'Total cardio/HIIT minutes.',
  vo2: 'Improvement in VO2 max between your first and latest test in the window.',
};

function openCreate() {
  const st = { name: '', type: 'points', start: today(), end: addDays(today(), 27), description: '', goal: '' };
  sheet(sh => `${sheetHead('New challenge', sh)}<div class="pad">
    <label class="field"><span>Name</span><input class="input" placeholder="e.g. January shred" value="${esc(st.name)}" data-in="${A(el => { st.name = el.value; })}"></label>
    <label class="field"><span>Type</span><select class="select" data-ch="${A(el => { st.type = el.value; sh.update(); })}">${Object.entries(state.cfg.challengeTypes || {}).map(([k, l]) => `<option value="${k}" ${k === st.type ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <p class="muted small">${esc(TYPE_HELP[st.type] || '')}</p>
    <div class="grid2"><label class="field"><span>Start</span><input class="input" type="date" value="${st.start}" data-ch="${A(el => { st.start = el.value; })}"></label>
    <label class="field"><span>End</span><input class="input" type="date" value="${st.end}" data-ch="${A(el => { st.end = el.value; })}"></label></div>
    <div class="chip-row">${[[7, '1 week'], [14, '2 weeks'], [28, '4 weeks'], [56, '8 weeks'], [84, '12 weeks']].map(([n, l]) => `<button class="chip" data-a="${A(() => { st.end = addDays(st.start, n - 1); sh.update(); })}">${l}</button>`).join('')}</div>
    <label class="field"><span>Rules / stakes (optional)</span><input class="input" placeholder="Loser buys smoothies 🥤" value="${esc(st.description)}" data-in="${A(el => { st.description = el.value; })}"></label>
    <button class="btn block mt" data-a="${A(async () => {
      try { const r = await apiFetch('/api/challenges', { method: 'POST', body: st }); sh.close(); await sync(); await loadChallenges(); openChallenge(r.challenge.id); share(r.challenge); }
      catch (e) { toast(e.message); }
    })}">Create & get invite code</button></div>`, { full: true });
}
function openJoin() {
  const st = { code: '' };
  sheet(sh => `${sheetHead('Join challenge', sh)}<div class="pad">
    <input class="input code-in" maxlength="6" placeholder="ABC123" autocapitalize="characters" data-in="${A(el => { st.code = el.value.toUpperCase(); })}">
    <button class="btn block mt" data-a="${A(async () => {
      try { const r = await apiFetch('/api/challenges/join', { method: 'POST', body: { code: st.code } }); sh.close(); await sync(); await loadChallenges(); openChallenge(r.challenge.id); toast('Joined!'); }
      catch (e) { toast(e.message); }
    })}">Join</button></div>`);
}
async function share(c) {
  const text = `Join my ProFactor challenge "${c.name}"! Code: ${c.code}\n${location.origin}`;
  try { if (navigator.share) await navigator.share({ title: 'ProFactor challenge', text }); else { await navigator.clipboard.writeText(text); toast('Invite copied'); } } catch { }
}

export async function openChallenge(id) {
  let c = (state.challenges || []).find(x => x.id === id);
  const st = { tab: 'board', msg: '' };
  const s = sheet(sh => {
    if (!c) return `${sheetHead('Challenge', sh)}<div class="loading"><span class="spinner"></span></div>`;
    const me = getAuth()?.user.id;
    const days = dayDiff(c.start, c.end) + 1, gone = Math.max(0, Math.min(days, dayDiff(c.start, today()) + 1));
    return `${sheetHead(c.name, sh, `<button class="icon-btn" data-a="${A(() => share(c))}">${icon('users', 20)}</button>`)}<div class="pad">
      <div class="row between"><span class="pill">${esc(c.typeLabel)}</span><span class="muted small">${shortDate(c.start)} – ${shortDate(c.end)}</span></div>
      <div class="minibar mt"><div style="width:${gone / days * 100}%;background:var(--accent)"></div></div>
      <div class="muted small">Day ${gone} of ${days} · invite code <b class="code">${esc(c.code)}</b></div>
      ${c.description ? `<p class="small">${esc(c.description)}</p>` : ''}
      <p class="muted tiny">${esc(TYPE_HELP[c.type] || '')}</p>
      ${seg([{ v: 'board', label: 'Leaderboard' }, { v: 'chat', label: `Chat (${c.messages.filter(m => m.kind !== 'event').length})` }], st.tab, v => { st.tab = v; sh.update(); })}
      ${st.tab === 'board' ? `<div class="board">${c.board.map((b, i) => `<div class="board-row ${b.id === me ? 'me' : ''}">
          <span class="rank">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><span class="avatar sm" style="background:${b.color}">${esc(b.display[0].toUpperCase())}</span>
          <div class="grow"><b>${esc(b.display)}</b><div class="muted tiny">🔥 ${b.streak}-day streak · ${b.days} days logged ${b.loggedToday ? '· ✓ today' : ''}</div></div>
          <b>${fmtScore(c, b.score)}</b>
          ${b.id !== me ? `<button class="icon-btn" title="Cheer" data-a="${A(() => cheer(c, b))}">👏</button>` : ''}</div>`).join('')}</div>
        <p class="muted tiny mt">Scores update when each person's app syncs.</p>`
      : `<div class="chat" id="chat">${c.messages.map(m => m.kind === 'event' ? `<div class="chat-event">${esc(m.user.display)} ${esc(m.text)} · ${ago(m.created)}</div>`
          : `<div class="msg ${m.user.id === me ? 'mine' : ''} ${m.kind === 'cheer' ? 'cheer' : ''}"><span class="avatar xs" style="background:${m.user.color}">${esc(m.user.display[0].toUpperCase())}</span><div><div class="tiny muted">${esc(m.user.display)} · ${ago(m.created)}</div><div>${esc(m.text)}</div></div></div>`).join('') || '<div class="empty">Say hi 👋</div>'}</div>
        <div class="row gap chat-in"><input class="input grow" placeholder="Message" value="${esc(st.msg)}" data-in="${A(el => { st.msg = el.value; })}" data-enter="${A(send)}"><button class="btn" data-a="${A(send)}">Send</button></div>
        <div class="chip-row">${['💪', '🔥', 'Let’s go!', 'Nice work!', '🥗'].map(t => `<button class="chip" data-a="${A(() => { st.msg = t; send(); })}">${t}</button>`).join('')}</div>`}
      <div class="row gap mt">${c.isCreator ? `<button class="btn ghost grow danger-text sm" data-a="${A(async () => { if (await confirmBox('Delete this challenge for everyone?', { ok: 'Delete', danger: true })) { await apiFetch(`/api/challenges/${c.id}`, { method: 'DELETE' }); sh.close(); loadChallenges(); } })}">Delete</button>`
        : `<button class="btn ghost grow sm" data-a="${A(async () => { if (await confirmBox('Leave this challenge?', { ok: 'Leave' })) { await apiFetch(`/api/challenges/${c.id}/leave`, { method: 'POST' }); sh.close(); loadChallenges(); } })}">Leave</button>`}</div>
    </div>`;
  }, { full: true });
  s.afterRender = () => { const ch = s.body.querySelector('#chat'); if (ch) ch.scrollTop = ch.scrollHeight; };
  async function send() {
    const text = st.msg.trim(); if (!text) return;
    try { c = (await apiFetch(`/api/challenges/${c.id}/messages`, { method: 'POST', body: { text } })).challenge; st.msg = ''; s.update(); }
    catch (e) { toast(e.message); }
  }
  async function cheer(c0, b) {
    try { c = (await apiFetch(`/api/challenges/${c0.id}/messages`, { method: 'POST', body: { text: `cheered for ${b.display} 👏`, kind: 'cheer' } })).challenge; toast(`Cheered ${b.display}`); s.update(); }
    catch (e) { toast(e.message); }
  }
  // refresh with latest numbers
  await sync();
  try { c = (await apiFetch(`/api/challenges/${id}`)).challenge; if (!s.closed) s.update(); } catch { }
  const iv = setInterval(async () => { if (s.closed) return clearInterval(iv); try { c = (await apiFetch(`/api/challenges/${id}`)).challenge; if (st.tab === 'chat' && document.activeElement?.tagName !== 'INPUT') s.update(); } catch { } }, 15000);
}

// ---------- auth ----------
const auth = { mode: 'register', username: '', password: '', display: '', busy: false, err: '' };
export function authHTML() {
  return `<div class="card pad">
    <h2>${auth.mode === 'register' ? 'Create your account' : 'Welcome back'}</h2>
    <p class="muted small">An account syncs your data across devices and lets you join challenges with friends.</p>
    ${seg([{ v: 'register', label: 'Sign up' }, { v: 'login', label: 'Sign in' }], auth.mode, v => { auth.mode = v; auth.err = ''; rerender(); })}
    ${auth.mode === 'register' ? `<label class="field"><span>Display name</span><input class="input" value="${esc(auth.display)}" autocomplete="nickname" data-in="${A(el => { auth.display = el.value; })}"></label>` : ''}
    <label class="field"><span>Username</span><input class="input" value="${esc(auth.username)}" autocapitalize="none" autocomplete="username" data-in="${A(el => { auth.username = el.value; })}"></label>
    <label class="field"><span>Password</span><input class="input" type="password" value="${esc(auth.password)}" autocomplete="${auth.mode === 'register' ? 'new-password' : 'current-password'}" data-in="${A(el => { auth.password = el.value; })}" data-enter="${A(doAuth)}"></label>
    ${auth.err ? `<div class="warn-text small">${esc(auth.err)}</div>` : ''}
    <button class="btn block mt" ${auth.busy ? 'disabled' : ''} data-a="${A(doAuth)}">${auth.busy ? '<span class="spinner"></span>' : auth.mode === 'register' ? 'Create account' : 'Sign in'}</button>
  </div>`;
}
async function doAuth() {
  auth.busy = true; auth.err = ''; rerender();
  try {
    const r = await apiFetch(auth.mode === 'register' ? '/api/register' : '/api/login', { method: 'POST', body: { username: auth.username, password: auth.password, display: auth.display || auth.username } });
    setAuth({ token: r.token, user: r.user });
    auth.password = '';
    await sync();
    toast(auth.mode === 'register' ? 'Account created. Your data now syncs.' : 'Signed in and synced');
    state.challenges = null;
  } catch (e) { auth.err = e.message; }
  auth.busy = false; rerender();
}
export async function signOut() {
  if (!(await confirmBox('Sign out? Data stays on this device.', { ok: 'Sign out' }))) return;
  try { await apiFetch('/api/logout', { method: 'POST' }); } catch { }
  setAuth(null); state.challenges = null; state.feed = null; for (const k of ['pf:challenges', 'pf:feed', 'pf:dirty']) localStorage.removeItem(k); rerender();
}
