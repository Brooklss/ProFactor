// Friends: account sign-in, challenges, leaderboards, chat + cheers.
import { S, getAuth, setAuth, apiFetch, sync, syncStatus, replaceAll, merge, add, list, resetAll } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox, isDesk, dcols } from '../ui.js';
import { esc, num, today, addDays, prettyDate, shortDate, ago, dayDiff, uid, debounce } from '../util.js';
import { exAva } from './lift.js';
import { streakWeeks, e1rm, U } from '../lift.js';
import { buzz } from '../fx.js';
import { inApp, say } from '../native.js';
import { connectGoogle, google } from '../steps.js';
import { openPhoneSteps } from './steps.js';
import { loggingStreak } from '../calc.js';
import { flameSVG, openStreaks } from './streaks.js';

const state = { challenges: null, loading: false, err: '', cfg: { challengeTypes: {} }, feed: null, feedAll: false, cheered: {}, social: null, tab: 'feed' };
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
  loadFeed(); loadSocial();
}
async function loadFeed() {
  try { state.feed = await apiFetch('/api/feed'); localStorage.setItem('pf:feed', JSON.stringify(state.feed)); }
  catch { try { state.feed ||= JSON.parse(localStorage.getItem('pf:feed') || 'null'); } catch { } state.feed ||= { items: [], users: {} }; }
  rerender();
}
const kFmt = kg => { const lb = S().profile?.units !== 'metric'; const v = lb ? kg * 2.20462 : kg; return (v >= 10000 ? num(v / 1000, 1) + 'k' : num(v)) + (lb ? ' lb' : ' kg'); };
const wFmt = kg => { const lb = S().profile?.units !== 'metric'; return `${num(lb ? kg * 2.20462 : kg, 1)} ${lb ? 'lb' : 'kg'}`; };
const ava = (u, cls = 'sm') => `<span class="avatar ${cls}" style="background:${u?.color || '#888'}">${esc((u?.display || '?')[0].toUpperCase())}</span>`;
const whenOf = it => it.at && Date.now() - it.at < 864e5 * 1.5 && !(it.kind === 'nutrition' || it.kind === 'liftsum') ? ago(it.at) : it.date ? (it.date === today() ? 'Today' : it.date === addDays(today(), -1) ? 'Yesterday' : prettyDate(it.date)) : ago(it.at);
const mins = w => w.end && w.start && w.end - w.start > 60000 ? Math.round((w.end - w.start) / 60000) : 0;

