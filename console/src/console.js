import './console.css';

{ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Bungee&display=swap'; document.head.appendChild(l); }

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const D = 864e5, SUSPECT_PPS = 8; // points per second above this looks like cheating
const today = () => new Date().toISOString().slice(0, 10);
function toast(m) { const el = $('toast'); el.textContent = m; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2400); }
const MODE = { endless: 'Endless', daily: 'Daily arena', mirror: 'Mirror', tight: 'Tight loop' };

/* ---------- data: live server or sample ---------- */
let conn = null;
try { conn = JSON.parse(sessionStorage.getItem('echoloop-console')); } catch {}

function sampleStore() {
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const names = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Isha', 'Vihaan', 'Anaya', 'Arjun', 'Sara', 'Neel', 'Tara', 'Dev', 'Kiara', 'Yash', 'Zoya', 'Ira', 'Om', 'Riya', 'Ayaan'];
  const rows = names.map((n, i) => { const secs = 15 + r() * 60; return { id: i + 1, player_id: 100 + i, name: n, score: Math.round(secs * (2 + r() * 4.5)), echoes: Math.floor(secs / 5), seconds: +secs.toFixed(1), hidden: 0, status: 'active' }; });
  rows.push({ id: 99, player_id: 199, name: 'h4x0r', score: 9999, echoes: 3, seconds: 12, hidden: 0, status: 'active' });
  rows.forEach((x) => (x.pps = +(x.score / x.seconds).toFixed(1)));
  const cfg = { ads_enabled: true, ads_every_n_runs: 3, ads_grace_runs: 2, ads_min_seconds_between: 90, mode_mirror_enabled: true, mode_tight_enabled: true, leaderboard_enabled: true, announcement: '', ad_ecpm_inr: 35 };
  const audit = [];
  const log = (a, t) => audit.unshift({ id: audit.length + 1, actor: 'owner', action: a, target: String(t), at: Date.now() });
  const dau = Array.from({ length: 14 }, (_, i) => ({ d: new Date(Date.now() - (13 - i) * D).toISOString().slice(0, 10), n: Math.round(420 + i * 55 + r() * 120) }));
  return {
    async stats() {
      const ads = 31840;
      return { players: 8420, dau: dau.at(-1).n, new_24h: 386, runs_24h: 9120, avg_run_seconds: 34.6, paywall_views_30d: 15200, trials_30d: 912, trial_rate_30d: 6.0,
        ads_30d: ads, ad_revenue_30d_inr: Math.round(ads / 1000 * cfg.ad_ecpm_inr), sub_revenue_30d_inr: 61 * 399 + 22 * 2499, daily_players_today: rows.length,
        runs_by_mode: [{ mode: 'endless', n: 31200 }, { mode: 'daily', n: 14800 }, { mode: 'mirror', n: 6100 }, { mode: 'tight', n: 4300 }], dau_14d: dau };
    },
    async leaderboard() { return { date: today(), rows: [...rows].sort((a, b) => b.score - a.score) }; },
    async scoreAction(id, a) { rows.find((x) => x.id === id).hidden = a === 'hide' ? 1 : 0; log('score_' + a, id); },
    async playerAction(pid, a) { rows.filter((x) => x.player_id === pid).forEach((x) => (x.status = a === 'ban' ? 'banned' : 'active')); log('player_' + a, pid); },
    async config() { return { ...cfg }; },
    async saveConfig(v) { Object.assign(cfg, v); log('config_update', Object.keys(v).join(',')); return { ...cfg }; },
    async audit() { return audit; },
  };
}
function liveStore(url, token) {
  const req = async (p, opt = {}) => {
    const r = await fetch(url.replace(/\/$/, '') + '/admin' + p, { ...opt, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' } });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || 'Request failed (' + r.status + ')');
    return b;
  };
  const post = (p, body, method = 'POST') => req(p, { method, body: JSON.stringify(body) });
  return {
    stats: () => req('/stats'), leaderboard: (d) => req('/leaderboard?date=' + (d || today())),
    scoreAction: (id, action) => post(`/scores/${id}`, { action }), playerAction: (id, action) => post(`/players/${id}`, { action }),
    config: () => req('/config'), saveConfig: (v) => post('/config', v, 'PUT'), audit: () => req('/audit'),
  };
}
let store = conn ? liveStore(conn.url, conn.token) : sampleStore();
const paintConn = () => { const el = $('connLabel'); el.textContent = conn ? 'Live: ' + new URL(conn.url).host : 'Sample data'; el.classList.toggle('live', !!conn); $('connBtn').textContent = conn ? 'Disconnect' : 'Connect server'; };
$('connBtn').onclick = () => {
  if (conn) { conn = null; try { sessionStorage.removeItem('echoloop-console'); } catch {} store = sampleStore(); paintConn(); show(page); return; }
  $('cErr').hidden = true; $('connDlg').showModal();
};
$('connForm').addEventListener('submit', async (e) => {
  const v = e.submitter?.value;
  if (v === 'cancel') return;
  if (v === 'sample') { conn = null; store = sampleStore(); paintConn(); show(page); return; }
  e.preventDefault();
  const url = $('cUrl').value.trim(), token = $('cTok').value;
  try {
    const s = liveStore(url, token); await s.stats();
    conn = { url, token }; store = s; try { sessionStorage.setItem('echoloop-console', JSON.stringify(conn)); } catch {}
    $('connDlg').close(); paintConn(); show(page); toast('Connected');
  } catch (err) { $('cErr').textContent = 'Could not connect: ' + err.message + '. Check the address, the token, and CORS_ORIGINS on the server.'; $('cErr').hidden = false; }
});

/* ---------- pages ---------- */
let page = 'overview', lbDate = today(), chart = [];
$('nav').onclick = (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.p); };
async function show(p) {
  page = p; document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.p === p));
  try { await PAGES[p](); } catch (err) { $('main').innerHTML = `<div class="empty">Could not load: ${esc(err.message)}</div>`; }
  try { const lb = await store.leaderboard(today()); const f = lb.rows.filter((x) => !x.hidden && x.pps > SUSPECT_PPS).length; $('cntFlag').textContent = f ? f + ' flagged' : ''; } catch {}
}
const ro = new ResizeObserver(() => drawChart());
function drawChart() {
  const fig = $('chart'); if (!fig) return;
  const W = fig.clientWidth, H = fig.clientHeight, m = { l: 40, r: 8, t: 18, b: 24 }, max = Math.max(...chart.map((d) => d.n), 1);
  const mag = 10 ** Math.floor(Math.log10(max)), top = Math.max(4, Math.ceil(max / mag) * mag), bw = (W - m.l - m.r) / Math.max(1, chart.length);
  const y = (v) => m.t + (H - m.t - m.b) * (1 - v / top);
  let s = '';
  for (let v = 0; v <= top; v += top / 4) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--edge)"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${+v.toFixed(1)}</text>`;
  chart.forEach((d, i) => {
    const x = m.l + i * bw, last = i === chart.length - 1;
    s += `<rect x="${x + bw * 0.15}" y="${y(d.n)}" width="${bw * 0.7}" height="${y(0) - y(d.n)}" rx="3" fill="${last ? 'var(--ok)' : 'var(--mari)'}"/>`;
    if (i % (W < 520 ? 3 : 2) === 0 || last) s += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${d.d.slice(5)}</text>`;
  });
  const l = chart.at(-1); if (l) s += `<text x="${m.l + (chart.length - 0.5) * bw}" y="${y(l.n) - 6}" text-anchor="end" style="fill:var(--ink);font-weight:700">${l.n} today</text>`;
  fig.querySelector('svg').innerHTML = s;
}

const PAGES = {
  async overview() {
    const s = await store.stats(); chart = s.dau_14d || [];
    const max = Math.max(...s.runs_by_mode.map((x) => x.n), 1), total = s.ad_revenue_30d_inr + s.sub_revenue_30d_inr;
    $('main').innerHTML = `
      <div><h1>${inr(total)} earned in 30 days from ${s.players.toLocaleString('en-IN')} players</h1>
      <p class="muted">${conn ? 'Live data.' : 'Sample data. Connect your server to see real numbers.'} Subscriptions are before store fees. Ad revenue is an estimate from the eCPM in Live settings. AdMob has the exact figure.</p></div>
      <div class="kpis">
        <div class="kpi"><small>Daily players</small><strong>${s.dau.toLocaleString('en-IN')}</strong><small>+${s.new_24h} new today</small></div>
        <div class="kpi"><small>Runs, 24 h</small><strong>${s.runs_24h.toLocaleString('en-IN')}</strong><small>avg ${s.avg_run_seconds}s each</small></div>
        <div class="kpi"><small>Loop Pass revenue, 30 d</small><strong>${inr(s.sub_revenue_30d_inr)}</strong></div>
        <div class="kpi"><small>Ad revenue, 30 d (est.)</small><strong>${inr(s.ad_revenue_30d_inr)}</strong><small>${s.ads_30d.toLocaleString('en-IN')} ads shown</small></div>
        <div class="kpi ${s.trial_rate_30d < 4 ? 'warn' : ''}"><small>Paywall → trial</small><strong>${s.trial_rate_30d}%</strong><small>${s.trials_30d} trials from ${s.paywall_views_30d.toLocaleString('en-IN')} views</small></div>
        <div class="kpi"><small>Daily arena today</small><strong>${s.daily_players_today}</strong><small>players on the board</small></div>
      </div>
      <div class="grid2">
        <div class="panel"><h3>Daily players, last 14 days</h3><div class="fig" id="chart"><svg></svg></div></div>
        <div class="panel"><h3>Runs by mode, 7 days</h3><div class="hbars">${s.runs_by_mode.map((x) => `<div class="hbar"><span>${esc(MODE[x.mode] || x.mode || 'Other')}</span><div class="track"><div style="width:${(x.n / max) * 100}%"></div></div><b>${x.n.toLocaleString('en-IN')}</b></div>`).join('')}</div>
        <p class="note" style="margin-top:12px">Target: 4%+ of paywall views start a trial. Below that, try changing the paywall headline or showing it later.</p></div>
      </div>`;
    ro.disconnect(); ro.observe($('chart')); drawChart();
  },
  async leaderboard() {
    const lb = await store.leaderboard(lbDate), flagged = lb.rows.filter((x) => !x.hidden && x.pps > SUSPECT_PPS);
    $('main').innerHTML = `<div><h1>${flagged.length ? `${flagged.length} suspicious score${flagged.length === 1 ? '' : 's'} on ${esc(lb.date)}` : `Daily leaderboard, ${esc(lb.date)}`}</h1>
      <p class="muted">Scores above ${SUSPECT_PPS} points per second are flagged. Hide a score to drop it from the board, or ban the player to block all their future scores.</p></div>
      <div class="toolbar"><label>Date <input type="date" id="lbDate" value="${esc(lb.date)}"></label></div>
      ${lb.rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th class="num">#</th><th>Player</th><th class="num">Score</th><th class="num">Echoes</th><th class="num">Seconds</th><th class="num">Pts/s</th><th>Status</th><th></th></tr></thead><tbody>
      ${lb.rows.map((x, i) => `<tr><td data-l="#" class="num">${i + 1}</td><td data-l="Player">${esc(x.name)}</td><td data-l="Score" class="num">${x.score}</td><td data-l="Echoes" class="num">${x.echoes}</td><td data-l="Seconds" class="num">${x.seconds}</td>
        <td data-l="Pts/s" class="num ${x.pps > SUSPECT_PPS ? 'flag' : ''}">${x.pps}${x.pps > SUSPECT_PPS ? ' ⚑' : ''}</td>
        <td data-l="Status">${x.hidden ? '<span class="tag red">hidden</span>' : ''} ${x.status === 'banned' ? '<span class="tag red">banned</span>' : ''}${!x.hidden && x.status !== 'banned' ? 'on board' : ''}</td>
        <td><div class="actions"><button class="btn ghost" data-s="${x.hidden ? 'restore' : 'hide'}" data-id="${x.id}">${x.hidden ? 'Restore' : 'Hide'}</button><button class="btn ${x.status === 'banned' ? 'ghost' : 'danger'}" data-p="${x.status === 'banned' ? 'unban' : 'ban'}" data-pid="${x.player_id}">${x.status === 'banned' ? 'Unban' : 'Ban'}</button></div></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">No scores for this day.</div>'}`;
    $('lbDate').onchange = (e) => { lbDate = e.target.value || today(); PAGES.leaderboard(); };
    $('main').onclick = async (e) => {
      const b = e.target.closest('[data-s],[data-p]'); if (!b) return;
      try { if (b.dataset.s) await store.scoreAction(+b.dataset.id, b.dataset.s); else await store.playerAction(+b.dataset.pid, b.dataset.p); toast('Done'); show('leaderboard'); } catch (err) { toast(err.message); }
    };
  },
  async settings() {
    const c = await store.config();
    const F = [['ads_enabled', 'Show ads to free players', 'checkbox'], ['ads_every_n_runs', 'Ad after every N runs', 'number'], ['ads_grace_runs', 'No ads in a new player\'s first N runs', 'number'], ['ads_min_seconds_between', 'Minimum seconds between ads', 'number'],
      ['mode_mirror_enabled', 'Mirror mode available', 'checkbox'], ['mode_tight_enabled', 'Tight loop mode available', 'checkbox'], ['leaderboard_enabled', 'Daily leaderboard on', 'checkbox'],
      ['ad_ecpm_inr', 'Ad eCPM for estimates (₹ per 1,000 ads)', 'number'], ['announcement', 'Announcement on the game menu (empty = none)', 'text']];
    $('main').innerHTML = `<div><h1>Live settings</h1><p class="muted">Players get these the next time they open the game, with no app update needed. Loop Pass prices are set in Google Play Console and App Store Connect.</p></div>
      <form class="panel form" id="setForm">${F.map(([k, l, t]) => `<label${t === 'text' ? ' style="grid-column:1/-1"' : ''}><span>${l}</span>${t === 'checkbox' ? `<input type="checkbox" name="${k}" ${c[k] ? 'checked' : ''}>` : `<input name="${k}" type="${t}" ${t === 'number' ? 'step="any" min="0"' : 'maxlength="200"'} value="${esc(c[k])}">`}</label>`).join('')}
      <div style="grid-column:1/-1"><button class="btn">Save changes</button></div></form>`;
    $('setForm').onsubmit = async (e) => {
      e.preventDefault(); const v = {};
      for (const [k, , t] of F) { const el = e.target.elements[k]; v[k] = t === 'checkbox' ? el.checked : t === 'number' ? +el.value : el.value.trim(); }
      try { await store.saveConfig(v); toast('Saved. Players get it on next launch.'); } catch (err) { toast(err.message); }
    };
  },
  async audit() {
    const list = await store.audit();
    $('main').innerHTML = `<div><h1>Audit log</h1><p class="muted">Every owner action, newest first.</p></div>
      ${list.length ? `<div class="scroll"><table class="stack"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th></tr></thead><tbody>${list.map((a) => `<tr><td data-l="When">${new Date(a.at).toLocaleString('en-IN')}</td><td data-l="Who">${esc(a.actor)}</td><td data-l="Action">${esc(a.action.replace(/_/g, ' '))}</td><td data-l="Target">${esc(a.target)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No actions yet.</div>'}`;
  },
};
paintConn(); show('overview');
