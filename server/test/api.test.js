import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, createApp } from '../src/app.js';

let server, base;
const j = async (p, { method = 'GET', body, token } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
before(() => { server = createApp(openDb(':memory:'), { jwtSecret: 's', adminToken: 'adm', corsOrigins: [], rcWebhookAuth: 'wh' }).listen(0); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

test('players, events, daily leaderboard, anti-cheat and owner controls', async () => {
  const reg = await j('/players', { method: 'POST', body: { device_id: 'abcdef0123456789abcd', name: 'Meera' } });
  const tok = reg.body.token; assert.ok(tok);
  assert.equal((await j('/events', { method: 'POST', body: { events: [{ type: 'run_end' }] } })).status, 401);
  const ev = await j('/events', { method: 'POST', token: tok, body: { events: [{ type: 'run_end', mode: 'daily', score: 120, echoes: 4, seconds: 25 }, { type: 'paywall_view' }, { type: 'trial_start' }, { type: 'bogus' }] } });
  assert.equal(ev.body.stored, 3);
  const date = (await j('/config')).body.today;
  const sc = await j('/daily/score', { method: 'POST', token: tok, body: { date, score: 120, echoes: 4, seconds: 25 } });
  assert.deepEqual(sc.body, { best: 120, rank: 1, total: 1 });
  const lower = await j('/daily/score', { method: 'POST', token: tok, body: { date, score: 50, echoes: 2, seconds: 20 } });
  assert.equal(lower.body.best, 120); // best score is kept
  const cheat = await j('/daily/score', { method: 'POST', token: tok, body: { date, score: 99999, echoes: 2, seconds: 10 } });
  assert.equal(cheat.status, 422);
  assert.equal((await j('/daily/score', { method: 'POST', token: tok, body: { date: '2001-01-01', score: 1, seconds: 5 } })).status, 400);
  assert.equal((await j('/daily/leaderboard')).body.top[0].name, 'Meera');

  assert.equal((await j('/admin/stats')).status, 401);
  const st = await j('/admin/stats', { token: 'adm' });
  assert.equal(st.body.players, 1); assert.equal(st.body.trial_rate_30d, 100); assert.equal(st.body.daily_players_today, 1);
  const lb = await j('/admin/leaderboard', { token: 'adm' });
  await j(`/admin/scores/${lb.body.rows[0].id}`, { method: 'POST', token: 'adm', body: { action: 'hide' } });
  assert.equal((await j('/daily/leaderboard')).body.top.length, 0);
  const cfg = await j('/admin/config', { method: 'PUT', token: 'adm', body: { ads_every_n_runs: 5, announcement: 'Diwali arena live!' } });
  assert.equal(cfg.body.ads_every_n_runs, 5);
  assert.equal((await j('/config')).body.ads.everyNRuns, 5);
  assert.equal((await j('/admin/config', { method: 'PUT', token: 'adm', body: { ads_every_n_runs: 'x' } })).status, 400);
  assert.equal((await j('/admin/audit', { token: 'adm' })).body.length, 2);
  const wh = await fetch(base + '/webhooks/revenuecat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'wh' }, body: JSON.stringify({ event: { type: 'INITIAL_PURCHASE', currency: 'INR', price_in_purchased_currency: 399, product_id: 'loop_pass_monthly' } }) });
  assert.equal(wh.status, 200);
  assert.equal((await j('/admin/stats', { token: 'adm' })).body.sub_revenue_30d_inr, 399);
});