function likeBtn(it) {
  if (!it.key) return '';
  return `<button class="like-btn ${it.liked ? 'on' : ''}" aria-label="${it.liked ? 'Unlike' : 'Like'}" data-a="${A(async el => {
    it.liked = !it.liked; it.likes += it.liked ? 1 : -1; el.classList.toggle('on', it.liked); el.querySelector('b').textContent = it.likes || ''; if (it.liked) el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 400);
    try { Object.assign(it, await apiFetch('/api/feed/like', { method: 'POST', body: { key: it.key, on: it.liked } })); } catch (e) { toast(e.message); }
  })}">${it.liked ? '❤️' : '🤍'}<b>${it.likes || ''}</b></button>`;
}
function liftItem(it, u, isMe) {
  const w = it.w, m = mins(w);
  return `<article class="fcard">
    <header class="fhead" data-a="${A(() => openProfile(it.u))}">${ava(u)}<div class="grow"><b>${isMe ? 'You' : esc(u.display)}</b><div class="tiny muted">${whenOf(it)}</div></div>${w.prs ? `<span class="pr-badge">${icon('medal', 12)} ${w.prs} PR${w.prs === 1 ? '' : 's'}</span>` : ''}</header>
    <h3 class="ftitle">${esc(w.title)}</h3>
    <div class="fstats">${m ? `<div><span>Time</span><b>${m} min</b></div>` : ''}<div><span>Volume</span><b>${kFmt(w.vol)}</b></div><div><span>Sets</span><b>${w.sets}</b></div><div><span>Exercises</span><b>${w.ex.length}</b></div></div>
    <div class="fex">${w.ex.slice(0, 4).map(e => `<div class="fex-row">${exAva(e.n)}<span class="grow">${e.sets} × ${esc(e.n)}</span><span class="muted small">${e.best ? e.best.w > 0 ? `${wFmt(e.best.w)} × ${e.best.r}` : e.best.sec ? `${e.best.sec}s` : `${e.best.r} reps` : ''}</span></div>`).join('')}
      ${w.ex.length > 4 ? `<div class="muted small" style="padding:4px 0 0 52px">+${w.ex.length - 4} more</div>` : ''}</div>
    <footer class="ffoot">${likeBtn(it)}${!isMe ? `<button class="chip mini" data-a="${A(() => copyRoutine({ name: w.title, ex: w.ex.map(e => ({ n: e.n, sets: e.sets || 3, lo: e.best?.r || 8, hi: e.best?.r || 12, rest: 120 })) }, u))}">${icon('copy', 13)} Save as routine</button>` : ''}</footer></article>`;
}
function smallItem(it, u, isMe) {
  const who = `<b>${isMe ? 'You' : esc(u.display)}</b>`;
  let ic = 'spark', c = 'var(--blue)', txt = '';
  if (it.kind === 'cardio') { ic = 'heart'; c = 'var(--p)'; txt = `${who} did <b>${esc(it.c.name)}</b> · ${num(it.c.minutes)} min${it.c.kcal ? ` · ${num(it.c.kcal)} kcal` : ''}${it.c.hiit ? ' <span class="tag-hiit">HIIT</span>' : ''}`; }
  else if (it.kind === 'liftsum') { ic = 'dumbbell'; c = 'var(--purple)'; txt = `${who} finished ${it.titles?.length ? `<b>${esc(it.titles.join(', '))}</b>` : `${it.n} workout${it.n > 1 ? 's' : ''}`}${it.vol ? ` · ${kFmt(it.vol)}` : ''}`; }
  else if (it.kind === 'nutrition') { ic = 'target'; c = 'var(--ok)'; txt = `${who} ${it.cal && it.p ? 'hit calories <i>and</i> protein' : it.cal ? 'hit their calorie target' : 'hit their protein target'} 🎯`; }
  else if (it.kind === 'event') { ic = 'trophy'; c = 'var(--gold)'; txt = `${who} ${esc(it.text)} · <span class="muted">${esc(it.challenge)}</span>`; }
  else if (it.kind === 'follow') { ic = 'users'; c = 'var(--teal)'; txt = `${who} started following you`; }
  else { ic = it.cheer ? 'spark' : 'chat'; c = it.cheer ? 'var(--gold)' : 'var(--blue)'; txt = `${who} ${it.cheer ? '' : '“'}${esc(it.text)}${it.cheer ? '' : '”'} · <span class="muted">${esc(it.challenge)}</span>`; }
  return `<div class="frow"><span class="fico" style="--c:${c}">${icon(ic, 15)}</span><div class="grow" data-a="${A(() => openProfile(it.u))}"><div class="small">${txt}</div><div class="tiny muted">${whenOf(it)}</div></div>
    ${it.kind === 'follow' && !it.back ? `<button class="chip mini on" data-a="${A(async () => { await follow(it.u, true); it.back = true; loadFeed(); })}">Follow back</button>` : likeBtn(it)}</div>`;
}
function feedOffHTML() {
  if (S().settings?.shareWorkouts !== false) return '';
  return `<div class="card pad"><div class="row gap" style="align-items:center;flex-wrap:nowrap">${icon('users', 18)}<div class="grow"><b>Your feed is off</b><div class="muted small">Friends can’t see your workouts or wins. Only you see your posts here.</div></div>
    <button class="btn sm" data-a="${A(async () => { const { setFeedOn } = await import('./settings.js'); await setFeedOn(true); rerender(); loadFeed(); })}">Turn on</button></div></div>`;
}
function feedHTML() {
  const f = state.feed;
  if (!f) return '<div class="loading"><span class="spinner"></span></div>';
  return feedOffHTML() + feedListHTML(f);
}
function feedListHTML(f) {
  const items = f.items || [];
  if (!items.length) return `<div class="card pad center feed-empty"><div style="font-size:40px">👋</div><b>Your feed is quiet</b>
    <p class="muted small">Follow friends to see their workouts, PRs and routines here. Share your username <b>@${esc(getAuth()?.user.username || '')}</b> so they can find you.</p>
    <button class="btn" data-a="${A(openSearch)}">${icon('search', 16)} Find friends</button></div>`;
  const shown = state.feedAll ? items : items.slice(0, 15);
  // group the small rows between big workout cards
  let html = '', small = [];
  const flush = () => { if (small.length) { html += `<div class="card fsmall">${small.join('')}</div>`; small = []; } };
  for (const it of shown) {
    const u = f.users[it.u] || { display: '?', color: '#888' }, isMe = it.u === f.me;
    if (it.kind === 'lift') { flush(); html += liftItem(it, u, isMe); } else small.push(smallItem(it, u, isMe));
  }
  flush();
  return html + (items.length > 15 ? `<button class="btn ghost block" data-a="${A(() => { state.feedAll = !state.feedAll; rerender(); })}">${state.feedAll ? 'Show less' : `Show ${items.length - 15} more`}</button>` : '');
}

