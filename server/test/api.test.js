// End-to-end API tests against a throwaway database.  Run from the root: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bolproof-test-'));
process.env.DB_PATH = path.join(dir, 'test.db');
const { app } = await import('../src/app.js');

let server;
let base;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function call(method, url, body, token) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

let worker;
let employer;
let id;

test('register worker and employer, reject duplicates and bad input', async () => {
  const w = await call('POST', '/auth/register', { name: 'Ramesh', phone: '+91 98765 43210', pin: '1234', role: 'worker' });
  assert.equal(w.status, 201);
  assert.equal(w.data.user.phone, '9876543210');
  worker = w.data.token;
  const e = await call('POST', '/auth/register', { name: 'Sharma', phone: '9123456789', pin: '5678', role: 'employer' });
  employer = e.data.token;
  assert.equal((await call('POST', '/auth/register', { name: 'X', phone: '9876543210', pin: '1234', role: 'worker' })).status, 409);
  assert.equal((await call('POST', '/auth/register', { name: 'X', phone: '123', pin: '1234', role: 'worker' })).status, 400);
  assert.equal((await call('POST', '/auth/register', { name: 'X', phone: '9000000000', pin: '12', role: 'worker' })).status, 400);
});

test('consent is required to save a record', async () => {
  const r = await call('POST', '/commitments', { employerName: 'Sharma Ji', daysWorked: 12, dailyWage: 800 }, worker);
  assert.equal(r.status, 400);
});

test('worker records the example from the brief', async () => {
  const r = await call('POST', '/commitments', {
    employerName: 'Sharma Ji', employerPhone: '9123456789', daysWorked: 12, dailyWage: 800, amountPaid: 4000,
    consent: true, clientDraftId: 'draft-1',
  }, worker);
  assert.equal(r.status, 201);
  id = r.data.commitment.id;
  assert.equal(r.data.commitment.status, 'pending_ack');
  assert.equal(r.data.commitment.summary.outstanding, 5600);
  // Same offline draft synced twice is saved only once
  const again = await call('POST', '/commitments', { employerName: 'Sharma Ji', daysWorked: 12, dailyWage: 800, consent: true, clientDraftId: 'draft-1' }, worker);
  assert.equal(again.data.duplicate, true);
});

test('employer disputes, worker accepts, payment settles it', async () => {
  const list = await call('GET', '/commitments', null, employer);
  assert.equal(list.data.commitments.length, 1);
  const d = await call('POST', `/commitments/${id}/dispute`, { daysWorked: 10, dailyWage: 800, amountPaid: 4000 }, employer);
  assert.equal(d.data.commitment.status, 'disputed');
  assert.deepEqual(d.data.commitment.discrepancies.map((x) => x.field), ['days_worked']);
  assert.equal((await call('POST', `/commitments/${id}/dispute`, { daysWorked: 1 }, worker)).status, 403);
  const a = await call('POST', `/commitments/${id}/accept-employer-version`, null, worker);
  assert.equal(a.data.commitment.status, 'acknowledged');
  assert.equal(a.data.commitment.summary.outstanding, 4000);
  const p = await call('POST', `/commitments/${id}/payments`, { amount: 4000 }, employer);
  assert.equal(p.data.commitment.status, 'settled');
});

test('ask, reminders and impact', async () => {
  const q = await call('POST', '/ask', { question: 'Mera kitna paisa baaki hai?' }, worker);
  assert.equal(q.data.intent, 'outstanding');
  assert.equal(q.data.amount, 0);
  assert.equal((await call('GET', '/reminders', null, worker)).status, 200);
  const imp = await call('GET', '/impact', null, worker);
  assert.equal(imp.data.metrics.commitments, 1);
  assert.equal(imp.data.metrics.ackRate, 100);
});

test('other users cannot see a record; bad JSON is a 400', async () => {
  const other = await call('POST', '/auth/register', { name: 'Other', phone: '9000000099', pin: '1111', role: 'worker' });
  assert.equal((await call('GET', `/commitments/${id}`, null, other.data.token)).status, 404);
  const res = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(res.status, 400);
});

test('five wrong PINs lock the number', async () => {
  for (let i = 0; i < 5; i++) await call('POST', '/auth/login', { phone: '9876543210', pin: '0000' });
  const r = await call('POST', '/auth/login', { phone: '9876543210', pin: '1234' });
  assert.equal(r.status, 429);
});
