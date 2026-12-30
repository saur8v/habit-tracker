/* Habits: a daily checklist that keeps everything on this device.
   Data shape (localStorage key "habits.v1"):
   { v, habits: [{ id, name, created, archived, gaps, sched: [{ from, days }] }],
     log: { "2026-12-30": { habitId: 1 } }, lastExport }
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

/* ---------- dates: a day is a whole number, stored as YYYY-MM-DD ---------- */
const dayNo = (d = new Date()) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const fromIso = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5);
const dow = (n) => (((n + 3) % 7) + 7) % 7;
const monday = (n) => n - dow(n);
const parts = (n) => { const d = new Date(n * 864e5); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() }; };
const nice = (n) => { const p = parts(n); return `${p.d} ${MO[p.m]}${p.y === parts(dayNo()).y ? '' : ' ' + p.y}`; };

/* ---------- data ---------- */
const blank = () => ({ v: 1, habits: [], log: {}, lastExport: null });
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
  $$('nav button').forEach((b) => ((tab === b.dataset.tab || (tab === 'backup' && b.dataset.tab === 'habits')) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  view.innerHTML = ({ today: viewToday, habits: viewHabits, insights: viewInsights, backup: viewBackup })[tab]();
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
  const d = iso(day), h = data.habits.find((x) => x.id === id), l = (data.log[d] ??= {}), was = tally(day);
  if (l[id]) { delete l[id]; if (!Object.keys(l).length) delete data.log[d]; } else l[id] = 1;
  if (!save()) { load(); render(); return; }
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

/* ---------- Backup ---------- */
function viewBackup() {
  const ago = data.lastExport ? today - fromIso(data.lastExport) : null, dots = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  return `<button class="back" data-act="tab" data-tab="habits"><svg viewBox="0 0 10 17" aria-hidden="true"><path d="M8.5 1.5 1.5 8.5l7 7"/></svg>Habits</button><h1 tabindex="-1" style="margin-top:-8px">Backup</h1>
<section class="card vault"><div><svg viewBox="0 0 74 98" aria-hidden="true"><path d="M10 0h38l26 26v62a10 10 0 0 1-10 10H10A10 10 0 0 1 0 88V10A10 10 0 0 1 10 0z" fill="#2E2E34"/><path d="M48 0v16a10 10 0 0 0 10 10h16z" fill="#4A4A52"/>${dots.map((i) => `<rect x="${13 + (i % 3) * 17.5}" y="${40 + Math.floor(i / 3) * 17.5}" width="13" height="13" rx="4" fill="#FF6A3D" ${i === 4 || i === 8 ? 'opacity=".35"' : ''}/>`).join('')}</svg><div><h2>${ago === null ? 'Not backed up yet' : ago <= 0 ? 'Saved today' : `Last saved ${plural(ago, 'day')} ago`}</h2><p class="sub">${data.habits.length ? `${plural(data.habits.length, 'habit')}, with every tick since ${nice(firstDay())}` : 'Nothing to back up yet'}</p></div></div>
<button class="primary press" data-act="export" ${data.habits.length ? '' : 'disabled'}>Export my history</button></section>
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
  try { if (file.size > 2e7) throw 0; next = clean(JSON.parse(await file.text())); if (!next.habits.length) throw 0; }
  catch { toast("That file isn't a Habits backup."); return; }
  const n = Object.values(next.log).reduce((s, d) => s + Object.keys(d).length, 0), sum = `${plural(next.habits.length, 'habit')} and ${plural(n, 'tick')}`;
  const put = () => { const old = data; data = next; if (!save()) { data = old; return; } day = picked = today; back = 0; tab = 'today'; closeSheet(); render(true); toast(`Restored ${sum}.`, 'Undo', () => { data = old; save(); render(); }); };
  if (!data.habits.length) put();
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
const newHabit = (name, days) => ({ id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8).padEnd(4, '0'), name, created: iso(today), archived: null, gaps: [], sched: [{ from: iso(today), days }] });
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
const ACT = {
  tab: (b) => { tab = b.dataset.tab; if (tab === 'today') day = today; if (tab === 'insights') { back = 0; picked = today; } render(true); },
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
  yes: () => { const f = onYes; closeSheet(); f?.(); },
  toast: () => { $('#toast').classList.remove('on'); toastFn?.(); toastFn = null; }
};
addEventListener('click', (e) => {
  if (swallow) { swallow = false; e.preventDefault(); return; }
  const h = e.target.closest('[data-hold]');
  if (h && e.detail === 0) return ask('Erase everything?', 'This removes every habit and tick on this device.', 'Erase', eraseAll);
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) ACT[b.dataset.act]?.(b);
});
addEventListener('submit', (e) => { e.preventDefault(); submitHabit(); });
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
  /* When an update arrives while the app is open, switch to it straight away. */
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!sheet && !g) location.reload(); }, { once: true });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
}
