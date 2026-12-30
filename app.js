/* Habits: a daily checklist that keeps everything on this device.
   Data shape (localStorage key "habits.v1"):
   { v, habits: [{ id, name, created, archived, gaps, sched: [{ from, days }] }],
     log: { "2026-12-30": { habitId: 1 } }, lastExport, goals: [see Goals], reviewed: { week, month, year } }
   Dates are local "YYYY-MM-DD" strings, so they compare correctly as text.
   sched keeps every version of a habit's days, so editing one never rewrites the past. */
'use strict';
{
const KEY = 'habits.v1';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WDL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SUGGEST = ['Wake up early', 'Exercise', 'Read 20 minutes', 'Study', 'Drink enough water', 'Meditate', 'Journal', 'Practise a language', 'Build something', 'Sleep by 11'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const SPANS = ['week', 'month', 'year'];

/* ---------- dates: a day is a whole number, stored as YYYY-MM-DD ---------- */
const dayNo = (d = new Date()) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const fromIso = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5);
const dow = (n) => (((n + 3) % 7) + 7) % 7;
const monday = (n) => n - dow(n);
const parts = (n) => { const d = new Date(n * 864e5); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() }; };
const nice = (n) => { const p = parts(n); return `${p.d} ${MO[p.m]}${p.y === parts(dayNo()).y ? '' : ' ' + p.y}`; };

/* ---------- data ---------- */
const blank = () => ({ v: 1, habits: [], log: {}, lastExport: null, goals: [], reviewed: {} });
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(fromIso(s)) && iso(fromIso(s)) === s;
const isId = (s) => typeof s === 'string' && /^h[a-z0-9]{4,30}$/.test(s);
const goodDays = (d) => Array.isArray(d) && d.length === 7;

/* Rebuilds data from an untrusted object (a file, or old storage). Throws if it isn't ours. */
function clean(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.habits) || !o.log || typeof o.log !== 'object') throw new Error('not a backup');
  const out = blank(), ids = new Set();
  for (const h of o.habits) {
    if (!h || !isId(h.id) || ids.has(h.id) || typeof h.name !== 'string' || !h.name.trim() || !isDate(h.created)) continue;
    const sched = (Array.isArray(h.sched) ? h.sched : []).filter((s) => s && isDate(s.from) && goodDays(s.days)).map((s) => ({ from: s.from, days: s.days.map((x) => (x ? 1 : 0)) })).sort((a, b) => (a.from < b.from ? -1 : 1));
    if (!sched.length) sched.push({ from: h.created, days: [1, 1, 1, 1, 1, 1, 1] });
    ids.add(h.id);
    out.habits.push({ id: h.id, name: h.name.trim().slice(0, 60), created: h.created, archived: isDate(h.archived) ? h.archived : null,
      gaps: (Array.isArray(h.gaps) ? h.gaps : []).filter((g) => g && isDate(g.from) && isDate(g.to)).map((g) => ({ from: g.from, to: g.to })), sched });
  }
  for (const d of Object.keys(o.log)) {
    if (!isDate(d) || !o.log[d] || typeof o.log[d] !== 'object') continue;
    const t = {};
    for (const id of Object.keys(o.log[d])) if (ids.has(id) && o.log[d][id]) t[id] = 1;
    if (Object.keys(t).length) out.log[d] = t;
  }
  if (isDate(o.lastExport)) out.lastExport = o.lastExport;
  const gids = new Set(), some = (x) => (Array.isArray(x) ? x : []), text = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : ''), amt = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e7;
  for (const g of some(o.goals)) {
    if (!g || typeof g.id !== 'string' || !/^g[a-z0-9]{4,30}$/.test(g.id) || gids.has(g.id) || !SPANS.includes(g.span) || !['habit', 'count', 'tick'].includes(g.kind) || !isDate(g.from)) continue;
    if (g.kind === 'habit' ? !ids.has(g.habit) : !text(g.name, 60)) continue;
    const aims = some(g.aims).filter((x) => x && isDate(x.from) && amt(x.n)).map((x) => ({ from: x.from, n: x.n })).sort((a, b) => (a.from < b.from ? -1 : 1)), periods = some(g.periods).filter(isDate).sort(), done = {};
    if (!aims.length) continue;
    for (const p of Object.keys(g.done && typeof g.done === 'object' ? g.done : {})) if (isDate(p) && isDate(g.done[p])) done[p] = g.done[p];
    gids.add(g.id);
    out.goals.push({ id: g.id, span: g.span, kind: g.kind, name: text(g.name, 60), unit: text(g.unit, 16), habit: g.kind === 'habit' ? g.habit : null, aims, repeat: !!g.repeat, from: g.from, ended: isDate(g.ended) ? g.ended : null, periods: periods.length ? periods : [g.from],
      entries: some(g.entries).filter((e) => e && typeof e.id === 'string' && /^e[a-z0-9]{4,30}$/.test(e.id) && isDate(e.d) && amt(e.n)).map((e) => ({ id: e.id, d: e.d, n: e.n })), done, up: typeof g.up === 'string' ? g.up : null });
  }
  for (const g of out.goals) { const u = out.goals.find((k) => k.id === g.up); if (!u || g.kind !== 'count' || u.kind !== 'count' || SPANS.indexOf(u.span) <= SPANS.indexOf(g.span)) g.up = null; }
  for (const p of SPANS) if (isDate(o.reviewed?.[p])) out.reviewed[p] = o.reviewed[p];
  return out;
}
let data = blank(), loadProblem = false;
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { loadProblem = true; return; }
  if (!raw) { data = blank(); return; }
  try { data = clean(JSON.parse(raw)); } catch {
    try { localStorage.setItem(KEY + '.damaged', raw); } catch {}
    data = blank(); loadProblem = true;
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
  catch { toast("This couldn't be saved. Private browsing or a full phone can cause that."); return false; }
}

/* ---------- questions about the data ---------- */
const active = () => data.habits.filter((h) => !h.archived);
const ticked = (h, n) => !!data.log[iso(n)]?.[h.id];
const daysOn = (h, d) => { let s = h.sched[0]; for (const x of h.sched) if (x.from <= d) s = x; return s.days; };
function due(h, n) {
  if (ticked(h, n)) return true;
  const d = iso(n);
  return d >= h.created && !(h.archived && d >= h.archived) && !h.gaps.some((g) => d >= g.from && d < g.to) && !!daysOn(h, d)[dow(n)];
}
const dueOn = (n) => data.habits.filter((h) => due(h, n));
const tally = (n) => { const l = dueOn(n); return [l.filter((h) => ticked(h, n)).length, l.length]; };
const firstDay = () => { let f = null; for (const h of data.habits) if (!f || h.created < f) f = h.created; for (const d in data.log) if (!f || d < f) f = d; return f ? fromIso(f) : today; };
const range = (a, b) => { let x = 0, y = 0; for (let n = a; n <= b; n++) { const [p, q] = tally(n); x += p; y += q; } return [x, y]; };
function habitRange(h, a, b) { let x = 0, y = 0; for (let n = a; n <= b; n++) if (due(h, n)) { y++; if (ticked(h, n)) x++; } return [x, y]; }
/* Rest days are skipped. Today only counts once it is ticked, so an unfinished day never breaks a streak. */
function streak(h, at) {
  let c = 0, first = fromIso(h.created);
  for (const d in data.log) if (data.log[d][h.id] && fromIso(d) < first) first = fromIso(d);
  for (let n = at; n >= first; n--) { if (!due(h, n)) continue; if (ticked(h, n)) c++; else if (n !== today) break; }
  return c;
}
function best(h) {
  let c = 0, top = 0;
  for (let n = Math.min(fromIso(h.created), firstDay()); n <= today; n++) { if (!due(h, n)) continue; if (ticked(h, n)) top = Math.max(top, ++c); else if (n !== today) c = 0; }
  return top;
}
const daysText = (d) => { const k = d.join(''), n = d.filter(Boolean).length;
  return { 1111111: 'Every day', 1111110: 'Monday to Saturday', 1111100: 'Weekdays', '0000011': 'Weekends', '0000000': 'Pick a day' }[k] ?? (n <= 3 ? d.map((x, i) => (x ? WD[i] : 0)).filter(Boolean).join(', ') : `${n} days a week`); };
const pc = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '0%');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- state of the screen ---------- */
let today = dayNo(), tab = 'today', day = today, mode = 'week', back = 0, picked = today, chosen = new Set(), sheet = null;
const view = $('#view');
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const CHEV = '<svg class="chev" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6"/></svg>';
const PLUS = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2v14M2 9h14"/></svg>';

