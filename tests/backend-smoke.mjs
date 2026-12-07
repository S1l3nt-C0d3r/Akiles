import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { once } from 'node:events';

const root = process.cwd();
const backend = path.join(root, 'backend');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'akiles-ci-'));
const secret = 'ci-only-jwt-secret-not-for-production-0123456789';
let child;
let base;
let token;
let workoutId;
let secondToken;

async function freePort() {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function api(route, options = {}) {
  const response = await fetch(`${base}${route}`, options);
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body, headers: response.headers };
}
const json = (body, bearer) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
  body: JSON.stringify(body),
});

 test('Akiles production API smoke suite', async (t) => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}/api`;
  child = spawn(process.execPath, ['dist/index.js'], {
    cwd: backend,
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DATA_DIR: temp, JWT_SECRET: secret, CORS_ORIGIN: 'http://localhost:5173' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  let healthy = false;
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error(`Akiles server exited early: ${stderr}`);
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) { healthy = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal(healthy, true, `Akiles did not become healthy: ${stderr}`);
  t.after(async () => {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const health = await api('/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await api('/auth/me')).status, 401);
  assert.equal((await api('/workouts')).status, 401);
  assert.equal((await api('/auth/register', json({ name: 'A', email: 'bad', password: '123' }))).status, 400);

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const email = `athlete-${suffix}@example.test`;
  const password = 'ci-test-password-123';
  const created = await api('/auth/register', json({ name: 'CI Athlete', email, password }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  token = created.body.token;
  assert.ok(token);
  assert.equal((await api('/auth/register', json({ name: 'CI Athlete', email, password }))).status, 409);
  assert.equal((await api('/auth/login', json({ email, password: 'wrong-password' }))).status, 401);
  const login = await api('/auth/login', json({ email, password }));
  assert.equal(login.status, 200);
  assert.ok(login.body.token);
  assert.equal((await api('/auth/me', { headers: { Authorization: `Bearer ${token}` } })).status, 200);

  const updated = await api('/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'CI Athlete Updated', discipline: 'Boxing', weightClass: '60 kg', location: 'Test', bio: 'Smoke test' }),
  });
  assert.equal(updated.status, 200);

  const passportSave = await api('/passport', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ headline: 'Amateur Boxer', careerGoal: 'Compete nationally', pathways: ['athlete'], biography: 'Athlete bio' }) });
  assert.equal(passportSave.status, 200);
  const passportRecord = await api('/passport/records', json({ type: 'competition', title: 'State Championship', issuer: 'Test Federation' }, token));
  assert.equal(passportRecord.status, 201);
  const share = await api('/passport/shares', json({ recipientName: 'Areté', recipientType: 'arete', scopes: ['profile', 'records'], validDays: 7 }, token));
  assert.equal(share.status, 201);
  const shared = await api(`/passport/shared/${share.body.shareToken}`);
  assert.equal(shared.status, 200);
  assert.equal(shared.body.records.length, 1);
  const revoked = await api(`/passport/shares/${share.body.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(revoked.status, 200);
  assert.equal((await api(`/passport/shared/${share.body.shareToken}`)).status, 404);
  assert.equal((await api('/passport', { headers: { Authorization: `Bearer ${secondToken || ''}` } })).status, 401, 'Passport endpoints require authentication');

  const workout = await api('/workouts', json({ title: 'CI Boxing Session', category: 'Boxing', date: '2026-12-01', duration: 45, rpe: 6, notes: 'smoke' }, token));
  assert.equal(workout.status, 201, JSON.stringify(workout.body));
  workoutId = workout.body.id;
  const listing = await api('/workouts', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(listing.status, 200);
  assert.ok(listing.body.workouts.some((item) => item.id === workoutId));

  const second = await api('/auth/register', json({ name: 'Second Athlete', email: `second-${suffix}@example.test`, password }));
  assert.equal(second.status, 201);
  secondToken = second.body.token;
  const privatePassport = await api('/passport', { headers: { Authorization: `Bearer ${secondToken}` } });
  assert.equal(privatePassport.status, 200);
  assert.deepEqual(privatePassport.body.records, [], 'Passport records must be isolated by athlete account');
  const crossAccountDelete = await api(`/workouts/${workoutId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${secondToken}` } });
  assert.equal(crossAccountDelete.status, 404, 'users must not access another account workout');
  assert.equal((await api(`/workouts/${workoutId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).status, 200);
  assert.equal((await api(`/workouts/${workoutId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).status, 404);

  for (const route of ['/coaches', '/onboarding/invitations', '/relationship', '/assigned-workouts', '/coach-notes', '/feedback']) {
    const response = await api(route, { headers: { Authorization: `Bearer ${token}` } });
    assert.ok([200, 502].includes(response.status), `${route}: ${response.status} ${JSON.stringify(response.body)}`);
  }
 });
