import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { change, empty } from '../lib/model.mjs';

function example() {
  const state = change(empty, { action: 'item', data: { name: 'Kleit', size: 'M', price: 2500, quantity: 1 } });
  const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' });
  const data = {
    name: 'Testklient', email: 'klient@example.test', pickup: date, due: date,
    method: 'cash', paid: false, lines: [{ id: state.items[0].id, qty: 1 }]
  };
  return { state, data };
}

test('overlapping bookings cannot exceed stock; a return releases stock and retains the issue date', () => {
  const { state, data } = example();
  let current = change(state, { action: 'order', data });
  const id = current.orders[0].id;
  assert.throws(() => change(current, { action: 'order', data }), /Laoseis/);
  const advance = stage => change(current, { action: 'stage', data: { id, stage } });
  assert.throws(() => advance('returned'), /olek/);
  current = advance('ready');
  assert.throws(() => advance('out'), /Kinnita makse/);
  assert.throws(() => change(current, { action: 'stage', data: { id, stage: 'out', confirmPayment: 'true' } }), /Kinnita makse/);
  assert.equal(current.orders[0].paid, false);
  current = change(current, { action: 'stage', data: { id, stage: 'out', confirmPayment: true } });
  assert.equal(current.orders[0].paid, true);
  assert.ok(current.orders[0].issuedAt);
  assert.throws(() => change(current, { action: 'order', data: { ...data, id, paid: false } }), /peab olema makstud/);
  assert.throws(() => change(current, { action: 'item', data: { ...state.items[0], quantity: 0 } }), /laokogus/);
  current = advance('returned');
  assert.ok(current.orders[0].returnedAt);
  assert.equal(change(current, { action: 'order', data }).orders.length, 2);
});

test('data access needs a signed session, and stale changes are rejected', async () => {
  process.env.RENTAL_DEMO = '1';
  const { default: handler } = await import('../api/handler.mjs');
  async function request(url, data, cookie) {
    const req = Readable.from(data ? [JSON.stringify(data)] : []);
    req.url = url;
    req.method = data ? 'POST' : 'GET';
    req.headers = { 'content-type': 'application/json', cookie };
    const headers = {};
    let result;
    const res = {
      setHeader: (name, value) => { headers[name] = value; },
      end: data => { result = JSON.parse(data); }
    };
    await handler(req, res);
    return { status: res.statusCode, headers, result };
  }

  assert.equal((await request('/api/state')).status, 401);
  assert.equal((await request('/api/brand')).status, 401);
  assert.equal((await request('/api/login', { email: 'haldus@example.invalid', password: 'wrong' })).status, 401);
  const login = await request('/api/login', { email: 'haldus@example.invalid', password: 'Kostuumirent2026!' });
  const cookie = login.headers['Set-Cookie'].split(';')[0];
  const response = await request('/api/state', null, cookie);
  assert.equal(response.status, 200);
  assert.ok(response.result.orders.length);
  assert.equal((await request('/api/state', null, cookie + 'a')).status, 401);
  assert.equal((await request('/api/state', { version: -1 }, cookie)).status, 409);
});
