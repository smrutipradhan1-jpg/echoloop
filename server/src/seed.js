// Clearly fake sample data so the owner console has something to show.
import { openDb } from './app.js';
const db = openDb(process.env.DB_PATH || './data/echoloop.db');
const t = Date.now(), D = 864e5, today = new Date().toISOString().slice(0, 10);
let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const names = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Isha', 'Vihaan', 'Anaya', 'Arjun', 'Sara', 'Neel', 'Tara', 'Dev', 'Kiara', 'Yash'];
const insP = db.prepare('INSERT OR IGNORE INTO players (device_id, name, platform, created_at, last_seen) VALUES (?, ?, ?, ?, ?)');
for (let i = 0; i < 60; i++) insP.run('sample-device-' + String(i).padStart(6, '0'), names[i % names.length] + (i >= 15 ? i : ''), i % 4 ? 'android' : 'ios', t - Math.floor(r() * 14) * D, t - Math.floor(r() * 3) * D / 2);
const ids = db.prepare('SELECT id FROM players').all().map((x) => x.id);
const ev = db.prepare('INSERT INTO events (player_id, type, mode, score, echoes, seconds, at) VALUES (?, ?, ?, ?, ?, ?, ?)');
const modes = ['endless', 'endless', 'daily', 'mirror', 'tight'];
for (let d = 13; d >= 0; d--) for (let k = 0; k < 40 + (13 - d) * 6; k++) {
  const p = ids[Math.floor(r() * ids.length)], secs = 8 + r() * 70, at = t - d * D - Math.floor(r() * D * 0.9);
  ev.run(p, 'run_end', modes[k % 5], Math.round(secs * (2 + r() * 4)), Math.floor(secs / 5), +secs.toFixed(1), at);
  if (k % 4 === 0) ev.run(p, 'ad_shown', null, null, null, null, at);
  if (k % 6 === 0) ev.run(p, 'paywall_view', null, null, null, null, at);
  if (k % 30 === 0) ev.run(p, 'trial_start', null, null, null, null, at);
}
const ds = db.prepare('INSERT OR IGNORE INTO daily_scores (date, player_id, name, score, echoes, seconds, at) VALUES (?, ?, ?, ?, ?, ?, ?)');
ids.slice(0, 25).forEach((p, i) => { const secs = 15 + r() * 60; ds.run(today, p, names[i % names.length] + (i >= 15 ? i : ''), Math.round(secs * (2 + r() * 5)), Math.floor(secs / 5), +secs.toFixed(1), t - i * 600e3); });
ds.run(today, ids[30], 'h4x0r', 9999, 3, 12, t); // an obvious cheater for the console to catch
db.prepare("UPDATE daily_scores SET score = 9999 WHERE name = 'h4x0r'").run();
const sub = db.prepare('INSERT INTO subscriptions (app_user_id, product, event, price_inr, store, at) VALUES (?, ?, ?, ?, ?, ?)');
for (let i = 0; i < 18; i++) sub.run('$RCAnonymousID:' + i, i % 3 ? 'loop_pass_monthly' : 'loop_pass_yearly', 'INITIAL_PURCHASE', i % 3 ? 399 : 2499, i % 4 ? 'PLAY_STORE' : 'APP_STORE', t - i * 1.3 * D);
console.log('Seeded', ids.length, 'players');
