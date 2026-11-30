// Connects the game to the Echoloop server: remote settings, play stats and the daily leaderboard.
// With no VITE_API_URL the game works fully offline and these calls do nothing.
import { config } from './config.js';

const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
let token = null, queue = [], remoteCfg = null;
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

function deviceId() {
  let id = get('echoloop-device');
  if (!id) { id = (crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')); set('echoloop-device', id); }
  return id;
}
async function call(path, opt = {}) {
  const r = await fetch(BASE + path, { ...opt, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || 'Network error');
  return b;
}

export const remote = {
  online: !!BASE,
  name: () => get('echoloop-name') || '',
  async init(platform) {
    if (!BASE) return null;
    try {
      remoteCfg = await call('/config');
      Object.assign(config.ads, remoteCfg.ads); // owner console controls ad frequency
      token = (await call('/players', { method: 'POST', body: JSON.stringify({ device_id: deviceId(), name: this.name(), platform }) })).token;
      this.track({ type: 'session_start' });
      setInterval(() => this.flush(), 15000);
    } catch (e) { console.warn('[Echoloop] server unavailable', e.message); }
    return remoteCfg;
  },
  config: () => remoteCfg,
  track(e) { if (BASE) queue.push({ ...e, at: Date.now() }); },
  async flush() {
    if (!token || !queue.length) return;
    const batch = queue.splice(0, 100);
    try { await call('/events', { method: 'POST', body: JSON.stringify({ events: batch }) }); } catch { queue.unshift(...batch); }
  },
  async setName(name) {
    set('echoloop-name', name);
    if (BASE) token = (await call('/players', { method: 'POST', body: JSON.stringify({ device_id: deviceId(), name }) })).token;
  },
  async submitDaily(date, score, echoes, seconds) {
    if (!token || remoteCfg?.leaderboard === false) return null;
    try { return await call('/daily/score', { method: 'POST', body: JSON.stringify({ date, score, echoes, seconds }) }); } catch { return null; }
  },
  async leaderboard(date) {
    if (!BASE || remoteCfg?.leaderboard === false) return null;
    try { return (await call('/daily/leaderboard?date=' + date)).top; } catch { return null; }
  },
};
