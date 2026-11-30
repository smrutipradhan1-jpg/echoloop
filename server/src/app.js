import express from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Remote config the owner console edits and the game reads at launch.
export const DEFAULT_CONFIG = {
  ads_enabled: true,
  ads_every_n_runs: 3,
  ads_grace_runs: 2,
  ads_min_seconds_between: 90,
  mode_mirror_enabled: true,
  mode_tight_enabled: true,
  leaderboard_enabled: true,
  announcement: '',
  ad_ecpm_inr: 35, // used only to estimate ad revenue in the console
};
const MAX_POINTS_PER_SECOND = 12; // anti-cheat ceiling for daily scores

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS players (id INTEGER PRIMARY KEY, device_id TEXT UNIQUE NOT NULL, name TEXT, status TEXT DEFAULT 'active', platform TEXT, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, player_id INTEGER, type TEXT NOT NULL, mode TEXT, score INTEGER, echoes INTEGER, seconds REAL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS events_at ON events(at, type);
  CREATE TABLE IF NOT EXISTS daily_scores (id INTEGER PRIMARY KEY, date TEXT NOT NULL, player_id INTEGER NOT NULL, name TEXT, score INTEGER NOT NULL, echoes INTEGER, seconds REAL, hidden INTEGER DEFAULT 0, at INTEGER NOT NULL, UNIQUE(date, player_id));
  CREATE TABLE IF NOT EXISTS subscriptions (id INTEGER PRIMARY KEY, app_user_id TEXT, product TEXT, event TEXT, price_inr REAL DEFAULT 0, store TEXT, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, actor TEXT, action TEXT, target TEXT, at INTEGER NOT NULL);`);
  return db;
}

const getConfig = (db) => {
  const out = { ...DEFAULT_CONFIG };
  for (const r of db.prepare('SELECT key, value FROM config').all()) out[r.key] = JSON.parse(r.value);
  return out;
};
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const today = () => new Date().toISOString().slice(0, 10);
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

export function createApp(db, cfg) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    const o = req.get('origin');
    if (o && cfg.corsOrigins.includes(o)) res.set({ 'access-control-allow-origin': o, vary: 'origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  const now = () => Date.now();
  const audit = (action, target) => db.prepare('INSERT INTO audit (actor, action, target, at) VALUES (?, ?, ?, ?)').run('owner', action, String(target), now());
  const player = (req, _res, next) => {
    try {
      const p = jwt.verify((req.get('authorization') || '').replace(/^Bearer /, ''), cfg.jwtSecret);
      const row = db.prepare('SELECT * FROM players WHERE id = ?').get(p.sub);
      if (!row) throw new Error('gone');
      req.player = row;
      db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(now(), row.id);
      next();
    } catch { next(bad('Register first', 401)); }
  };

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/config', (_req, res) => {
    const c = getConfig(db);
    res.json({ ads: { enabled: c.ads_enabled, everyNRuns: c.ads_every_n_runs, graceRuns: c.ads_grace_runs, minSecondsBetween: c.ads_min_seconds_between },
      modes: { mirror: c.mode_mirror_enabled, tight: c.mode_tight_enabled }, leaderboard: c.leaderboard_enabled, announcement: c.announcement, today: today() });
  });

  // Anonymous registration: the game sends a random device id it keeps on the phone.
  app.post('/players', (req, res) => {
    const device = String(req.body.device_id || '');
    if (!/^[a-zA-Z0-9-]{16,64}$/.test(device)) throw bad('Invalid device id');
    const name = String(req.body.name || '').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 16) || null;
    let p = db.prepare('SELECT * FROM players WHERE device_id = ?').get(device);
    if (!p) p = db.prepare('SELECT * FROM players WHERE id = ?').get(db.prepare('INSERT INTO players (device_id, name, platform, created_at, last_seen) VALUES (?, ?, ?, ?, ?)').run(device, name, String(req.body.platform || '').slice(0, 10), now(), now()).lastInsertRowid);
    else if (name) db.prepare('UPDATE players SET name = ? WHERE id = ?').run(name, p.id);
    res.json({ token: jwt.sign({ sub: p.id }, cfg.jwtSecret, { expiresIn: '365d' }), player_id: p.id });
  });

  const TYPES = ['run_end', 'paywall_view', 'trial_start', 'purchase', 'ad_shown', 'session_start'];
  app.post('/events', player, (req, res) => {
    const list = Array.isArray(req.body.events) ? req.body.events.slice(0, 100) : [];
    const ins = db.prepare('INSERT INTO events (player_id, type, mode, score, echoes, seconds, at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    let n = 0;
    for (const e of list) {
      if (!TYPES.includes(e.type)) continue;
      ins.run(req.player.id, e.type, e.mode ? String(e.mode).slice(0, 12) : null, Number.isFinite(+e.score) ? Math.round(+e.score) : null, Number.isFinite(+e.echoes) ? Math.round(+e.echoes) : null, Number.isFinite(+e.seconds) ? +e.seconds : null, Math.min(now(), +e.at || now()));
      n++;
    }
    res.json({ stored: n });
  });

  app.post('/daily/score', player, (req, res) => {
    if (!getConfig(db).leaderboard_enabled) throw bad('Leaderboard is off', 403);
    if (req.player.status !== 'active') throw bad('Not allowed', 403);
    const { date, score, echoes, seconds } = req.body;
    const t = today(), y = new Date(Date.now() - 864e5).toISOString().slice(0, 10), tm = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    if (![t, y, tm].includes(date)) throw bad('Only today’s arena counts'); // allow for time zones
    if (!(Number.isInteger(score) && score >= 0 && seconds > 0 && seconds < 3600)) throw bad('Invalid run');
    if (score > seconds * MAX_POINTS_PER_SECOND + 20) throw bad('Score rejected', 422);
    db.prepare(`INSERT INTO daily_scores (date, player_id, name, score, echoes, seconds, at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(date, player_id) DO UPDATE SET score = excluded.score, echoes = excluded.echoes, seconds = excluded.seconds, at = excluded.at, name = excluded.name
      WHERE excluded.score > daily_scores.score`).run(date, req.player.id, req.player.name, score, +echoes || 0, +seconds, now());
    const best = db.prepare('SELECT score FROM daily_scores WHERE date = ? AND player_id = ?').get(date, req.player.id).score;
    const rank = db.prepare('SELECT COUNT(*) n FROM daily_scores WHERE date = ? AND hidden = 0 AND score > ?').get(date, best).n + 1;
    const total = db.prepare('SELECT COUNT(*) n FROM daily_scores WHERE date = ? AND hidden = 0').get(date).n;
    res.json({ best, rank, total });
  });
  app.get('/daily/leaderboard', (req, res) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) ? req.query.date : today();
    res.json({ date, top: db.prepare(`SELECT COALESCE(d.name, 'Player ' || d.player_id) name, d.score, d.echoes FROM daily_scores d JOIN players p ON p.id = d.player_id
      WHERE d.date = ? AND d.hidden = 0 AND p.status = 'active' ORDER BY d.score DESC, d.at LIMIT 20`).all(date) });
  });

  app.post('/webhooks/revenuecat', (req, res) => {
    if (!cfg.rcWebhookAuth || !safeEq(req.get('authorization') || '', cfg.rcWebhookAuth)) return res.status(401).end();
    const e = req.body?.event || {};
    db.prepare('INSERT INTO subscriptions (app_user_id, product, event, price_inr, store, at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(String(e.app_user_id || ''), e.product_id || '', e.type || '', e.currency === 'INR' ? +e.price_in_purchased_currency || 0 : 0, e.store || '', now());
    res.json({ ok: true });
  });

  /* ---------- owner console ---------- */
  const admin = express.Router();
  admin.use((req, res, next) => { const t = (req.get('authorization') || '').replace(/^Bearer /, ''); if (!t || !safeEq(t, cfg.adminToken)) return res.status(401).json({ error: 'Admin token required' }); next(); });
  admin.get('/stats', (_req, res) => {
    const t = now(), D = 864e5, day = t - D, c = (sql, ...a) => db.prepare(sql).get(...a).n;
    const conf = getConfig(db);
    const runs24 = c("SELECT COUNT(*) n FROM events WHERE type='run_end' AND at > ?", day);
    const pw = c("SELECT COUNT(*) n FROM events WHERE type='paywall_view' AND at > ?", t - 30 * D), tr = c("SELECT COUNT(*) n FROM events WHERE type='trial_start' AND at > ?", t - 30 * D);
    const ads30 = c("SELECT COUNT(*) n FROM events WHERE type='ad_shown' AND at > ?", t - 30 * D);
    res.json({
      players: c('SELECT COUNT(*) n FROM players'), dau: c('SELECT COUNT(*) n FROM players WHERE last_seen > ?', day), new_24h: c('SELECT COUNT(*) n FROM players WHERE created_at > ?', day),
      runs_24h: runs24, avg_run_seconds: +(db.prepare("SELECT AVG(seconds) n FROM events WHERE type='run_end' AND at > ?").get(day).n || 0).toFixed(1),
      paywall_views_30d: pw, trials_30d: tr, trial_rate_30d: pw ? +(tr / pw * 100).toFixed(1) : 0,
      ads_30d: ads30, ad_revenue_30d_inr: Math.round(ads30 / 1000 * conf.ad_ecpm_inr),
      sub_revenue_30d_inr: db.prepare("SELECT COALESCE(SUM(price_inr),0) n FROM subscriptions WHERE at > ? AND event IN ('INITIAL_PURCHASE','RENEWAL')").get(t - 30 * D).n,
      daily_players_today: c('SELECT COUNT(*) n FROM daily_scores WHERE date = ?', today()),
      runs_by_mode: db.prepare("SELECT mode, COUNT(*) n FROM events WHERE type='run_end' AND at > ? GROUP BY mode ORDER BY n DESC").all(t - 7 * D),
      dau_14d: db.prepare(`SELECT strftime('%Y-%m-%d', at/1000, 'unixepoch') d, COUNT(DISTINCT player_id) n FROM events WHERE at > ? GROUP BY d ORDER BY d`).all(t - 14 * D),
    });
  });
  admin.get('/leaderboard', (req, res) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) ? req.query.date : today();
    res.json({ date, rows: db.prepare(`SELECT d.id, d.player_id, COALESCE(d.name, 'Player ' || d.player_id) name, d.score, d.echoes, d.seconds, d.hidden, p.status,
      ROUND(d.score / d.seconds, 1) pps FROM daily_scores d JOIN players p ON p.id = d.player_id WHERE d.date = ? ORDER BY d.score DESC LIMIT 100`).all(date) });
  });
  admin.post('/scores/:id', (req, res) => {
    const a = req.body.action; if (!['hide', 'restore'].includes(a)) throw bad('action: hide | restore');
    db.prepare('UPDATE daily_scores SET hidden = ? WHERE id = ?').run(a === 'hide' ? 1 : 0, +req.params.id); audit('score_' + a, req.params.id); res.json({ ok: true });
  });
  admin.post('/players/:id', (req, res) => {
    const a = req.body.action; if (!['ban', 'unban'].includes(a)) throw bad('action: ban | unban');
    db.prepare('UPDATE players SET status = ? WHERE id = ?').run(a === 'ban' ? 'banned' : 'active', +req.params.id); audit('player_' + a, req.params.id); res.json({ ok: true });
  });
  admin.get('/config', (_req, res) => res.json(getConfig(db)));
  admin.put('/config', (req, res) => {
    for (const [k, v] of Object.entries(req.body || {})) {
      if (!(k in DEFAULT_CONFIG)) throw bad('Unknown setting ' + k);
      if (typeof v !== typeof DEFAULT_CONFIG[k]) throw bad(`${k} must be a ${typeof DEFAULT_CONFIG[k]}`);
      if (typeof v === 'string' && v.length > 200) throw bad(`${k} is too long`);
      db.prepare('INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)').run(k, JSON.stringify(v));
    }
    audit('config_update', Object.keys(req.body || {}).join(','));
    res.json(getConfig(db));
  });
  admin.get('/audit', (_req, res) => res.json(db.prepare('SELECT * FROM audit ORDER BY at DESC LIMIT 200').all()));
  app.use('/admin', admin);

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, _req, res, _next) => { if (!err.status) console.error(err); res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong' }); });
  return app;
}
