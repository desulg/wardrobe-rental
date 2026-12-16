import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookableQuantity, tallinnDate } from '../public/availability.js';
import { change, empty } from '../lib/model.mjs';

const item = { id: 'dress', name: 'Kleit', size: 'M', price: 2500, quantity: 3 };
const day = '2027-01-03';
const order = (id, pickup, due, qty, overrides = {}) => ({
  id, pickup, due, stage: 'ready', lines: [{ id: item.id, qty }], ...overrides
});

test('availability uses peak daily demand and includes pickup and return days', () => {
  const first = order('first', '2027-01-01', day, 2);
  const later = order('later', '2027-01-04', '2027-01-05', 2);
  const free = (orders, start, end, exclude) => bookableQuantity(item, orders, start, end, day, exclude);
  assert.equal(free([first, later], day, '2027-01-05'), 1);
  assert.equal(free([first, { ...later, pickup: day, lines: [{ id: item.id, qty: 1 }] }], day, day), 0);
  assert.equal(free([first, later], day, day, 'first'), 3);
});

test('an overdue rental still occupies stock today and a returned item is free', () => {
  const out = order('out', '2027-01-01', '2027-01-02', 3, { stage: 'out', issuedDate: '2027-01-01' });
  assert.equal(bookableQuantity(item, [out], day, day, day), 0);
  assert.equal(bookableQuantity(item, [{ ...out, stage: 'returned' }], day, day, day), 3);
  assert.equal(bookableQuantity(item, [out], '2027-01-04', '2027-01-05', day), 3);
});

test('a booking rejects quantities that the date search reports as unavailable', () => {
  const today = tallinnDate();
  const reserved = order('reserved', today, today, 2);
  const state = { ...empty, items: [item], orders: [reserved] };
  const data = {
    name: 'Näide', email: 'mari@example.invalid', pickup: today, due: today, method: 'cash', paid: false
  };
  const free = bookableQuantity(item, state.orders, today, today, today);
  assert.equal(free, 1);
  assert.throws(() => change(state, { action: 'order', data: { ...data, lines: [{ id: item.id, qty: free + 1 }] } }), /Laoseis/);
  const booked = change(state, { action: 'order', data: { ...data, lines: [{ id: item.id, qty: free }] } });
  assert.equal(booked.orders.at(-1).lines[0].qty, free);
});
