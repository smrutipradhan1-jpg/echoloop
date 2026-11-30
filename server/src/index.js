import fs from 'node:fs';
import { openDb, createApp } from './app.js';

if (fs.existsSync(new URL('../.env', import.meta.url))) {
  for (const line of fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const e = process.env;
const cfg = {
  jwtSecret: e.JWT_SECRET || 'dev-secret', adminToken: e.ADMIN_TOKEN || 'dev-admin', rcWebhookAuth: e.REVENUECAT_WEBHOOK_AUTH || '',
  corsOrigins: (e.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
};
if (e.NODE_ENV === 'production') for (const k of ['jwtSecret', 'adminToken']) if (/^(dev-|change-me)/.test(cfg[k])) throw new Error(`Set a strong ${k} in production`);
const port = +(e.PORT || 8080);
createApp(openDb(e.DB_PATH || './data/echoloop.db'), cfg).listen(port, () => console.log(`Echoloop API on :${port}`));