// ---------- follows + profiles ----------
async function loadSocial() { try { state.social = await apiFetch('/api/social'); localStorage.setItem('pf:social', JSON.stringify(state.social)); } catch { try { state.social ||= JSON.parse(localStorage.getItem('pf:social') || 'null'); } catch { } } rerender(); }
async function follow(id, on) {
  try { const r = await apiFetch(`/api/follow/${id}`, { method: on ? 'POST' : 'DELETE' }); buzz('light'); toast(on ? 'Following' : 'Unfollowed'); loadSocial(); return r; }
  catch (e) { toast(e.message); return null; }
}
function copyRoutine(r, from) {
  const name = r.name || 'Routine';
  add('routines', { id: uid(), name: list('routines').some(x => x.name === name) ? `${name} (${from?.display || 'copy'})` : name, notes: r.notes || '', ex: (r.ex || []).map(e => ({ n: e.n, sets: e.sets || 3, lo: e.lo || 8, hi: e.hi || 12, rest: e.rest ?? 120 })), from: from?.username || undefined });
  buzz('success'); toast(`Saved “${name}” to your routines`);
}
function userRow(u, after) {
  return `<div class="urow">${ava(u)}<button class="grow ulink" data-a="${A(() => openProfile(u.id))}"><b>${esc(u.display)}</b><div class="tiny muted">@${esc(u.username)}${u.followsYou ? ' · follows you' : ''}</div></button>
    <button class="chip mini ${u.following ? '' : 'on'}" data-a="${A(async () => { const r = await follow(u.id, !u.following); if (r) { u.following = r.following; after?.(); } })}">${u.following ? 'Following' : 'Follow'}</button></div>`;
}
function openSearch() {
  const st = { q: '', users: null, busy: false };
  const run = debounce(async () => {
    if (st.q.trim().length < 2) { st.users = null; s.update(); return; }
    st.busy = true; s.update();
    try { st.users = (await apiFetch('/api/users/search?q=' + encodeURIComponent(st.q.trim()))).users; } catch (e) { toast(e.message); }
    st.busy = false; s.update();
  }, 300);
  const me = getAuth()?.user;
  const s = sheet(sh => `${sheetHead('Find friends', sh)}<div class="pad">
    <div class="searchbar">${icon('search', 18)}<input class="search-in" id="fs-q" placeholder="Search name or @username" autocapitalize="none" value="${esc(st.q)}" data-in="${A(el => { st.q = el.value; run(); })}"></div>
    ${st.busy ? '<div class="loading"><span class="spinner"></span></div>' : st.users ? (st.users.map(u => userRow(u, () => s.update())).join('') || '<div class="empty">No one found. Ask them for their username.</div>') : ''}
    <div class="card pad mt"><b>Invite a friend</b><p class="muted small">Share your username so they can follow you and copy your routines.</p>
      <button class="btn block" data-a="${A(async () => { const text = `Follow me on ProFactor: @${me.username}\n${location.origin}`; try { if (navigator.share) await navigator.share({ title: 'ProFactor', text }); else { await navigator.clipboard.writeText(text); toast('Copied'); } } catch { } })}">${icon('users', 16)} Share @${esc(me.username)}</button></div></div>`, { full: true });
  s.afterRender = () => { const q = s.body.querySelector('#fs-q'); if (q && document.activeElement !== q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } };
}
function openSocialList(tab = 'followers') {
  const st = { tab };
  const s = sheet(sh => {
    const so = state.social || { followerList: [], followingList: [] };
    const arr = st.tab === 'followers' ? so.followerList : so.followingList;
    return `${sheetHead('Friends', sh)}<div class="pad">${seg([{ v: 'followers', label: `Followers ${so.followers ?? ''}` }, { v: 'following', label: `Following ${so.followingCount ?? ''}` }], st.tab, v => { st.tab = v; sh.update(); })}
      ${arr.map(u => userRow(u, () => sh.update())).join('') || `<div class="empty">${st.tab === 'followers' ? 'No followers yet. Share your username!' : 'You’re not following anyone yet.'}</div>`}
      <button class="btn ghost block mt" data-a="${A(openSearch)}">${icon('search', 16)} Find friends</button></div>`;
  }, { full: true });
  loadSocial().then(() => !s.closed && s.update());
}
export function openProfile(id) {
  const st = { p: null, tab: 'workouts', open: null };
  const s = sheet(sh => {
    const p = st.p;
    if (!p) return `${sheetHead('Profile', sh)}<div class="loading"><span class="spinner"></span></div>`;
    const isMe = p.user.id === getAuth()?.user.id;
    const head = `<div class="prof-head">${ava(p.user, 'xl')}<h2>${esc(p.user.display)}</h2><div class="muted small">@${esc(p.user.username)}${p.followsYou && !isMe ? ' · follows you' : ''}</div>
      <div class="prof-counts"><div><b>${p.stats?.workouts ?? '–'}</b><span>Workouts</span></div><div><b>${p.followers}</b><span>Followers</span></div><div><b>${p.followingCount}</b><span>Following</span></div></div>
      ${p.stats ? (() => { const gw = p.stats.gymWeeks ?? 0, n = p.stats.streak || 0; return `<div class="streaks"${isMe ? ` data-a="${A(() => openStreaks())}"` : ''}><div><span class="st-ico">${flameSVG(gw * 7, gw ? 'lit' : 'out', 26)}</span><b>${gw}</b><span>week gym streak${p.stats.bestGymWeeks > gw ? ` · best ${p.stats.bestGymWeeks}` : ''}</span></div><div><span class="st-ico">${flameSVG(n, n ? 'lit' : 'out', 26)}</span><b>${n}</b><span>day food logging streak</span></div></div>`; })() : ''}
      ${isMe ? '' : `<button class="btn ${p.following ? 'ghost' : ''} block mt" data-a="${A(async () => { const r = await follow(p.user.id, !p.following); if (r) load(); })}">${p.following ? 'Following ✓' : 'Follow'}</button>`}</div>`;
    if (!p.canSee) return `${sheetHead('', sh)}<div class="pad">${head}<div class="empty">Follow ${esc(p.user.display)} to see their workouts and routines.</div></div>`;
    if (p.private) return `${sheetHead('', sh)}<div class="pad">${head}<div class="empty">${esc(p.user.display)} keeps workouts private.</div></div>`;
    const body = st.tab === 'routines'
      ? (p.routines.map(r => `<div class="card"><div class="row between"><b>${esc(r.name)}</b><span class="muted small">${r.ex.length} exercises</span></div>
          <div class="fex mt">${r.ex.map(e => `<div class="fex-row">${exAva(e.n)}<span class="grow">${esc(e.n)}</span><span class="muted small">${e.sets} × ${e.lo && e.hi ? (e.lo === e.hi ? e.lo : `${e.lo}–${e.hi}`) : '–'}</span></div>`).join('')}</div>
          ${isMe ? '' : `<button class="btn block mt" data-a="${A(() => copyRoutine(r, p.user))}">${icon('copy', 16)} Copy to my routines</button>`}</div>`).join('') || '<div class="empty">No routines yet.</div>')
      : (p.workouts.map(w => `<div class="card"><div class="row between"><b>${esc(w.title)}</b>${w.prs ? `<span class="pr-badge">${icon('medal', 12)} ${w.prs}</span>` : ''}</div>
          <div class="muted small">${prettyDate(w.date)} · ${kFmt(w.vol)} · ${w.sets} sets${mins(w) ? ` · ${mins(w)} min` : ''}</div>
          <div class="fex mt">${w.ex.map(e => `<div class="fex-row">${exAva(e.n)}<span class="grow">${e.sets} × ${esc(e.n)}</span><span class="muted small">${e.best ? e.best.w > 0 ? `${wFmt(e.best.w)} × ${e.best.r}` : `${e.best.r || e.best.sec + 's'}` : ''}</span></div>`).join('')}</div>
          ${isMe ? '' : `<button class="btn ghost block mt" data-a="${A(() => copyRoutine({ name: w.title, ex: w.ex.map(e => ({ n: e.n, sets: e.sets || 3, lo: e.best?.r || 8, hi: e.best?.r || 12, rest: 120 })) }, p.user))}">${icon('copy', 16)} Save as my routine</button>`}</div>`).join('') || '<div class="empty">No workouts yet.</div>');
    const cmpBtn = isMe ? '' : `<button class="btn ghost block mt" data-a="${A(() => openCompare(p.user))}">${icon('swap', 16)} Compare with me</button>`;
    return `${sheetHead('', sh)}<div class="pad">${head}${cmpBtn}<div class="mt">${seg([{ v: 'workouts', label: 'Workouts' }, { v: 'routines', label: `Routines (${p.routines.length})` }], st.tab, v => { st.tab = v; sh.update(); })}</div>${body}</div>`;
  }, { full: true });
  async function load() { try { st.p = await apiFetch(`/api/profile/${id}`); } catch (e) { toast(e.message); } if (!s.closed) s.update(); }
  load();
}