function render(top) {
  const at = { backup: 'habits', goal: 'goals', review: 'goals' }[tab] ?? tab;
  $$('nav button').forEach((b) => (at === b.dataset.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('nav [data-tab=goals]').classList.toggle('due', !!toReview());
  view.innerHTML = ({ today: viewToday, habits: viewHabits, insights: viewInsights, backup: viewBackup, goals: viewGoals, goal: viewGoal, review: viewReview })[tab]();
  if (top) scrollTo(0, 0);
}

/* ---------- Today ---------- */
const arc = (r, a, b) => { const c = 2 * Math.PI * r; return `${b ? ((a / b) * c).toFixed(1) : 0} ${(c + 1).toFixed(1)}`; };
/* One loop: a dim track with a rounded arc on top. While anything is left, the arc stops short enough that its round ends don't meet. */
function ringDash(a, b) { const c = 2 * Math.PI * 59; return a >= b ? `${c.toFixed(1)} 0.1` : `${Math.min((a / b) * c, c - 30).toFixed(1)} ${c.toFixed(1)}`; }
const ringSvg = (a, b) => `<circle class="t" cx="70" cy="70" r="59"/><circle class="f" cx="70" cy="70" r="59" stroke-dasharray="${ringDash(a, b || 1)}" stroke-opacity="${a ? 1 : 0}"/>`;
const dayTitle = (n) => (n === today ? 'Today' : n === today - 1 ? 'Yesterday' : WDL[dow(n)]);
function dayWords(n) {
  const list = dueOn(n), left = list.filter((h) => !ticked(h, n)).map((h) => h.name), k = left.length;
  if (!list.length) return n < firstDay() ? ['Not started', 'You added your habits after this day.'] : ['Rest day', 'Nothing is due.'];
  if (!k) return ['All done', n === today ? 'Every habit ticked. See you tomorrow.' : 'Every habit ticked.'];
  return [n === today ? `${k} to go` : `${k} missed`, k <= 2 ? left.join(' and ') : `${left[0]}, ${left[1]} and ${k - 2} more`];
}
const streakText = (h, n) => { const s = streak(h, n); return s ? `${s} day streak` : 'No streak yet'; };
function viewToday() {
  if (!active().length && !dueOn(day).length) return data.habits.length ? viewNoHabits() : viewFirstRun();
  const end = monday(day) + 6, list = dueOn(day), [a, b] = tally(day), [w1, w2] = dayWords(day);
  let strip = '';
  for (let n = end - 6; n <= end; n++) {
    const later = n > today, [x, y] = later ? [0, 0] : tally(n), p = parts(n);
    strip += `<button class="press" data-act="day" data-n="${n}" ${later ? 'disabled' : ''} aria-pressed="${n === day}" aria-label="${WDL[dow(n)]} ${p.d} ${MO[p.m]}, ${later ? 'not yet' : y ? `${x} of ${y} done` : 'nothing due'}">${WD[dow(n)]}<span class="num"><svg viewBox="0 0 34 34" aria-hidden="true"><circle class="t" cx="17" cy="17" r="15.4"/><circle class="f" cx="17" cy="17" r="15.4" stroke-dasharray="${arc(15.4, x, y)}" ${x ? '' : 'stroke-opacity="0"'}/></svg>${p.d}</span></button>`;
  }
  return `<header><h1 tabindex="-1">${dayTitle(day)}</h1><p class="sub">${day >= today - 1 ? WDL[dow(day)] + ', ' : ''}${nice(day)}</p></header>
<div class="strip">${strip}</div>
<div id="swipe"><section class="ringrow"><div class="ring num ${b > 9 ? 'many' : ''}"><svg viewBox="0 0 140 140" aria-hidden="true">${ringSvg(a, b)}</svg><div><b id="done">${a}</b><small>/${b}</small></div></div><div aria-live="polite"><h2 id="w1">${w1}</h2><p class="sub" id="w2">${esc(w2)}</p></div></section>
<div class="rows">${list.map((h) => `<button class="row press" data-act="tick" data-id="${h.id}" aria-pressed="${ticked(h, day)}"><span class="two"><b>${esc(h.name)}</b><i class="num">${streakText(h, day)}</i></span><span class="tick"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.6 6.5 12 13 4.6"/></svg></span></button>`).join('')}</div></div>`;
}
function tick(id) {
  const d = iso(day), h = data.habits.find((x) => x.id === id), l = (data.log[d] ??= {}), was = tally(day), before = reachedSet();
  if (l[id]) { delete l[id]; if (!Object.keys(l).length) delete data.log[d]; } else l[id] = 1;
  if (!save()) { load(); render(); return; }
  const hit = l[id] && reachedNow(before); if (hit) toast(`Goal reached: ${hit}`);
  /* Unticking a day the habit is no longer scheduled for takes its row away. */
  if (!due(h, day)) { render(); return; }
  const list = dueOn(day), [a, b] = tally(day), [w1, w2] = dayWords(day);
  $$('.row').forEach((r, i) => { r.setAttribute('aria-pressed', ticked(list[i], day)); $('i', r).textContent = streakText(list[i], day); });
  const loop = $('.ring .f'); loop.setAttribute('stroke-dasharray', ringDash(a, b)); loop.setAttribute('stroke-opacity', a ? 1 : 0);
  $('#done').textContent = a; $('#w1').textContent = w1; $('#w2').textContent = w2;
  const s = $(`.strip [data-n="${day}"]`);
  if (s) { const f = $('.f', s), p = parts(day); f.setAttribute('stroke-dasharray', arc(15.4, a, b)); f.setAttribute('stroke-opacity', a ? 1 : 0); s.setAttribute('aria-label', `${WDL[dow(day)]} ${p.d} ${MO[p.m]}, ${a} of ${b} done`); }
  if (a === b && was[0] < b && !calm.matches) $('.ring').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.23,1,.32,1)' });
}
function goDay(n, dir) {
  if (n > today) return;
  day = n; render();
  const el = $('#swipe');
  if (dir && el && !calm.matches) el.animate([{ transform: `translateX(${dir * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.23,1,.32,1)' });
}
function viewFirstRun() {
  const install = isIOS && !standalone;
  return `<header><h1 tabindex="-1">Start your habits</h1><p class="sub">Pick what you want to do every day.</p></header>
${install ? `<section class="note"><b>Put this on your Home Screen first</b><ol><li>Tap Share <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 6.5 12 3l4 3.5M7 10H5v11h14V10h-2"/></svg> in Safari</li><li>Choose Add to Home Screen</li><li>Open Habits from its icon and start there</li></ol><p class="sub">Your iPhone keeps the two apart, so habits you add here in Safari won't show up in the app.</p></section>` : ''}
<div class="chips">${SUGGEST.map((s, i) => `<button class="press" data-act="chip" data-i="${i}" aria-pressed="${chosen.has(i)}">${s}</button>`).join('')}</div>
<div class="rows"><button class="primary press" data-act="start" ${chosen.size ? '' : 'disabled'}>${chosen.size ? `Start with ${plural(chosen.size, 'habit')}` : 'Pick at least one'}</button><button class="plain press" data-act="add">Write my own</button><button class="plain press sub" data-act="import">I have a backup file</button></div>`;
}
const viewNoHabits = () => `<header><h1 tabindex="-1">Today</h1><p class="sub">${WDL[dow(today)]}, ${nice(today)}</p></header><section class="note"><b>No habits right now</b><p class="sub">Your history is safe. Add a habit, or bring one back from the Habits tab.</p></section><button class="primary press" data-act="add">${PLUS}Add a habit</button>`;

/* ---------- Habits ---------- */
const backupDue = () => { const n = Object.keys(data.log).length; return n >= 14 && (!data.lastExport || today - fromIso(data.lastExport) >= 30); };
function viewHabits() {
  const on = active(), off = data.habits.filter((h) => h.archived);
  return `<header class="head"><h1 tabindex="-1">Habits</h1><button class="round press ${backupDue() ? 'due' : ''}" data-act="backup" aria-label="Backup${backupDue() ? ', time to save a copy' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg></button></header>
${on.length ? `<div class="card list">${on.map((h) => `<div class="item" data-id="${h.id}"><button class="grip" aria-label="Move ${esc(h.name)}, use the up and down arrow keys"><svg viewBox="0 0 18 12" aria-hidden="true"><path d="M1 1.5h16M1 6h16M1 10.5h16"/></svg></button><button class="open" data-act="edit" data-id="${h.id}"><span class="two"><b>${esc(h.name)}</b><i>${daysText(daysOn(h, iso(today)))}</i></span>${CHEV}</button></div>`).join('')}</div>` : '<p class="sub">Nothing here yet. Add the first thing you want to do every day.</p>'}
<button class="primary press" data-act="add">${PLUS}Add a habit</button>
${off.length ? `<section class="rows"><h2 class="label">Removed, history kept</h2>${off.map((h) => `<div class="gone"><span class="two"><b>${esc(h.name)}</b><i>Stopped ${nice(fromIso(h.archived))}</i></span><button class="press" data-act="restore" data-id="${h.id}">Bring back</button></div>`).join('')}</section>` : ''}`;
}
function moveHabit(from, to) {
  const on = active(), off = data.habits.filter((h) => h.archived);
  if (to < 0 || to >= on.length || from === to) return false;
  on.splice(to, 0, on.splice(from, 1)[0]);
  data.habits = [...on, ...off];
  return save();
}

/* ---------- Insights ---------- */
const mix = (p) => (p ? `color-mix(in srgb, var(--accent) ${p}%, #1A1A1D)` : '#2C2C31');
const level = (a, b) => { const r = a / b; return r === 1 ? 100 : r > 0.75 ? 64 : r > 0.5 ? 40 : r > 0 ? 20 : 0; };
function span() {
  if (mode === 'week') { const a = monday(today) - back * 7; return [a, Math.min(a + 6, today), a + 6]; }
  const p = parts(today), a = dayNo(new Date(p.y, p.m - back, 1)), z = dayNo(new Date(p.y, p.m - back + 1, 0));
  return [a, Math.min(z, today), z];
}
function detail(n) {
  const [a, b] = tally(n), miss = dueOn(n).filter((h) => !ticked(h, n)).map((h) => h.name);
  return `<div class="pick"><p aria-live="polite"><strong>${WD[dow(n)]} ${parts(n).d}: ${b ? `${a} of ${b}.` : 'nothing due.'}</strong> ${b ? (miss.length ? `${n === today ? 'Still to do' : 'Missed'}: ${esc(miss.length > 4 ? `${miss.slice(0, 3).join(', ')} and ${miss.length - 3} more` : miss.join(', '))}.` : 'Everything done.') : ''}</p>${b ? `<button class="press" data-act="fix" data-n="${n}">Edit</button>` : ''}</div>`;
}
function viewInsights() {
  const head = '<h1 tabindex="-1">Insights</h1>';
  if (!data.habits.length) return head + '<section class="note"><b>Nothing to show yet</b><p class="sub">Tick your habits for a day or two and your graphs will appear here.</p></section>';
  const [a, b, z] = span(), start = firstDay(), week = mode === 'week', p = parts(a);
  if (picked < a || picked > b) picked = b;
  const [x, y] = range(a, b), shown = data.habits.filter((h) => habitRange(h, a, b)[1] > 0);
  let line;
  if (week) {
    const [px, py] = range(a - 7, a - 1), now = Math.round((x / y) * 100), was = Math.round((px / py) * 100);
    /* On a Monday there is nothing fair to compare yet. */
    line = (back ? 'done that week' : 'done so far this week') + (y && py && (back || b > a) ? `,<br>${now === was ? 'same as' : now > was ? `up from ${was}%` : `down from ${was}%`} ${back ? 'the week before' : 'last week'}` : `,<br>${x} of ${plural(y, 'tick')}`);
  } else line = `done in ${MO[p.m]},<br>${x} of ${plural(y, 'tick')}${back ? '' : ' so far'}`;
  const title = week ? (parts(a).m === parts(z).m ? `${parts(a).d} to ${nice(z)}` : `${nice(a)} to ${nice(z)}`) : `${MO[p.m]} ${p.y}`;
  const pager = `<div class="pager"><button data-act="page" data-d="1" aria-label="Earlier" ${a <= start ? 'disabled' : ''}><svg viewBox="0 0 9 16" aria-hidden="true"><path d="M8 1 1 8l7 7"/></svg></button><b>${title}</b><button data-act="page" data-d="-1" aria-label="Later" ${back ? '' : 'disabled'}><svg viewBox="0 0 9 16" aria-hidden="true"><path d="m1 1 7 7-7 7"/></svg></button></div>`;
  return `${head}<div class="seg ${mode}"><button data-act="mode" data-m="week" aria-pressed="${week}">Week</button><button data-act="mode" data-m="month" aria-pressed="${!week}">Month</button></div>
<div class="big"><b class="num">${pc(x, y)}</b><p class="sub">${line}</p></div>
<section class="card chart">${pager}${week ? weekChart(a, z) : monthChart(a, z)}<div id="detail">${detail(picked)}</div>${week ? '' : `<div class="legend">None${[0, 20, 40, 64, 100].map((q) => `<i style="background:${mix(q)}"></i>`).join('')}All done</div>`}</section>
<section>${week ? weekRows(shown, a, b, z) : monthRows(shown, a, b)}</section>`;
}
function weekChart(a, b) {
  const t = []; for (let n = a; n <= b; n++) t.push([n, ...(n > today ? [0, 0] : tally(n))]);
  const top = Math.max(1, ...t.map((r) => r[2])), u = 126 / top;
  return `<div class="bars">${t.map(([n, x, y]) => `<button class="press" data-act="pick" data-n="${n}" ${n > today ? 'disabled' : ''} aria-pressed="${n === picked}" aria-label="${WDL[dow(n)]} ${parts(n).d}, ${n > today ? 'not yet' : y ? `${x} of ${y} done` : 'nothing due'}"><em class="num">${n > today ? '&nbsp;' : y ? x : '–'}</em><span class="col"><span style="height:${y * u}px"><i style="height:${x * u}px"></i></span></span>${WD[dow(n)]}</button>`).join('')}</div>`;
}
function weekRows(list, a, b, z) {
  if (!list.length) return '';
  const rows = list.map((h) => ({ h, r: habitRange(h, a, b) }));
  /* A habit still open today isn't slipping yet, so today only counts here once it is ticked. */
  const past = rows.map(({ h }) => ({ h, r: habitRange(h, a, b === today && !ticked(h, today) ? b - 1 : b) }));
  const low = past.filter((q) => q.r[1] >= 3).sort((p, q) => p.r[0] / p.r[1] - q.r[0] / q.r[1])[0];
  const title = rows.every((q) => q.r[0] === q.r[1]) ? 'Nothing missed' : low && low.r[0] / low.r[1] < 0.6 ? `${low.h.name} ${back ? 'slipped' : 'is slipping'}` : 'Habit by habit';
  return `<h2 style="margin-bottom:6px">${esc(title)}</h2>${rows.map(({ h, r }) => { let s = ''; for (let n = a; n <= z; n++) s += `<i class="${n > today ? 'f' : ticked(h, n) ? 'd' : due(h, n) ? 'm' : ''}"></i>`; return `<div class="weekrow"><span>${esc(h.name)}</span><span class="sq" role="img" aria-label="${r[0]} of ${plural(r[1], 'day')}">${s}</span><b class="num" aria-hidden="true">${r[0]}/${r[1]}</b></div>`; }).join('')}`;
}
function monthChart(a, z) {
  let c = WD.map((w) => `<span>${w}</span>`).join('') + '<span></span>'.repeat(dow(a));
  for (let n = a; n <= z; n++) {
    const [x, y] = n > today ? [0, 0] : tally(n), l = y ? level(x, y) : 0, d = parts(n).d;
    c += y ? `<button class="press num" data-act="pick" data-n="${n}" aria-pressed="${n === picked}" aria-label="${d} ${MO[parts(n).m]}, ${x} of ${y} done" style="background:${mix(l)};color:${l === 100 ? 'var(--on-accent)' : 'var(--ink)'}">${d}</button>` : `<button class="num" disabled aria-label="${d} ${MO[parts(n).m]}, ${n > today ? 'not yet' : 'nothing due'}">${d}</button>`;
  }
  return `<div class="cal">${c}</div>`;
}
function monthRows(list, a, b) {
  if (!list.length) return '';
  const rows = list.map((h) => { const [x, y] = habitRange(h, a, b); return { h, r: x / y, t: pc(x, y) }; }).sort((p, q) => p.r - q.r);
  return `<h2 style="margin-bottom:6px">${rows.length > 1 ? 'Weakest first' : 'Your habit'}</h2>${rows.map(({ h, t }) => `<div class="monthrow"><div><span>${esc(h.name)}</span><small class="num">${h.archived ? `Best ${best(h)}` : `Streak ${streak(h, today)}, best ${best(h)}`}</small><b class="num">${t}</b></div><i aria-hidden="true"><i style="width:${t}"></i></i></div>`).join('')}`;
}

/* ---------- Goals ----------
   A goal lives in a week, a month or a year. kind "habit" counts ticks of one habit, "count" adds up logged amounts, "tick" is done or not.
   repeat goals run from `from` until `ended`; one-off goals list the periods they were given in `periods`, and keep their progress when carried over.
   A count goal can also count towards a longer one with the same unit (`up`). */
const num = (x) => (Math.round(x * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
const goalById = (id) => data.goals.find((g) => g.id === id);
const habitById = (id) => data.habits.find((h) => h.id === id);
function period(span, n) {
  if (span === 'week') { const a = monday(n); return [a, a + 6]; }
  const p = parts(n);
  return span === 'month' ? [dayNo(new Date(p.y, p.m, 1)), dayNo(new Date(p.y, p.m + 1, 0))] : [dayNo(new Date(p.y, 0, 1)), dayNo(new Date(p.y, 11, 31))];
}
/* ago 0 is now, 1 the one before, -1 the next one. */
function periodAgo(span, ago) {
  const p = parts(today);
  return period(span, span === 'week' ? today - ago * 7 : dayNo(span === 'month' ? new Date(p.y, p.m - ago, 1) : new Date(p.y - ago, 0, 1)));
}
function periodName(span, a, z) {
  const p = parts(a);
  return span === 'week' ? (p.m === parts(z).m ? `${p.d} to ${nice(z)}` : `${nice(a)} to ${nice(z)}`) : span === 'month' ? `${MO[p.m]} ${p.y}` : String(p.y);
}
const liveIn = (g, a) => { const d = iso(a); return g.repeat ? d >= g.from && !(g.ended && d >= g.ended) : g.periods.includes(d); };
const goalsIn = (span, a) => data.goals.filter((g) => g.span === span && liveIn(g, a));
const goalStart = (g, a) => (g.repeat ? a : Math.min(a, fromIso(g.periods[0])));
const aimRaw = (g, a) => { const d = iso(a); let t = g.aims[0].n; for (const x of g.aims) if (x.from <= d) t = x.n; return t; };
const aim = (g, a, z) => (g.kind === 'tick' ? 1 : g.kind === 'habit' && g.repeat ? Math.min(aimRaw(g, a), z - a + 1) : aimRaw(g, a));
const allEntries = (g) => [...g.entries.map((e) => ({ ...e, g })), ...data.goals.filter((k) => k.up === g.id).flatMap(allEntries)];
function perDay(g, a, z) {
  const m = new Map();
  if (g.kind === 'habit') { for (let n = a; n <= Math.min(z, today); n++) if (data.log[iso(n)]?.[g.habit]) m.set(n, 1); }
  else if (g.kind === 'count') for (const e of allEntries(g)) { const n = fromIso(e.d); if (n >= a && n <= z) m.set(n, (m.get(n) ?? 0) + e.n); }
  return m;
}
const doneOn = (g, a, z) => { if (g.repeat) return g.done[iso(a)] ?? null; const d = Object.values(g.done)[0]; return d && d <= iso(z) ? d : null; };
function amount(g, a, z) {
  if (g.kind === 'tick') return doneOn(g, a, z) ? 1 : 0;
  let s = 0; for (const v of perDay(g, goalStart(g, a), z).values()) s += v;
  return Math.round(s * 100) / 100;
}
const share = (g, a, z) => Math.min(1, amount(g, a, z) / aim(g, a, z));
const goalUnit = (g, n) => (g.kind === 'habit' ? (n === 1 ? 'day' : 'days') : g.unit);
function goalTitle(g, a, z) {
  if (g.kind === 'habit') return `${habitById(g.habit)?.name ?? 'Habit'}, ${plural(aim(g, a, z), 'day')}`;
  if (g.kind === 'tick') return g.name;
  const t = aimRaw(g, a);
  return new RegExp(`(^|\\D)${t}(\\D|$)`).test(g.name.replace(/,/g, '')) ? g.name : `${g.name} ${num(t)} ${g.unit}`.trim();
}
const goalShort = (g) => (g.kind === 'habit' ? habitById(g.habit)?.name ?? 'Habit' : g.name);
const isLate = (g, a, z) => g.kind !== 'tick' && today >= a && today <= z && share(g, a, z) < (today - a) / (z - a + 1) * 0.9 - 0.02;
/* The first finished week, month or year that hasn't been looked back on. */
function toReview() {
  for (const s of SPANS) { const [a] = periodAgo(s, 1); if ((data.reviewed[s] ?? '') < iso(a) && goalsIn(s, a).length) return s; }
  return null;
}
let gspan = 'week', gago = 0, gopen = null, gform = null, keep = {}, ideasOn = new Set();
const gview = () => periodAgo(gspan, gago);
/* With nothing set and the period nearly over, start on the next one. */
function settle() { gago = 0; ideasOn.clear(); const [a, z] = gview(); if (!goalsIn(gspan, a).length && (z - today) / (z - a + 1) < 0.1) gago = -1; }

const MARK = (f) => `<path d="M116 70h26" stroke="#0C0C0E" stroke-width="8" stroke-linecap="butt" transform="rotate(${(f * 360).toFixed(1)} 70 70)"/><path d="M118.5 70h21" stroke="#F5F5F7" stroke-width="3.5" transform="rotate(${(f * 360).toFixed(1)} 70 70)"/>`;
function nowShare(a, z) { const d = new Date(); return (today - a + (d.getHours() * 60 + d.getMinutes()) / 1440) / (z - a + 1); }
function viewGoals() {
  const [a, z] = gview(), list = goalsIn(gspan, a), past = z < today, next = a > today, rev = toReview();
  const head = `<header class="head"><h1 tabindex="-1">Goals</h1><button class="round press go" data-act="gadd" aria-label="Add a goal">${PLUS}</button></header>
<div class="seg three" style="--at:${SPANS.indexOf(gspan)}">${SPANS.map((s) => `<button data-act="gspan" data-s="${s}" aria-pressed="${s === gspan}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
${rev ? `<button class="row press" data-act="review" data-s="${rev}"><span class="two"><b>Look back on last ${rev}</b><i>${lookback(rev)}</i></span>${CHEV}</button>` : ''}
<div class="pager wide"><button data-act="gpage" data-d="1" aria-label="Earlier" ${data.goals.some((g) => g.span === gspan && (g.repeat ? g.from : g.periods[0]) < iso(a)) ? '' : 'disabled'}><svg viewBox="0 0 9 16" aria-hidden="true"><path d="M8 1 1 8l7 7"/></svg></button><b>${periodName(gspan, a, z)}</b><button data-act="gpage" data-d="-1" aria-label="Later" ${gago > -1 ? '' : 'disabled'}><svg viewBox="0 0 9 16" aria-hidden="true"><path d="m1 1 7 7-7 7"/></svg></button></div>`;
  if (!list.length) return head + (past ? `<section class="note"><b>No goals then</b><p class="sub">Nothing was set for this ${gspan}.</p></section>` : viewGoalIdeas(a, z, next));
  const avg = list.reduce((s, g) => s + share(g, a, z), 0) / list.length, n = list.filter((g) => share(g, a, z) >= 1).length, gone = (today - a) / (z - a + 1);
  const slow = list.filter((g) => isLate(g, a, z)).sort((p, q) => share(p, a, z) - share(q, a, z))[0], left = z - today;
  const title = next ? 'Ready to go' : past ? (n === list.length ? 'All reached' : `${n} of ${list.length} reached`) : n === list.length ? 'All reached' : today === a && !avg ? `A fresh ${gspan}` : avg > nowShare(a, z) + 0.05 ? `Ahead of the ${gspan}` : avg >= gone - 0.03 ? 'On pace' : avg >= gone - 0.25 ? 'Slightly behind' : 'Behind';
  const line = next ? `Starts ${a - today === 1 ? 'tomorrow' : `in ${a - today} days`}.` : past ? `That ${gspan} is over.` : `${left ? `${plural(left, 'day')} left.` : `Last day of the ${gspan}.`}${slow ? ` ${goalShort(slow)} needs a push.` : ''}`;
  return `${head}<section class="ringrow"><div class="ring num pct"><svg viewBox="0 0 140 140" aria-hidden="true">${ringSvg(avg, 1)}${past || next ? '' : MARK(nowShare(a, z))}</svg><div><b>${Math.round(avg * 100)}</b><small>%</small></div></div><div><h2>${title}</h2><p class="sub">${esc(line)}</p>${past || next ? '' : `<p class="key"><i></i>Where the ${gspan} is now</p>`}</div></section>
<section class="rows goals"><h2>${next ? plural(list.length, 'goal') : `${n} of ${list.length} reached`}</h2>${list.map((g) => goalRow(g, a, z, past, next)).join('')}</section>`;
}
function goalRow(g, a, z, past, next) {
  const v = amount(g, a, z), t = aim(g, a, z), done = v >= t, late = !done && isLate(g, a, z), when = g.kind === 'tick' && doneOn(g, a, z), name = goalTitle(g, a, z);
  const sub = g.kind === 'tick' ? (when ? `Done on ${nice(fromIso(when))}` : past ? 'Not done' : 'Not done yet') : done ? `Reached, ${num(v)} ${goalUnit(g, v)}` : `${num(v)} of ${num(t)} ${goalUnit(g, t)}`;
  let art = '';
  if (g.kind === 'habit' && gspan === 'week') { for (let n = a; n <= z; n++) { const on = data.log[iso(n)]?.[g.habit]; art += `<i class="${on ? 'd' : n > today ? 'f' : 'm'}"></i>`; } art = `<span class="g7">${art}</span>`; }
  else if (g.kind !== 'tick' && gspan === 'year') {
    const m = Array(12).fill(0); for (const [n, x] of perDay(g, a, z)) m[parts(n).m] += x;
    art = `<span class="g12">${m.map((x, i) => `<span class="${!past && !next && i === parts(today).m ? 'now' : ''}"><i class="${past || (!next && i <= parts(today).m) ? 'on' : ''}"><i style="height:${Math.min(100, x / (t / 12) * 100).toFixed(1)}%"></i></i>${MO[i][0]}</span>`).join('')}</span>`;
  } else if (g.kind !== 'tick') art = `<span class="gbar"><i><i style="transform:translateX(${(Math.min(1, v / t) * 100 - 100).toFixed(1)}%)"></i></i>${past || next ? '' : `<b style="left:${(nowShare(a, z) * 100).toFixed(1)}%"></b>`}</span>`;
  const side = g.kind === 'count' ? (past || next ? '' : `<button class="gadd press" data-act="glog" data-id="${g.id}" aria-label="Add to ${esc(name)}">${PLUS}</button>`)
    : g.kind === 'tick' ? `<button class="gtick press" data-act="gtick" data-id="${g.id}" aria-pressed="${!!when}" aria-label="${esc(name)}" ${next ? 'disabled' : ''}><span class="tick"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.6 6.5 12 13 4.6"/></svg></span></button>`
      : '<span class="glink" role="img" aria-label="Counts by itself from your habit"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8.2 11.8a3.6 3.6 0 0 0 5.4.4l2.6-2.6a3.6 3.6 0 0 0-5.1-5.1L10 5.6M11.8 8.2a3.6 3.6 0 0 0-5.4-.4l-2.6 2.6a3.6 3.6 0 0 0 5.1 5.1L10 14.4"/></svg></span>';
  return `<div class="goal ${done ? 'done' : ''} is-${g.kind}"><button class="gopen" data-act="goal" data-id="${g.id}"><b>${esc(name)}</b><span class="gsub num">${esc(sub)}${late ? '<strong>, behind</strong>' : ''}</span>${art}</button>${side}</div>`;
}
/* Ideas come from the person's own habits first. */
function goalIdeas() {
  const t = { week: 5, month: 20, year: 200 }[gspan];
  const out = active().slice(0, gspan === 'week' ? 6 : 4).map((h) => { const k = daysOn(h, iso(today)).filter(Boolean).length; return { kind: 'habit', habit: h.id, n: gspan === 'week' ? Math.min(t, k) : gspan === 'month' ? Math.min(t, k * 4) : Math.min(t, k * 50) }; }).map((x) => ({ ...x, t: `${habitById(x.habit).name}, ${plural(x.n, 'day')}` }));
  if (gspan === 'month') out.push({ kind: 'count', name: 'Read', unit: 'books', n: 2, t: 'Read 2 books' });
  if (gspan === 'year') out.push({ kind: 'count', name: 'Read', unit: 'books', n: 24, t: 'Read 24 books' }, { kind: 'count', name: 'Run', unit: 'km', n: 1000, t: 'Run 1,000 km' });
  return out;
}
function viewGoalIdeas(a, z, next) {
  const ideas = goalIdeas(), ask = gspan === 'year' ? `What do you want from ${parts(a).y}?` : `What do you want from ${next ? 'next' : 'this'} ${gspan}?`;
  return `<section class="card start">${gspan === 'year' ? `<span class="g12 tall" aria-hidden="true">${MO.map((m) => `<span><i></i>${m[0]}</span>`).join('')}</span>` : ''}<div><h2>${ask}</h2><p class="sub">Pick two or three. ${gspan === 'week' ? "You'll see each day if you're keeping up." : `You'll see all ${gspan} if you're keeping up.`}</p></div></section>
<div class="chips">${ideas.map((x, i) => `<button class="press" data-act="idea" data-i="${i}" aria-pressed="${ideasOn.has(i)}">${esc(x.t)}</button>`).join('')}</div>
<div class="rows">${ideas.length ? `<button class="primary press" data-act="ideas" ${ideasOn.size ? '' : 'disabled'}>${ideasOn.size ? `Start with ${plural(ideasOn.size, 'goal')}` : 'Pick at least one'}</button>` : ''}<button class="${ideas.length ? 'plain' : 'primary'} press" data-act="gadd">Write my own</button></div>`;
}
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8).padEnd(4, '0');
function makeGoal(o) {
  return { id: newId('g'), span: o.span, kind: o.kind, name: o.name ?? '', unit: o.unit ?? '', habit: o.habit ?? null, aims: [{ from: o.start, n: o.n ?? 1 }], repeat: !!o.repeat, from: o.start, ended: null, periods: [o.start], entries: [], done: {}, up: o.up ?? null };
}

/* ---------- one goal ---------- */
const LADDER = [1, 2, 3, 5, 10, 15, 20, 30, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
function quickAmounts(g, a) {
  const t = aimRaw(g, a), i = Math.min(LADDER.length - 3, Math.max(0, LADDER.filter((x) => x <= t / 20).length - 1)), out = [];
  for (const x of [...g.entries.slice(-8).reverse().map((e) => e.n), ...LADDER.slice(i, i + 3)]) if (!out.includes(x) && out.length < 3) out.push(x);
  return out.sort((p, q) => p - q);
}
function goalChart(g, a, z) {
  const N = z - a + 1, t = aim(g, a, z), end = Math.min(z, today), x = (n) => ((n - a + 1) / N) * 290, y = (v) => 136 - Math.min(1, v / t) * 116, day = perDay(g, a, z);
  let sum = 0; for (const [n, v] of perDay(g, goalStart(g, a), a - 1)) sum += v;
  let p = `M0 ${y(sum).toFixed(1)}`;
  for (const n of [...day.keys()].sort((q, r) => q - r)) { p += ` L${x(n).toFixed(1)} ${y(sum).toFixed(1)}`; sum += day.get(n); p += ` L${x(n).toFixed(1)} ${y(sum).toFixed(1)}`; }
  p += ` L${x(end).toFixed(1)} ${y(sum).toFixed(1)}`;
  const nx = x(end), tag = { week: ['Mon', 'Sun'], month: ['1', String(N)], year: ['Jan', 'Dec'] }[g.span], cur = today <= z;
  return `<section class="card gchart"><svg viewBox="0 0 330 164" role="img" aria-label="${esc(`${num(sum)} of ${num(t)} ${goalUnit(g, t)}`)}"><path d="M0 20H290M0 78H290" stroke="#F5F5F7" stroke-opacity=".09" stroke-width="1"/><path d="M0 136H290" stroke="#F5F5F7" stroke-opacity=".2" stroke-width="1"/><path d="M0 136 290 20" stroke="#B4B4BA" stroke-width="1.5" stroke-dasharray="6 4" stroke-linecap="butt"/><path class="area" d="${p} L${nx.toFixed(1)} 136 L0 136 Z"/><path class="line" d="${p}"/><circle cx="${nx.toFixed(1)}" cy="${y(sum).toFixed(1)}" r="6"/><text x="298" y="24">${num(t)}</text><text x="298" y="140">0</text>${!cur || nx > 60 ? `<text x="0" y="158">${tag[0]}</text>` : ''}${cur ? `<text class="nowt" x="${Math.min(270, Math.max(20, nx)).toFixed(1)}" y="158" text-anchor="middle">Today</text>` : ''}${!cur || nx < 225 ? `<text x="290" y="158" text-anchor="end">${tag[1]}</text>` : ''}</svg><p class="sub">The dashed line is an even pace.</p></section>`.replace('class="card gchart"', `class="card gchart is-${g.kind}"`);
}
function viewGoal() {
  const g = goalById(gopen); if (!g) { tab = 'goals'; return viewGoals(); }
  const [a, z] = gview(), v = amount(g, a, z), t = aim(g, a, z), past = z < today, next = a > today, left = Math.max(0, Math.round((t - v) * 100) / 100), up = g.up && goalById(g.up);
  const canToday = g.kind === 'habit' && !data.log[iso(today)]?.[g.habit] ? 1 : 0, days = g.kind === 'habit' ? z - today + canToday : z - today + 1;
  const line2 = !left ? (past ? '' : 'Anything more is a bonus') : past ? `That ${g.span} is over` : next ? `Starts ${nice(a)}` : g.kind === 'habit' ? (left > days ? `Only ${plural(days, 'day')} left to do it` : `${plural(days, 'day')} left to do it`) : `About ${num(Math.ceil(left / days * 10) / 10)} ${g.unit} a day gets you there`;
  const top = `<div class="head"><button class="back" data-act="gback"><svg viewBox="0 0 10 17" aria-hidden="true"><path d="M8.5 1.5 1.5 8.5l7 7"/></svg>Goals</button><button class="edit" data-act="gedit" data-id="${g.id}">Edit</button></div><h1 tabindex="-1" class="gh">${esc(goalTitle(g, a, z))}</h1>`;
  if (g.kind === 'tick') {
    const when = doneOn(g, a, z);
    return `${top}<p class="sub">${when ? `Done on ${nice(fromIso(when))}.` : past ? 'Not done.' : `${periodName(g.span, a, z)}, not done yet.`}</p>${next ? '' : `<button class="${when ? 'plain card' : 'primary'} press" data-act="gtick" data-id="${g.id}">${when ? 'Mark as not done' : 'Mark as done'}</button>`}`;
  }
  const rows = g.kind === 'count' ? allEntries(g).filter((e) => { const n = fromIso(e.d); return n >= goalStart(g, a) && n <= z; }).sort((p, q) => (p.d < q.d ? 1 : p.d > q.d ? -1 : 0)) : [];
  return `${top}<div class="big"><b class="num">${num(v)}</b><p class="sub">of ${num(t)} ${esc(goalUnit(g, t))}${left ? `, ${num(left)} to go.` : '. Goal reached.'}${line2 ? `<br>${esc(line2)}` : ''}</p></div>
${next ? '' : goalChart(g, a, z)}
${g.kind === 'habit' ? `<p class="sub">Fills in by itself when you tick ${esc(goalShort(g))} on Today.</p>` : past || next ? '' : `<section class="rows"><h2 class="label">Add ${esc(g.unit || 'to it')}</h2><div class="quick">${quickAmounts(g, a).map((q) => `<button class="press num" data-act="gquick" data-id="${g.id}" data-n="${q}">${num(q)}</button>`).join('')}<button class="press other" data-act="glog" data-id="${g.id}">Other</button></div></section>`}
${rows.length ? `<section class="glist">${rows.slice(0, 12).map((e) => `<div><span>${esc(dayTag(fromIso(e.d)))}${e.g.id === g.id ? '' : `<small>from ${esc(goalTitle(e.g, ...period(e.g.span, fromIso(e.d))))}</small>`}</span><b class="num">${num(e.n)} ${esc(g.unit)}</b><button data-act="gundo" data-id="${e.g.id}" data-e="${e.id}" aria-label="Remove ${num(e.n)} ${esc(g.unit)}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m1.5 1.5 9 9M10.5 1.5l-9 9"/></svg></button></div>`).join('')}</section>` : ''}
${up ? `<button class="row press" data-act="goalup" data-id="${up.id}"><span class="two"><i>Also counts towards</i><b>${esc(goalTitle(up, ...period(up.span, a)))}, ${num(amount(up, ...period(up.span, a)))} so far</b></span>${CHEV}</button>` : ''}`;
}
const dayTag = (n) => (n === today ? 'Today' : n === today - 1 ? 'Yesterday' : `${WD[dow(n)]} ${nice(n)}`);
function reachedNow(before) { for (const g of data.goals) { const [a, z] = period(g.span, today); if (liveIn(g, a) && !before.has(g.id) && share(g, a, z) >= 1) return goalTitle(g, a, z); } return null; }
const reachedSet = () => new Set(data.goals.filter((g) => { const [a, z] = period(g.span, today); return liveIn(g, a) && share(g, a, z) >= 1; }).map((g) => g.id));
function logAmount(id, n, d = iso(today)) {
  const g = goalById(id), before = reachedSet(), e = { id: newId('e'), d, n: Math.round(n * 100) / 100 };
  g.entries.push(e); if (!save()) { g.entries.pop(); return; }
  if (sheet) closeSheet();
  const y = scrollY; render(); scrollTo(0, y);
  const hit = reachedNow(before);
  toast(hit ? `Goal reached: ${hit}` : `Added ${num(e.n)} ${g.unit}`.trim() + '.', 'Undo', () => { g.entries = g.entries.filter((x) => x.id !== e.id); save(); render(); });
}
function logSheet(id) {
  const g = goalById(id), [a, z] = period(g.span, today);
  gform = { log: id, yesterday: false };
  openSheet(goalTitle(g, a, z), `<div class="quick">${quickAmounts(g, a).map((q) => `<button class="press num" data-act="gquick" data-id="${id}" data-n="${q}">${num(q)}</button>`).join('')}</div>
<form id="log-form" class="rows" style="gap:16px" novalidate><div class="field"><label class="label" for="log-n">${g.unit ? `Or type the ${esc(g.unit)}` : 'Or type an amount'}</label><input id="log-n" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" aria-describedby="err"></div>
<div class="field"><span class="label">When</span><div class="seg two2" style="--at:0"><button type="button" data-act="lday" data-y="0" aria-pressed="true">Today</button><button type="button" data-act="lday" data-y="1" aria-pressed="false">Yesterday</button></div></div>
<p class="err" id="err" role="alert"></p><button class="primary press" type="submit">Add</button></form>`);
}
const readNumber = (s) => { const t = String(s).trim().replace(/\s/g, ''), n = Number(/^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.')); return Number.isFinite(n) && n > 0 && n <= 1e7 ? Math.round(n * 100) / 100 : null; };

/* ---------- new or edited goal ---------- */
const AIMS = { week: 5, month: 20, year: 200 };
function goalSheet(g) {
  const [a] = gview(), now = periodAgo(gspan, 0)[0];
  if (g) { gform = { id: g.id, span: g.span, kind: g.kind, habit: g.habit, name: g.name, unit: g.unit, n: String(aimRaw(g, a)), repeat: g.repeat && !g.ended, up: g.up, next: false }; }
  else { const h = active()[0]; gform = { id: null, span: gspan, kind: h ? 'habit' : 'count', habit: h?.id ?? null, name: '', unit: '', n: '', repeat: gspan !== 'year', up: undefined, next: a > now }; gform.n = h ? String(defaultAim()) : ''; }
  openSheet(g ? 'Edit goal' : 'New goal', '<form id="goal-form" class="rows" style="gap:18px" novalidate></form>');
  drawGoalForm();
}
function defaultAim() { const h = habitById(gform.habit); return h && gform.span === 'week' ? Math.min(5, daysOn(h, iso(today)).filter(Boolean).length) : AIMS[gform.span]; }
const longer = () => { const u = gform.unit.trim().toLowerCase(); return gform.kind !== 'count' || !u ? [] : data.goals.filter((k) => k.id !== gform.id && k.kind === 'count' && SPANS.indexOf(k.span) > SPANS.indexOf(gform.span) && k.unit.toLowerCase() === u && (k.repeat ? !k.ended : k.periods.some((p) => fromIso(p) >= period(k.span, today)[0]))).sort((p, q) => SPANS.indexOf(p.span) - SPANS.indexOf(q.span)); };
function drawGoalForm() {
  const f = gform, el = $('#goal-form'), S = f.span, start = periodAgo(S, f.next ? -1 : 0), max = f.kind === 'habit' ? { week: 7, month: 31, year: 366 }[S] : null, ups = longer();
  if (f.up === undefined && ups.length) f.up = ups.find((k) => k.name.trim().toLowerCase() === f.name.trim().toLowerCase())?.id;
  const kinds = [['habit', 'Follow a habit', 'Counts by itself when you tick the habit'], ['count', 'Count to a number', 'Pages, kilometres, books. You log it'], ['tick', 'Just finish it', 'One thing, done or not done']];
  el.innerHTML = `${f.id ? '' : `<div class="field"><div class="seg three" style="--at:${SPANS.indexOf(S)}">${SPANS.map((s) => `<button type="button" data-act="fspan" data-s="${s}" aria-pressed="${s === S}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div><div class="chips small">${[0, 1].map((x) => `<button type="button" class="press" data-act="fnext" data-x="${x}" aria-pressed="${!!x === f.next}">${x ? 'Next' : 'This'} ${S}</button>`).join('')}<span class="sub">${periodName(S, ...start)}</span></div></div>
<div class="field"><span class="label">How it counts</span><div class="kinds">${kinds.map(([k, t, s]) => `<button type="button" data-act="fkind" data-k="${k}" aria-pressed="${k === f.kind}" ${k === 'habit' && !active().length ? 'disabled' : ''}><span class="two"><b>${t}</b><i>${k === 'habit' && !active().length ? 'Add a habit first' : s}</i></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.6 6.5 12 13 4.6"/></svg></button>`).join('')}</div></div>`}
${f.kind === 'habit' ? `<div class="field"><span class="label">Which habit</span><div class="hscroll">${data.habits.filter((h) => !h.archived || h.id === f.habit).map((h) => `<button type="button" class="press" data-act="fhabit" data-id="${h.id}" aria-pressed="${h.id === f.habit}">${esc(h.name)}</button>`).join('')}</div></div>`
    : `<div class="field"><label class="label" for="goal-name">${f.kind === 'count' ? 'What you do' : 'Goal'}</label><input id="goal-name" type="text" maxlength="60" autocomplete="off" enterkeyhint="next" placeholder="${f.kind === 'count' ? 'Run' : 'Finish the quotation page'}" value="${esc(f.name)}"></div>`}
${f.kind === 'tick' ? '' : `<div class="target"><div class="field"><label class="label" for="goal-n">${f.kind === 'habit' ? 'Days' : 'Target'}</label><div class="stepper"><button type="button" class="press" data-act="fstep" data-d="-1" aria-label="Less"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 9h14"/></svg></button><input id="goal-n" class="num" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${f.kind === 'habit' ? '' : { week: 20, month: 80, year: 1000 }[S]}" value="${esc(f.n)}"><button type="button" class="press" data-act="fstep" data-d="1" aria-label="More">${PLUS}</button></div></div>${f.kind === 'count' ? `<div class="field unit"><label class="label" for="goal-unit">Unit</label><input id="goal-unit" type="text" maxlength="16" autocomplete="off" autocapitalize="none" enterkeyhint="done" placeholder="km" value="${esc(f.unit)}"></div>` : ''}</div>`}
<div class="field" id="up-slot">${upHtml(ups)}</div>
<button type="button" class="switch" role="switch" data-act="frepeat" aria-checked="${f.repeat}"><span class="two"><b>Repeat every ${S}</b><i>It starts again from zero each time</i></span><span class="sw" aria-hidden="true"><i></i></span></button>
<p class="err" id="err" role="alert"></p><div class="rows"><button class="primary press" type="submit">${f.id ? 'Save' : 'Add goal'}</button>${f.id ? `<button type="button" class="plain press red" data-act="gdelete" data-id="${f.id}">Delete goal</button>` : ''}</div>`;
  el.dataset.max = max ?? '';
}
const upHtml = (ups) => (ups.length ? `<span class="label">Also counts towards</span><div class="hscroll">${ups.map((k) => { const [a, z] = period(k.span, today); return `<button type="button" class="press" data-act="fup" data-id="${k.id}" aria-pressed="${gform.up === k.id}">${esc(goalTitle(k, a, z))}</button>`; }).join('')}<button type="button" class="press" data-act="fup" data-id="" aria-pressed="${!gform.up}">Nothing else</button></div>` : '');
function readGoalForm() { const v = (s) => $(s)?.value; gform.name = v('#goal-name') ?? gform.name; gform.unit = v('#goal-unit') ?? gform.unit; gform.n = v('#goal-n') ?? gform.n; }
function submitGoal() {
  readGoalForm();
  const f = gform, err = (t, s) => { $('#err').textContent = t; if (s) $(s).focus(); };
  const name = f.name.trim(), unit = f.unit.trim(), n = f.kind === 'tick' ? 1 : readNumber(f.n);
  if (f.kind === 'habit' && !habitById(f.habit)) return err('Pick a habit first.');
  if (f.kind !== 'habit' && !name) return err('Give it a name first.', '#goal-name');
  if (!n) return err('Set a target above zero.', '#goal-n');
  if (f.kind === 'habit' && (n > { week: 7, month: 31, year: 366 }[f.span] || n % 1)) return err(`Pick a whole number of days that fits in a ${f.span}.`, '#goal-n');
  const up = f.up && longer().some((k) => k.id === f.up) ? f.up : null;
  const g = f.id && goalById(f.id);
  if (g) {
    const [a, z] = gview(), from = iso(a);
    Object.assign(g, { name, unit, habit: f.kind === 'habit' ? f.habit : null, up });
    if (aimRaw(g, a) !== n) { g.aims = g.aims.filter((x) => x.from !== from); g.aims.push({ from, n }); g.aims.sort((p, q) => (p.from < q.from ? -1 : 1)); }
    if (f.repeat && !g.repeat) { g.repeat = true; g.from = g.periods[0]; g.ended = null; for (const p of Object.keys(g.done)) if (!g.periods.includes(p)) delete g.done[p]; }
    else if (f.repeat) g.ended = null;
    else if (g.repeat && !g.ended) g.ended = iso(z + 1);
  } else {
    data.goals.push(makeGoal({ span: f.span, kind: f.kind, habit: f.kind === 'habit' ? f.habit : null, name: f.kind === 'habit' ? '' : name, unit: f.kind === 'count' ? unit : '', n, repeat: f.repeat, start: iso(periodAgo(f.span, f.next ? -1 : 0)[0]), up }));
    gspan = f.span; gago = f.next ? -1 : 0; tab = 'goals';
    navigator.storage?.persist?.().catch(() => {});
  }
  save(); closeSheet(); render(!g);
}
function deleteGoal(id) {
  const was = JSON.stringify(data.goals), g = goalById(id), up = g.up && goalById(g.up), name = goalTitle(g, ...gview());
  /* What was logged here keeps counting towards the longer goal. */
  if (up) up.entries.push(...g.entries);
  for (const k of data.goals) if (k.up === id) k.up = g.up;
  data.goals = data.goals.filter((x) => x.id !== id);
  save(); closeSheet(); tab = 'goals'; render(true);
  toast(`Deleted ${name}.`, 'Undo', () => { data.goals = JSON.parse(was); save(); render(); });
}
function tickGoal(id) {
  const g = goalById(id), [a, z] = gview();
  if (doneOn(g, a, z)) { if (g.repeat) delete g.done[iso(a)]; else g.done = {}; } else g.done[iso(a)] = iso(Math.min(today, z));
  save(); const y = scrollY; render(); scrollTo(0, y);
}

/* ---------- looking back ---------- */
const lookback = (s) => { const [a, z] = periodAgo(s, 1), l = goalsIn(s, a); return `${l.filter((g) => share(g, a, z) >= 1).length} of ${plural(l.length, 'goal')} reached`; };
let rspan = 'week';
const goesOn = (g) => g.repeat && !g.ended;
function viewReview() {
  const [a, z] = periodAgo(rspan, 1), [b] = periodAgo(rspan, 0), list = goalsIn(rspan, a), won = list.filter((g) => share(g, a, z) >= 1), open = list.filter((g) => share(g, a, z) < 1);
  const says = (g) => (g.kind === 'tick' ? 'Not done' : `${num(amount(g, a, z))} of ${num(aim(g, a, z))} ${goalUnit(g, 2)}`);
  const next = goalsIn(rspan, b).filter((g) => !open.includes(g)).length + open.filter((g) => keep[g.id] !== false).length;
  return `<button class="back" data-act="tab" data-tab="goals"><svg viewBox="0 0 10 17" aria-hidden="true"><path d="M8.5 1.5 1.5 8.5l7 7"/></svg>Goals</button>
<header class="head look"><div><p class="sub">${periodName(rspan, a, z)}</p><h1 tabindex="-1">You reached <span>${won.length} of ${list.length}</span></h1></div><div class="ring mini"><svg viewBox="0 0 140 140" aria-hidden="true">${ringSvg(won.length, list.length)}</svg></div></header>
${won.length ? `<section class="glist won">${won.map((g) => `<div><i><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.6 6.5 12 13 4.6"/></svg></i><span>${esc(goalTitle(g, a, z))}</span><b class="num">${g.kind === 'tick' ? 'Done' : `${num(amount(g, a, z))} ${esc(goalUnit(g, 2))}`}</b></div>`).join('')}</section>` : ''}
${open.length ? `<section class="rows"><h2>${open.length === 1 ? 'What about this one?' : open.length === 2 ? 'What about these two?' : 'What about these?'}</h2>${open.map((g) => { const k = keep[g.id] !== false; return `<div class="card pickone"><p><b>${esc(goalTitle(g, a, z))}</b><span class="num">${esc(says(g))}</span></p><div><button class="press" data-act="keep" data-id="${g.id}" data-k="1" aria-pressed="${k}">${goesOn(g) ? 'Try again' : 'Carry over'}</button><button class="press" data-act="keep" data-id="${g.id}" data-k="0" aria-pressed="${!k}">Let it go</button></div></div>`; }).join('')}</section>` : '<p class="sub">Nothing left over. Nice work.</p>'}
<div class="rows push"><p class="sub mid">${next ? `${plural(next, 'goal')} this ${rspan}` : `No goals set for this ${rspan} yet`}</p><button class="primary press" data-act="reviewed">Start this ${rspan}</button></div>`;
}
function finishReview() {
  const [a, z] = periodAgo(rspan, 1), [b, y] = periodAgo(rspan, 0), B = iso(b);
  for (const g of goalsIn(rspan, a)) {
    if (share(g, a, z) >= 1) continue;
    if (keep[g.id] === false) { if (goesOn(g)) g.ended = B; else if (!g.repeat) g.periods = g.periods.filter((p) => p < B); }
    else if (g.repeat) { if (g.ended && g.ended <= B) g.ended = iso(y + 1); }
    else if (!g.periods.includes(B)) g.periods.push(B);
  }
  data.reviewed[rspan] = iso(a); keep = {}; save(); gspan = rspan; gago = 0; tab = 'goals'; render(true);
}

/* ---------- Backup ---------- */
function viewBackup() {
  const ago = data.lastExport ? today - fromIso(data.lastExport) : null, dots = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  return `<button class="back" data-act="tab" data-tab="habits"><svg viewBox="0 0 10 17" aria-hidden="true"><path d="M8.5 1.5 1.5 8.5l7 7"/></svg>Habits</button><h1 tabindex="-1" style="margin-top:-8px">Backup</h1>
<section class="card vault"><div><svg viewBox="0 0 74 98" aria-hidden="true"><path d="M10 0h38l26 26v62a10 10 0 0 1-10 10H10A10 10 0 0 1 0 88V10A10 10 0 0 1 10 0z" fill="#2E2E34"/><path d="M48 0v16a10 10 0 0 0 10 10h16z" fill="#4A4A52"/>${dots.map((i) => `<rect x="${13 + (i % 3) * 17.5}" y="${40 + Math.floor(i / 3) * 17.5}" width="13" height="13" rx="4" fill="#FF6A3D" ${i === 4 || i === 8 ? 'opacity=".35"' : ''}/>`).join('')}</svg><div><h2>${ago === null ? 'Not backed up yet' : ago <= 0 ? 'Saved today' : `Last saved ${plural(ago, 'day')} ago`}</h2><p class="sub">${data.habits.length ? `${plural(data.habits.length, 'habit')}${data.goals.length ? ` and ${plural(data.goals.length, 'goal')}` : ''}, with every tick since ${nice(firstDay())}` : 'Nothing to back up yet'}</p></div></div>
<button class="primary press" data-act="export" ${data.habits.length || data.goals.length ? '' : 'disabled'}>Export my history</button></section>
<button class="row press" data-act="import" style="min-height:62px"><span class="two"><b>Import a backup</b><i>For a new phone, or after a reset</i></span>${CHEV}</button>
<p class="sub" style="color:var(--soft)">Your habits live only on this device. Removing the app or clearing its data erases them, so export a copy once a month.</p>
${data.habits.length ? '<button class="hold press" data-hold>Hold to erase everything<span aria-hidden="true">Hold to erase everything</span></button>' : ''}`;
}
async function exportData() {
  const name = `habits-backup-${iso(today)}.json`, text = JSON.stringify({ app: 'habits', ...data, lastExport: iso(today) }, null, 1);
  const done = () => { data.lastExport = iso(today); save(); if (tab === 'backup') render(); };
  const file = new File([text], name, { type: 'application/json' });
  let share = false;
  try { share = isIOS && !!navigator.canShare?.({ files: [file] }); } catch {}
  if (share) {
    try { await navigator.share({ files: [file] }); done(); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file), a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
  done(); toast('Backup file saved to your downloads.');
}
async function importFile(file) {
  let next;
  try { if (file.size > 2e7) throw 0; next = clean(JSON.parse(await file.text())); if (!next.habits.length && !next.goals.length) throw 0; }
  catch { toast("That file isn't a Habits backup."); return; }
  const n = Object.values(next.log).reduce((s, d) => s + Object.keys(d).length, 0), sum = `${plural(next.habits.length, 'habit')}${next.goals.length ? `, ${plural(next.goals.length, 'goal')}` : ''} and ${plural(n, 'tick')}`;
  const put = () => { const old = data; data = next; if (!save()) { data = old; return; } day = picked = today; back = 0; tab = 'today'; closeSheet(); render(true); toast(`Restored ${sum}.`, 'Undo', () => { data = old; save(); render(); }); };
  if (!data.habits.length && !data.goals.length) put();
  else ask('Replace what is here?', `The backup has ${sum}. It takes the place of everything now on this device.`, 'Replace', put);
}
function eraseAll() {
  const old = data; data = blank(); if (!save()) { data = old; return; }
  chosen.clear(); tab = 'today'; day = picked = today; back = 0; render(true);
  toast('Everything erased.', 'Undo', () => { data = old; save(); render(); });
}

/* ---------- sheets ---------- */
const root = $('#sheet-root');
let lastFocus = null;
function openSheet(title, body, opts = {}) {
  lastFocus = document.activeElement;
  root.innerHTML = `<div class="scrim" data-act="close"></div><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="bar"><div><h2>${esc(title)}</h2><button class="x press" data-act="close" aria-label="Close"><span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m1.5 1.5 9 9M10.5 1.5l-9 9"/></svg></span></button></div></div>${body}</section>`;
  const el = $('.sheet', root); sheet = { el };
  $('#app').inert = true; document.documentElement.style.overflow = 'hidden';
  el.getBoundingClientRect(); root.classList.add('open'); el.classList.add('anim'); el.style.transform = 'none';
  (opts.focus ? $(opts.focus, el) : $('.x', el)).focus({ preventScroll: true });
  fitKeyboard();
}
function closeSheet() {
  if (!sheet) return;
  const { el } = sheet; sheet = null;
  el.classList.add('anim', 'out'); el.style.transform = 'translateY(100%)';
  $('#app').inert = false; document.documentElement.style.overflow = '';
  $('.scrim', root).style.opacity = 0; root.style.pointerEvents = 'none';
  setTimeout(() => { if (!sheet) { root.classList.remove('open'); root.innerHTML = ''; } root.style.pointerEvents = ''; }, 210);
  if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
}
/* iOS draws the keyboard over the page, so lift the sheet by the part it covers. */
function fitKeyboard() {
  const v = visualViewport;
  if (!sheet || !v) return;
  root.style.bottom = Math.max(0, innerHeight - v.height - v.offsetTop) + 'px';
}
visualViewport?.addEventListener('resize', fitKeyboard);
visualViewport?.addEventListener('scroll', fitKeyboard);
let onYes = null;
function ask(title, text, yes, fn) {
  onYes = fn;
  openSheet(title, `<p class="sub" style="color:var(--soft)">${esc(text)}</p><div class="rows"><button class="primary danger press" data-act="yes">${esc(yes)}</button><button class="plain press" data-act="close">Cancel</button></div>`);
}
let form = null;
function habitSheet(h) {
  form = { id: h?.id ?? null, days: [...(h ? daysOn(h, iso(today)) : [1, 1, 1, 1, 1, 1, 1])] };
  openSheet(h ? 'Edit habit' : 'New habit', `<form id="habit-form" class="rows" style="gap:20px" novalidate>
<div class="field"><label class="label" for="habit-name">Name</label><input id="habit-name" type="text" maxlength="60" autocomplete="off" enterkeyhint="done" placeholder="Gym, study, call home" value="${esc(h?.name ?? '')}" aria-describedby="err"></div>
<div class="field"><div class="top"><span class="label">Days that count</span><span id="days-text" aria-live="polite">${daysText(form.days)}</span></div><div class="days">${WDL.map((w, i) => `<button type="button" class="press" data-act="wd" data-i="${i}" aria-pressed="${!!form.days[i]}" aria-label="${w}">${w[0]}</button>`).join('')}</div><p class="sub" style="font-size:14px">Rest days don't break your streak.</p></div>
<p class="err" id="err" role="alert"></p>
<div class="rows"><button class="primary press" type="submit">${h ? 'Save' : 'Add habit'}</button>${h ? `<button type="button" class="plain press red" data-act="remove" data-id="${h.id}">Remove habit</button>` : ''}</div></form>`, { focus: h ? null : '#habit-name' });
}
const newHabit = (name, days) => ({ id: newId('h'), name, created: iso(today), archived: null, gaps: [], sched: [{ from: iso(today), days }] });
function submitHabit() {
  const name = $('#habit-name').value.trim(), err = (t) => { $('#err').textContent = t; };
  if (!name) { err('Give it a name first.'); $('#habit-name').focus(); return; }
  if (!form.days.some(Boolean)) { err('Pick at least one day.'); return; }
  if (active().some((h) => h.id !== form.id && h.name.toLowerCase() === name.toLowerCase())) { err('You already have a habit with that name.'); return; }
  const h = data.habits.find((x) => x.id === form.id);
  if (h) {
    h.name = name;
    if (daysOn(h, iso(today)).join() !== form.days.join()) { const l = h.sched[h.sched.length - 1]; if (l.from >= iso(today)) l.days = form.days; else h.sched.push({ from: iso(today), days: form.days }); }
  } else data.habits.push(newHabit(name, form.days));
  save(); closeSheet(); render();
}
function removeHabit(id) {
  const h = data.habits.find((x) => x.id === id);
  h.archived = iso(today); save(); closeSheet(); render();
  toast(`Removed ${h.name}. Its history stays.`, 'Undo', () => { h.archived = null; save(); render(); });
}
function restoreHabit(id) {
  const h = data.habits.find((x) => x.id === id);
  if (h.archived < iso(today)) h.gaps.push({ from: h.archived, to: iso(today) });
  h.archived = null; save(); render();
}

/* ---------- toast ---------- */
let toastTimer = 0, toastFn = null;
function toast(text, action, fn) {
  const t = $('#toast'); toastFn = fn ?? null;
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button data-act="toast">${esc(action)}</button>` : ''}`;
  t.classList.add('on'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), action ? 7000 : 4000);
}

/* ---------- input ---------- */
let swallow = false;
/* Moves the thumb of a segmented control first, then redraws. */
function slide(b, then) { const s = b.closest('.seg'), all = $$('button', s); s.style.setProperty('--at', all.indexOf(b)); all.forEach((x) => x.setAttribute('aria-pressed', x === b)); if (then) setTimeout(then, calm.matches ? 0 : 130); }
const ACT = {
  tab: (b) => { tab = b.dataset.tab; if (tab === 'today') day = today; if (tab === 'goals') settle(); if (tab === 'insights') { back = 0; picked = today; } render(true); },
  day: (b) => { const n = +b.dataset.n; if (n !== day) goDay(n, Math.sign(n - day)); },
  tick: (b) => tick(b.dataset.id),
  chip: (b) => { const i = +b.dataset.i; if (!chosen.delete(i)) chosen.add(i); b.setAttribute('aria-pressed', chosen.has(i)); const s = $('[data-act=start]'); s.disabled = !chosen.size; s.textContent = chosen.size ? `Start with ${plural(chosen.size, 'habit')}` : 'Pick at least one'; },
  start: () => { data.habits.push(...[...chosen].sort((a, b) => a - b).map((i) => newHabit(SUGGEST[i], [1, 1, 1, 1, 1, 1, 1]))); chosen.clear(); save(); navigator.storage?.persist?.().catch(() => {}); render(true); },
  add: () => habitSheet(null),
  edit: (b) => habitSheet(data.habits.find((h) => h.id === b.dataset.id)),
  remove: (b) => removeHabit(b.dataset.id),
  restore: (b) => restoreHabit(b.dataset.id),
  wd: (b) => { const i = +b.dataset.i; form.days[i] = form.days[i] ? 0 : 1; b.setAttribute('aria-pressed', !!form.days[i]); $('#days-text').textContent = daysText(form.days); $('#err').textContent = ''; },
  mode: (b) => { if (mode === b.dataset.m) return; mode = b.dataset.m; back = 0; const s = $('.seg'); s.classList.toggle('month', mode === 'month'); s.classList.toggle('week', mode === 'week'); setTimeout(render, calm.matches ? 0 : 130); },
  page: (b) => { back = Math.max(0, back + +b.dataset.d); picked = span()[1]; const y = scrollY; render(); scrollTo(0, y); $(`[data-act=page][data-d="${b.dataset.d}"]`)?.focus({ preventScroll: true }); },
  pick: (b) => { picked = +b.dataset.n; $$('[data-act=pick]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#detail').innerHTML = detail(picked); },
  fix: (b) => { tab = 'today'; day = +b.dataset.n; render(true); },
  backup: () => { tab = 'backup'; render(true); },
  export: exportData,
  import: () => { const f = $('#import-file'); f.value = ''; f.click(); },
  close: closeSheet,
  gspan: (b) => { if (gspan === b.dataset.s) return; gspan = b.dataset.s; settle(); slide(b, () => render()); },
  gpage: (b) => { gago = Math.max(-1, gago + +b.dataset.d); ideasOn.clear(); render(); $(`[data-act=gpage][data-d="${b.dataset.d}"]`)?.focus({ preventScroll: true }); },
  gadd: () => goalSheet(null),
  gedit: (b) => goalSheet(goalById(b.dataset.id)),
  gdelete: (b) => deleteGoal(b.dataset.id),
  goal: (b) => { gopen = b.dataset.id; tab = 'goal'; render(true); },
  goalup: (b) => { const u = goalById(b.dataset.id), [a] = gview(); gopen = u.id; gspan = u.span; gago = u.span === 'year' ? parts(today).y - parts(a).y : (parts(today).y - parts(a).y) * 12 + parts(today).m - parts(a).m; render(true); },
  gback: () => { tab = 'goals'; render(true); },
  glog: (b) => logSheet(b.dataset.id),
  gquick: (b) => logAmount(b.dataset.id, +b.dataset.n, iso(today - (sheet && gform?.yesterday ? 1 : 0))),
  lday: (b) => { gform.yesterday = b.dataset.y === '1'; slide(b); },
  gundo: (b) => { const g = goalById(b.dataset.id), e = g.entries.find((x) => x.id === b.dataset.e), y = scrollY; g.entries = g.entries.filter((x) => x !== e); save(); render(); scrollTo(0, y); toast(`Removed ${num(e.n)} ${g.unit}`.trim() + '.', 'Undo', () => { g.entries.push(e); save(); render(); }); },
  gtick: (b) => tickGoal(b.dataset.id),
  idea: (b) => { const i = +b.dataset.i; if (!ideasOn.delete(i)) ideasOn.add(i); b.setAttribute('aria-pressed', ideasOn.has(i)); const s = $('[data-act=ideas]'); s.disabled = !ideasOn.size; s.textContent = ideasOn.size ? `Start with ${plural(ideasOn.size, 'goal')}` : 'Pick at least one'; },
  ideas: () => { const start = iso(gview()[0]), l = goalIdeas(); for (const i of [...ideasOn].sort((p, q) => p - q)) data.goals.push(makeGoal({ ...l[i], span: gspan, start, repeat: gspan !== 'year' })); ideasOn.clear(); save(); navigator.storage?.persist?.().catch(() => {}); render(true); },
  fspan: (b) => { readGoalForm(); gform.span = b.dataset.s; const [a, z] = periodAgo(gform.span, 0); gform.next = (z - today) / (z - a + 1) < 0.1; gform.repeat = gform.kind !== 'tick' && gform.span !== 'year'; if (gform.kind === 'habit') gform.n = String(defaultAim()); drawGoalForm(); $(`[data-act=fspan][data-s=${gform.span}]`).focus(); },
  fnext: (b) => { readGoalForm(); gform.next = b.dataset.x === '1'; drawGoalForm(); $(`[data-act=fnext][data-x="${b.dataset.x}"]`).focus(); },
  fkind: (b) => { readGoalForm(); const k = b.dataset.k; if (k === gform.kind) return; gform.kind = k; gform.n = k === 'habit' ? String(defaultAim()) : ''; gform.repeat = k !== 'tick' && gform.span !== 'year'; drawGoalForm(); $(`[data-act=fkind][data-k=${k}]`).focus({ preventScroll: true }); },
  fhabit: (b) => { gform.habit = b.dataset.id; $$('[data-act=fhabit]').forEach((x) => x.setAttribute('aria-pressed', x === b)); },
  fstep: (b) => { const i = $('#goal-n'), v = readNumber(i.value) ?? 0, big = gform.kind === 'habit' ? (gform.span === 'year' ? 10 : 1) : v >= 500 ? 50 : v >= 50 ? 5 : 1, m = +$('#goal-form').dataset.max || 1e7; i.value = String(Math.min(m, Math.max(1, Math.round((v + big * +b.dataset.d) * 100) / 100))); $('#err').textContent = ''; },
  fup: (b) => { gform.up = b.dataset.id || null; gform.upSet = true; $$('[data-act=fup]').forEach((x) => x.setAttribute('aria-pressed', x === b)); },
  frepeat: (b) => { gform.repeat = !gform.repeat; b.setAttribute('aria-checked', gform.repeat); },
  review: (b) => { rspan = b.dataset.s; keep = {}; tab = 'review'; render(true); },
  keep: (b) => { keep[b.dataset.id] = b.dataset.k === '1'; const y = scrollY; render(); scrollTo(0, y); $(`[data-act=keep][data-id="${b.dataset.id}"][data-k="${b.dataset.k}"]`)?.focus({ preventScroll: true }); },
  reviewed: finishReview,
  yes: () => { const f = onYes; closeSheet(); f?.(); },
  toast: () => { $('#toast').classList.remove('on'); toastFn?.(); toastFn = null; }
};
addEventListener('click', (e) => {
  if (swallow) { swallow = false; e.preventDefault(); return; }
  const h = e.target.closest('[data-hold]');
  if (h && e.detail === 0) return ask('Erase everything?', 'This removes every habit, tick and goal on this device.', 'Erase', eraseAll);
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) ACT[b.dataset.act]?.(b);
});
addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'goal-form') submitGoal();
  else if (e.target.id === 'log-form') { const n = readNumber($('#log-n').value); if (n) logAmount(gform.log, n, iso(today - (gform.yesterday ? 1 : 0))); else { $('#err').textContent = 'Type a number above zero.'; $('#log-n').focus(); } }
  else submitHabit();
});
addEventListener('input', (e) => { const w = $('#err'); if (w) w.textContent = ''; if (e.target.id === 'goal-unit' || e.target.id === 'goal-name') { readGoalForm(); const s = $('#up-slot'); if (s) { const ups = longer(); if (!gform.id && !gform.upSet) gform.up = ups.find((k) => k.name.trim().toLowerCase() === gform.name.trim().toLowerCase())?.id; s.innerHTML = upHtml(ups); } } });
$('#import-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importFile(f); });
addEventListener('contextmenu', (e) => { if (e.target.closest('button')) e.preventDefault(); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheet) closeSheet();
  const g = e.target.closest?.('.grip');
  if (g && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const id = g.parentElement.dataset.id, i = active().findIndex((h) => h.id === id);
    if (moveHabit(i, i + (e.key === 'ArrowUp' ? -1 : 1))) { render(); $(`.item[data-id="${id}"] .grip`).focus(); }
  }
});

/* One pointer gesture at a time: swipe days, reorder, drag a sheet shut, or hold to erase. */
let g = null;
addEventListener('pointerdown', (e) => {
  swallow = false;
  if (g || e.button) return;
  const grip = e.target.closest('.grip'), hold = e.target.closest('[data-hold]'), bar = e.target.closest('.sheet .bar'), sw = e.target.closest('#swipe');
  const base = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, hist: [] };
  if (grip) {
    const el = grip.parentElement, items = $$('.item');
    if (items.length < 2) return;
    g = { ...base, kind: 'sort', el, items, from: items.indexOf(el), to: items.indexOf(el), y0: e.pageY, tops: items.map((i) => i.offsetTop), hs: items.map((i) => i.offsetHeight) };
    el.classList.add('drag'); el.parentElement.style.overflow = 'visible'; grip.setPointerCapture(e.pointerId);
  } else if (hold) {
    hold.classList.add('going');
    g = { ...base, kind: 'hold', el: hold, timer: setTimeout(() => { hold.classList.remove('going'); g = null; swallow = true; eraseAll(); }, 2000) };
  } else if (bar && !e.target.closest('.x')) { g = { ...base, kind: 'sheet', el: sheet?.el }; sheet?.el.classList.remove('anim'); bar.setPointerCapture(e.pointerId); }
  else if (sw && tab === 'today') g = { ...base, kind: 'swipe', el: sw, on: false };
});
addEventListener('pointermove', (e) => {
  if (!g || e.pointerId !== g.id) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y;
  g.hist.push([e.timeStamp, e.clientX, e.clientY]); if (g.hist.length > 6) g.hist.shift();
  if (g.kind === 'hold') { if (Math.hypot(dx, dy) > 24) endGesture(e, true); return; }
  if (g.kind === 'sheet') { if (g.el) g.el.style.transform = `translateY(${dy > 0 ? dy : dy / 8}px)`; return; }
  if (g.kind === 'swipe') {
    if (!g.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      if (Math.abs(dx) < 10) return;
      g.on = true; g.x = e.clientX; try { g.el.setPointerCapture(e.pointerId); } catch {}
      return;
    }
    const wall = dx < 0 && day >= today;
    g.el.style.transform = `translateX(${wall ? dx * 0.18 : dx}px)`; g.el.style.opacity = wall ? 1 : Math.max(0.3, 1 - Math.abs(dx) / 420);
    return;
  }
  const d = e.pageY - g.y0, { items, from, tops, hs } = g, mid = tops[from] + d + hs[from] / 2;
  let to = 0; items.forEach((_, i) => { if (i !== from && mid > tops[i] + hs[i] / 2) to++; });
  g.to = to; g.el.style.transform = `translateY(${d}px)`;
  items.forEach((el, i) => { if (i === from) return; const s = i > from && i <= to ? -hs[from] : i < from && i >= to ? hs[from] : 0; el.style.transform = s ? `translateY(${s}px)` : ''; });
});
function endGesture(e, cancelled) {
  if (!g || e.pointerId !== g.id) return;
  const s = g; g = null;
  const h = s.hist, first = h[0], last = h[h.length - 1], dt = first && last ? Math.max(1, last[0] - first[0]) : 1;
  const vx = first ? (last[1] - first[1]) / dt : 0, vy = first ? (last[2] - first[2]) / dt : 0;
  if (s.kind === 'hold') { clearTimeout(s.timer); s.el.classList.remove('going'); return; }
  if (s.kind === 'sheet') {
    if (!s.el) return;
    s.el.classList.add('anim');
    if (!cancelled && (e.clientY - s.y > 120 || (vy > 0.4 && e.clientY > s.y))) closeSheet(); else s.el.style.transform = 'none';
    return;
  }
  if (s.kind === 'swipe') {
    if (!s.on) return;
    swallow = true; setTimeout(() => { swallow = false; }, 60);
    const dx = e.clientX - s.x, dir = dx > 0 ? -1 : 1;
    if (!cancelled && (Math.abs(dx) > 80 || (Math.abs(vx) > 0.35 && Math.sign(vx) === Math.sign(dx))) && !(dir > 0 && day >= today)) { goDay(day + dir, dir); return; }
    const from = s.el.style.transform, o = s.el.style.opacity; s.el.style.transform = ''; s.el.style.opacity = '';
    if (!calm.matches) s.el.animate([{ transform: from, opacity: o }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.23,1,.32,1)' });
    return;
  }
  if (!cancelled && s.to !== s.from) moveHabit(s.from, s.to);
  render();
}
addEventListener('pointerup', (e) => endGesture(e, false));
addEventListener('pointercancel', (e) => endGesture(e, true));

/* A new day while the app sits open, or data changed in another tab. */
function wake() { const n = dayNo(); if (n === today) return; const was = today; today = n; if (day === was) day = n; if (picked === was) picked = n; if (!sheet && !g) render(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
addEventListener('pageshow', wake);
setInterval(wake, 30000);
addEventListener('storage', (e) => { if (e.key === KEY) { load(); if (!sheet) render(); } });

load(); render();
if (loadProblem) toast("Your saved habits couldn't be read. Import your last backup to get them back.");
if ('serviceWorker' in navigator) {
  /* An update is only switched to while nobody has touched the screen yet. Otherwise it is there at the next start. */
  let touched = false;
  addEventListener('pointerdown', () => { touched = true; }, { once: true, capture: true });
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!touched && !sheet) location.reload(); }, { once: true });
  /* Looking for an update waits until the first screen is up. */
  const look = () => setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => {}), navigator.serviceWorker.controller ? 1500 : 0);
  if (document.readyState === 'complete') look(); else addEventListener('load', look, { once: true });
}
}