export function renderFriends() {
  const a = getAuth();
  if (!a) return `<header class="top"><h1>Friends</h1></header>${isDesk() ? `<div class="d-narrow">${authHTML()}</div>` : authHTML()}`;
  if (state.challenges == null && !state.loading) loadChallenges();
  const list = state.challenges || [];
  const active = list.filter(c => c.end >= today()), past = list.filter(c => c.end < today());
  const so = state.social;
  const top = `<header class="top"><h1>Friends</h1><div class="row gap" style="gap:4px"><button class="icon-btn" aria-label="Find friends" data-a="${A(openSearch)}">${icon('search', 20)}</button><button class="icon-btn" aria-label="Refresh" data-a="${A(loadChallenges)}">${icon('sync', 20)}</button></div></header>`;
  const meCard = `<div class="card me-card">${ava(a.user, '')}
      <div class="grow"><b>${esc(a.user.display || a.user.username)}</b><div class="muted small">@${esc(a.user.username)} · ${flameSVG(streakWeeks() * 7, streakWeeks() ? 'lit' : 'out', 12)} ${streakWeeks()}-week gym streak · ${loggingStreak()}-day food log</div>
        <div class="me-counts"><button data-a="${A(() => openSocialList('followers'))}"><b>${so?.followers ?? '–'}</b> followers</button><button data-a="${A(() => openSocialList('following'))}"><b>${so?.followingCount ?? '–'}</b> following</button><button data-a="${A(() => openProfile(a.user.id))}">My profile</button></div></div>
      <span class="muted tiny" style="align-self:flex-start">${syncStatus.state === 'ok' ? 'Synced ' + ago(syncStatus.at) : syncStatus.state === 'error' ? 'Sync error' : syncStatus.state === 'syncing' ? 'Syncing…' : syncStatus.state === 'offline' ? 'Offline · syncs later' : ''}</span></div>`;
  const main = `${seg([{ v: 'feed', label: 'Feed' }, { v: 'challenges', label: `Challenges${active.length ? ` (${active.length})` : ''}` }], state.tab, v => { state.tab = v; rerender(); window.scrollTo(0, 0); })}
    ${state.err ? `<div class="empty">${esc(state.err)}</div>` : ''}
    ${state.tab === 'feed' ? feedHTML() : `<div class="row gap"><button class="btn grow" data-a="${A(openCreate)}">${icon('trophy', 16)} New challenge</button><button class="btn ghost grow" data-a="${A(openJoin)}">Join with code</button></div>
    ${state.loading && !list.length ? '<div class="loading"><span class="spinner"></span></div>' : ''}
    ${active.length ? `<div class="section-label">Active</div>${active.map(challengeCard).join('')}` : (!state.loading ? `<div class="card pad center"><div style="font-size:42px">🏆</div><b>Compete with friends</b><p class="muted small">Create a challenge, share the code, and race on logging streaks, protein, weight loss, steps, lifting volume, HIIT sessions or VO2 max gains. Only daily totals are shared, never your food diary.</p></div>` : '')}
    ${past.length ? `<div class="section-label">Finished</div>${past.map(challengeCard).join('')}` : ''}`}`;
  // desktop: feed / challenges in the middle, your card and active challenges alongside
  if (isDesk()) return `${top}${dcols([main, `${meCard}${state.tab === 'feed' && active.length ? `<div class="section-label">Active challenges</div>${active.map(challengeCard).join('')}` : ''}`], 'side')}`;
  return `${top}
    ${meCard}
    ${main}`;
}

function challengeCard(c) {
  const daysLeft = dayDiff(today(), c.end);
  const started = c.start <= today();
  const meIdx = c.board.findIndex(b => b.id === getAuth()?.user.id);
  return `<button class="card challenge" data-a="${A(() => openChallenge(c.id))}">
    <div class="row between"><b>${esc(c.name)}</b><span class="pill">${c.repeat ? 'Weekly · ' : ''}${esc(c.typeLabel)}</span></div>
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
  const st = { name: '', type: 'points', start: today(), end: addDays(today(), 27), description: '', goal: '', repeat: null };
  sheet(sh => `${sheetHead('New challenge', sh)}<div class="pad">
    <label class="field"><span>Name</span><input class="input" placeholder="e.g. January shred" value="${esc(st.name)}" data-in="${A(el => { st.name = el.value; })}"></label>
    <label class="field"><span>Type</span><select class="select" data-ch="${A(el => { st.type = el.value; sh.update(); })}">${Object.entries(state.cfg.challengeTypes || {}).map(([k, l]) => `<option value="${k}" ${k === st.type ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <p class="muted small">${esc(TYPE_HELP[st.type] || '')}</p>
    <div class="row-btn" style="padding:10px 2px">${icon('sync', 18)}<span class="grow"><b>Repeat every week</b><br><span class="muted small">Scores reset each Monday with the same people. Last week's winner gets announced.</span></span><input type="checkbox" class="toggle" ${st.repeat ? 'checked' : ''} data-ch="${A(el => { st.repeat = el.checked ? 'week' : null; sh.update(); })}"></div>
    ${st.repeat ? '' : `<div class="grid2"><label class="field"><span>Start</span><input class="input" type="date" value="${st.start}" data-ch="${A(el => { st.start = el.value; })}"></label>
    <label class="field"><span>End</span><input class="input" type="date" value="${st.end}" data-ch="${A(el => { st.end = el.value; })}"></label></div>
    <div class="chip-row">${[[7, '1 week'], [14, '2 weeks'], [28, '4 weeks'], [56, '8 weeks'], [84, '12 weeks']].map(([n, l]) => `<button class="chip" data-a="${A(() => { st.end = addDays(st.start, n - 1); sh.update(); })}">${l}</button>`).join('')}</div>`}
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
      <div class="row between"><span class="pill">${c.repeat ? 'Weekly · ' : ''}${esc(c.typeLabel)}</span><span class="muted small">${shortDate(c.start)} – ${shortDate(c.end)}${c.repeat && !c.ended ? ' · resets Monday' : ''}</span></div>
      <div class="minibar mt"><div style="width:${gone / days * 100}%;background:var(--accent)"></div></div>
      <div class="muted small">Day ${gone} of ${days} · invite code <b class="code">${esc(c.code)}</b></div>
      ${c.description ? `<p class="small">${esc(c.description)}</p>` : ''}
      <p class="muted tiny">${esc(TYPE_HELP[c.type] || '')}</p>
      ${seg([{ v: 'board', label: 'Leaderboard' }, { v: 'chat', label: `Chat (${c.messages.filter(m => m.kind !== 'event').length})` }], st.tab, v => { st.tab = v; sh.update(); })}
      ${st.tab === 'board' ? `<div class="board">${c.board.map((b, i) => `<div class="board-row ${b.id === me ? 'me' : ''}">
          <span class="rank">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><span class="avatar sm" style="background:${b.color}">${esc(b.display[0].toUpperCase())}</span>
          <div class="grow" data-a="${A(() => openProfile(b.id))}"><b>${esc(b.display)}</b><div class="muted tiny">🔥 ${b.streak}-day streak · ${b.days} days logged ${b.loggedToday ? '· ✓ today' : ''}${b.synced ? ` · updated ${ago(b.synced)}` : ' · hasn’t synced yet'}</div></div>
          <b>${fmtScore(c, b.score)}</b>
          ${b.id !== me ? `<button class="icon-btn" title="Cheer" data-a="${A(() => cheer(c, b))}">👏</button>` : ''}</div>`).join('')}</div>
        <p class="muted tiny mt">Scores update each time a member opens the app online. “Updated” shows when each person last synced.</p>`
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
    ${googleBtnHTML()}
    <div class="or-line"><span>or use a username</span></div>
    ${seg([{ v: 'register', label: 'Sign up' }, { v: 'login', label: 'Sign in' }], auth.mode, v => { auth.mode = v; auth.err = ''; rerender(); })}
    ${auth.mode === 'register' ? `<label class="field"><span>Display name</span><input class="input" value="${esc(auth.display)}" autocomplete="nickname" data-in="${A(el => { auth.display = el.value; })}"></label>` : ''}
    <label class="field"><span>Username</span><input class="input" value="${esc(auth.username)}" autocapitalize="none" autocomplete="username" data-in="${A(el => { auth.username = el.value; })}"></label>
    <label class="field"><span>Password</span><input class="input" type="password" value="${esc(auth.password)}" autocomplete="${auth.mode === 'register' ? 'new-password' : 'current-password'}" data-in="${A(el => { auth.password = el.value; })}" data-enter="${A(doAuth)}"></label>
    ${auth.err ? `<div class="warn-text small">${esc(auth.err)}</div>` : ''}
    <button class="btn block mt" ${auth.busy ? 'disabled' : ''} data-a="${A(doAuth)}">${auth.busy ? '<span class="spinner"></span>' : auth.mode === 'register' ? 'Create account' : 'Sign in'}</button>
    ${auth.mode === 'login' ? `<button class="link small block center mt" data-a="${A(openForgot)}">Forgot password?</button>` : ''}
  </div>`;
}
// ---------- Sign in with Google ----------
const G_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.1 38 46.5 31.8 46.5 24.5z"/><path fill="#FBBC05" d="M10.6 28.5c-.5-1.4-.8-2.9-.8-4.5s.3-3.1.8-4.5l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
export const googleBtnHTML = (label = 'Continue with Google', mode = 'login') => `<button class="btn block google-btn" data-a="${A(() => startGoogle(mode))}">${G_LOGO}<span>${label}</span></button>`;
/** Send the browser to Google. Google posts back to /api/auth/google, which returns here with a ticket. */
export function startGoogle(mode = 'login') {
  const id = state.cfg?.googleClientId;
  if (!id) { toast(navigator.onLine ? 'Google sign-in isn’t set up on this server' : 'You’re offline'); return; }
  const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const g = { state: (inApp ? 'app.' : '') + rnd(), nonce: rnd(), mode, at: Date.now() };
  localStorage.setItem('pf:gauth', JSON.stringify(g));
  const q = new URLSearchParams({ client_id: id, redirect_uri: location.origin + '/api/auth/google', state: g.state, response_mode: 'form_post',
    // steps from Google Health: a lasting permission to read them, and nothing about who it is
    ...(mode === 'steps' ? { response_type: 'code', scope: 'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly', access_type: 'offline', prompt: 'select_account consent' }
      : { response_type: 'id_token', scope: 'openid email profile', nonce: g.nonce, prompt: 'select_account' }) });
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
  if (inApp) say('open', { url }); else location.href = url; // Google doesn't allow signing in inside an app's window
}
/** Called at startup: finish a Google sign-in if we just came back from Google. */
export async function handleGoogleReturn() {
  const h = location.hash;
  if (!h.startsWith('#gauth')) return;
  const q = new URLSearchParams(h.slice(1));
  let g = null; try { g = JSON.parse(localStorage.getItem('pf:gauth') || 'null'); } catch { }
  localStorage.removeItem('pf:gauth');
  const steps = g?.mode === 'steps';
  history.replaceState(null, '', steps ? '#today' : '#friends');
  window.dispatchEvent(new Event('hashchange'));
  if (q.get('gauth-error')) { toast(steps ? 'Google Health wasn’t connected' : q.get('gauth-error')); return; }
  if (!g || g.state !== q.get('state') || Date.now() - g.at > 15 * 6e4) { toast('Google sign-in didn’t start on this device. Try again.'); return; }
  const ticket = q.get('gauth');
  if (steps) {
    toast('Getting your steps…');
    await sync(); // first what other devices saved, so that nothing typed there is lost
    try { await connectGoogle(ticket, g.state); toast(google.error ? 'Not connected yet' : 'Google Health connected'); } catch (e) { toast(e.message); }
    openPhoneSteps(); return;
  }
  const finish = body => apiFetch('/api/auth/google/finish', { method: 'POST', body: { ticket, nonce: g.nonce, ...body } });
  try {
    if (g.mode === 'link') {
      const r = await finish({ mode: 'link' });
      toast(`Google connected${r.email ? ` (${r.email})` : ''}. You can now sign in with it.`);
      return;
    }
    const r = await finish({ mode: 'login' });
    if (r.token) { if (await finishSignIn(r)) { state.challenges = null; rerender(); toast('Signed in with Google'); } return; }
    if (r.needsAccount) chooseGoogleAccount(r, finish);
  } catch (e) { toast(e.message); }
}
/** First Google sign-in: link it to an existing ProFactor account, or make a new one. */
function chooseGoogleAccount(info, finish) {
  // one screen: name, username and (optional) password together; existing users switch with the link at the bottom
  const f = { step: 'new', username: '', password: '', newPass: '', newName: info.suggested || '', display: info.name || '', err: '', busy: false };
  const go = async (sh, body) => {
    f.busy = true; f.err = ''; sh.update();
    try {
      const r = await finish(body);
      if (!(await finishSignIn(r))) { f.busy = false; sh.update(); return; }
      sh.close(); state.challenges = null; rerender();
      toast(body.mode === 'new' ? 'Account created. Your data now syncs.' : 'Google connected. Signed in.');
      return;
    } catch (e) { f.err = e.message; }
    f.busy = false; sh.update();
  };
  const create = sh => {
    if (f.newPass && f.newPass.length < 6) { f.err = 'Password must be at least 6 characters (or leave it empty)'; sh.update(); return; }
    go(sh, { mode: 'new', username: f.newName, display: f.display || f.newName, password: f.newPass || undefined });
  };
  const err = () => f.err ? `<div class="warn-text small">${esc(f.err)}</div>` : '';
  const btn = (label, fn) => `<button class="btn block mt" ${f.busy ? 'disabled' : ''} data-a="${A(fn)}">${f.busy ? '<span class="spinner"></span>' : label}</button>`;
  const who = info.email ? `<p class="muted small" style="margin-top:0">Signed in to Google as <b>${esc(info.email)}</b>.</p>` : '';
  sheet(sh => `${sheetHead(f.step === 'existing' ? 'Connect your account' : 'Create your account', sh)}<div class="pad">
    ${f.step === 'existing' ? `${who}<p class="muted small" style="margin-top:0">Sign in once with your username and password. After that, Google signs you in to this account.</p>
      <label class="field"><span>Username</span><input class="input" value="${esc(f.username)}" autocapitalize="none" autocomplete="username" data-in="${A(el => { f.username = el.value; })}"></label>
      <label class="field"><span>Password</span><input class="input" type="password" autocomplete="current-password" data-in="${A(el => { f.password = el.value; })}" data-enter="${A(() => go(sh, { mode: 'existing', username: f.username, password: f.password }))}"></label>
      ${err()}${btn('Connect and sign in', () => go(sh, { mode: 'existing', username: f.username, password: f.password }))}
      <button class="link small block center mt" data-a="${A(() => { f.step = 'new'; f.err = ''; sh.update(); })}">I’m new, create an account</button>`
    : `${who}<label class="field"><span>Display name</span><input class="input" value="${esc(f.display)}" autocomplete="nickname" data-in="${A(el => { f.display = el.value; })}"></label>
      <label class="field"><span>Username</span><input class="input" value="${esc(f.newName)}" autocapitalize="none" autocomplete="username" data-in="${A(el => { f.newName = el.value; })}"></label>
      <p class="muted tiny" style="margin:2px 0 0">Friends find you by this. Letters, numbers, _ . -</p>
      <label class="field"><span>Password <span class="muted">(optional)</span></span><input class="input" type="password" value="${esc(f.newPass)}" autocomplete="new-password" placeholder="Lets you sign in without Google too" data-in="${A(el => { f.newPass = el.value; })}" data-enter="${A(() => create(sh))}"></label>
      ${err()}${btn('Create account', () => create(sh))}
      <button class="link small block center mt" data-a="${A(() => { f.step = 'existing'; f.err = ''; sh.update(); })}">Already have a ProFactor account? Connect it</button>`}
  </div>`);
}

/** Store the session and pull this account's data. False if the user kept another account's data on this phone. */
async function finishSignIn(r) {
  // this phone holds someone else's data: don't mix it into this account
  const owner = localStorage.getItem('pf:owner');
  if (owner && owner !== String(r.user.id)) {
    if (!(await confirmBox('This device has data from a different account. Replace it with your account’s data? (The other account’s data is safe on the server.)', { ok: 'Replace' }))) return false;
    resetAll(); for (const k of ['pf:challenges', 'pf:feed', 'pf:social', 'pf:dirty', 'pf:tips']) localStorage.removeItem(k);
  }
  localStorage.setItem('pf:owner', String(r.user.id));
  setAuth({ token: r.token, user: r.user });
  await sync();
  return true;
}
/** Show a recovery code once, with copy and share. */
export function showRecovery(code, { fresh = false, title = 'Your recovery code', note } = {}) {
  sheet(sh => `<div class="pad center"><div style="font-size:40px">🔑</div><h3 style="margin:6px 0">${esc(title)}</h3>
    <p class="muted small">${note || 'If you forget your password, this code lets you set a new one. Save it somewhere safe, like your Notes app or a screenshot. It works once; you’ll get a new one after using it.'}</p>
    <div class="recovery-code">${esc(code)}</div>
    <div class="row gap mt"><button class="btn ghost grow" data-a="${A(async () => { try { await navigator.clipboard.writeText(code); toast('Copied'); } catch { toast('Long-press the code to copy it'); } })}">${icon('copy', 16)} Copy</button>
      ${navigator.share ? `<button class="btn ghost grow" data-a="${A(async () => { try { await navigator.share({ text: `ProFactor recovery code: ${code}` }); } catch { } })}">${icon('upload', 16)} Save to…</button>` : ''}</div>
    <button class="btn block mt" data-a="${A(() => sh.close())}">${fresh ? 'I saved it' : 'Done'}</button></div>`);
}
/** Forgot password: username + recovery code (or a reset code from the admin) + new password. */
export function openForgot() {
  const f = { username: auth.username || '', code: '', password: '', err: '', busy: false };
  sheet(sh => `${sheetHead('Reset password', sh)}<div class="pad">
    <p class="muted small" style="margin-top:0">Enter your <b>recovery code</b> (you got it when you signed up). Lost it too? Ask the person who runs ProFactor for a reset code; it works for 24 hours.</p>
    <label class="field"><span>Username</span><input class="input" value="${esc(f.username)}" autocapitalize="none" autocomplete="username" data-in="${A(el => { f.username = el.value; })}"></label>
    <label class="field"><span>Recovery or reset code</span><input class="input" value="${esc(f.code)}" autocapitalize="characters" autocomplete="one-time-code" placeholder="XXXX-XXXX-XXXX" data-in="${A(el => { f.code = el.value; })}"></label>
    <label class="field"><span>New password</span><input class="input" type="password" autocomplete="new-password" value="${esc(f.password)}" data-in="${A(el => { f.password = el.value; })}"></label>
    ${f.err ? `<div class="warn-text small">${esc(f.err)}</div>` : ''}
    <button class="btn block mt" ${f.busy ? 'disabled' : ''} data-a="${A(async () => {
      f.busy = true; f.err = ''; sh.update();
      try {
        const r = await apiFetch('/api/reset', { method: 'POST', body: { username: f.username, code: f.code, password: f.password } });
        if (!(await finishSignIn(r))) { f.busy = false; sh.update(); return; }
        sh.close(); auth.password = ''; state.challenges = null; rerender();
        toast('Password changed. You’re signed in.');
        showRecovery(r.recovery, { fresh: true, title: 'Your new recovery code', note: 'Your old code has been used up. Save this new one in case you forget your password again.' });
        return;
      } catch (e) { f.err = e.message; }
      f.busy = false; sh.update();
    })}">${f.busy ? '<span class="spinner"></span>' : 'Set new password'}</button></div>`);
}
async function doAuth() {
  auth.busy = true; auth.err = ''; rerender();
  try {
    const r = await apiFetch(auth.mode === 'register' ? '/api/register' : '/api/login', { method: 'POST', body: { username: auth.username, password: auth.password, display: auth.display || auth.username } });
    if (!(await finishSignIn(r))) { auth.busy = false; rerender(); return; }
    auth.password = '';
    toast(auth.mode === 'register' ? 'Account created. Your data now syncs.' : 'Signed in and synced');
    if (r.recovery) showRecovery(r.recovery, { fresh: true });
    state.challenges = null;
  } catch (e) { auth.err = e.message; }
  auth.busy = false; rerender();
}
export async function signOut() {
  if (!(await confirmBox('Sign out? Data stays on this device.', { ok: 'Sign out' }))) return;
  try { await apiFetch('/api/logout', { method: 'POST' }); } catch { }
  setAuth(null); state.challenges = null; state.feed = null; state.social = null; for (const k of ['pf:challenges', 'pf:feed', 'pf:social', 'pf:dirty']) localStorage.removeItem(k); rerender();
}

// ---------- compare: you vs someone you follow ----------
export function openCompare(user) {
  const st = { d: null, err: '' };
  const me = getAuth()?.user;
  const s = sheet(sh => {
    const d = st.d;
    const top = `${sheetHead('Compare', sh)}`;
    if (st.err) return `${top}<div class="pad"><div class="empty">${esc(st.err)}</div></div>`;
    if (!d) return `${top}<div class="loading"><span class="spinner"></span></div>`;
    const row = (label, a, b, fmt = v => num(v), lowerWins = false) => {
      const tot = (a || 0) + (b || 0);
      const pa = tot ? (a || 0) / tot * 100 : 50;
      const win = a === b ? 0 : (lowerWins ? a < b : a > b) ? 1 : -1;
      return `<div class="cmp-row"><div class="cmp-vals"><b class="${win > 0 ? 'lead' : ''}">${a ? fmt(a) : '–'}</b><span>${label}</span><b class="${win < 0 ? 'lead' : ''}">${b ? fmt(b) : '–'}</b></div>
        <div class="cmp-bar"><i style="width:${pa}%;background:${me?.color || 'var(--blue)'}"></i><i style="width:${100 - pa}%;background:${d.user.color || 'var(--warn)'}"></i></div></div>`;
    };
    const A1 = d.me, B = d.them;
    const score = [[A1.month.workouts, B.month.workouts], [A1.month.volume, B.month.volume], [A1.streaks.gym, B.streaks.gym], [A1.streaks.food, B.streaks.food], [A1.total.prs, B.total.prs]];
    const wins = score.filter(([a, b]) => a > b).length, losses = score.filter(([a, b]) => b > a).length;
    const maxW = Math.max(1, ...A1.weeks, ...B.weeks);
    const bigLbl = { squat: 'Squat', bench: 'Bench press', deadlift: 'Deadlift', ohp: 'Overhead press' };
    return `${top}<div class="pad">
      <div class="cmp-head"><div>${ava(me, 'lg')}<b>You</b></div><div class="cmp-score">${wins}<span>–</span>${losses}</div><div>${ava(d.user, 'lg')}<b>${esc(d.user.display)}</b></div></div>
      <p class="muted tiny center" style="margin:-4px 0 8px">${wins > losses ? 'You’re ahead this month 💪' : wins < losses ? `${esc(d.user.display)} is ahead. Time to catch up!` : 'Neck and neck'}</p>
      <div class="section-label">Last 30 days</div>
      <div class="card pad">${row('Workouts', A1.month.workouts, B.month.workouts)}${row('Volume', A1.month.volume, B.month.volume, kFmt)}${row('Working sets', A1.month.sets, B.month.sets)}${row('Avg. session', A1.month.avgMin, B.month.avgMin, v => v + ' min')}${row('Days food logged', A1.month.daysLogged, B.month.daysLogged)}</div>
      <div class="section-label">Streaks &amp; records</div>
      <div class="card pad">${row('💪 Gym week streak', A1.streaks.gym, B.streaks.gym)}${row('🔥 Logging streak', A1.streaks.food, B.streaks.food, v => v + 'd')}${row('Best gym streak', A1.streaks.gymBest, B.streaks.gymBest, v => v + ' wk')}${row('PRs all time', A1.total.prs, B.total.prs)}${row('Workouts all time', A1.total.workouts, B.total.workouts)}</div>
      <div class="section-label">Weekly volume <span class="muted tiny">last 8 weeks</span></div>
      <div class="card pad"><div class="cmp-weeks">${A1.weeks.map((v, i) => `<div><i style="height:${v / maxW * 100}%;background:${me?.color || 'var(--blue)'}"></i><i style="height:${B.weeks[i] / maxW * 100}%;background:${d.user.color || 'var(--warn)'}"></i></div>`).join('')}</div>
        <div class="row between muted tiny" style="margin-top:4px"><span>8 weeks ago</span><span>this week</span></div></div>
      ${Object.keys(bigLbl).some(k => A1.big[k] || B.big[k]) ? `<div class="section-label">Big lifts <span class="muted tiny">best estimated 1RM</span></div>
        <div class="card pad">${Object.entries(bigLbl).filter(([k]) => A1.big[k] || B.big[k]).map(([k, l]) => row(l, A1.big[k], B.big[k], wFmt)).join('')}</div>` : ''}
      ${d.shared.length ? `<div class="section-label">Exercises you both do</div>
        <div class="card pad">${d.shared.map(x => `<div class="cmp-ex">${exAva(x.n)}<div class="grow">${row(esc(x.n.replace(/ \(.*\)/, '')), x.me.best, x.them.best, wFmt)}
          <div class="row between muted tiny"><span>${x.me.set ? `${wFmt(x.me.set.w)} × ${x.me.set.r}` : ''}</span><span>${x.them.set ? `${wFmt(x.them.set.w)} × ${x.them.set.r}` : ''}</span></div></div></div>`).join('')}</div>` : '<p class="muted small center">No exercises in common yet.</p>'}
      <p class="muted tiny center">Body weight and food details are never shared.</p>
    </div>`;
  }, { full: true });
  apiFetch(`/api/compare/${user.id}`).then(d => { st.d = d; }).catch(e => { st.err = e.message; }).finally(() => !s.closed && s.update());
}
