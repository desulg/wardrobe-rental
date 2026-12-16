import { randomUUID } from 'node:crypto';
import { bookableQuantity, reservationDates, tallinnDate } from '../public/availability.js';

export const stages = ['packing', 'ready', 'out', 'returned'];
const next = { packing: 'ready', ready: 'out', out: 'returned' };
export const empty = { items: [], orders: [], version: 0 };
const fail = message => { throw Object.assign(new Error(message), { status: 422 }); };

function field(value, max, required = true) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length > max || (required && !clean)) fail('Kontrolli kohustuslikke välju.');
  return clean;
}

function integer(value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) fail('Kontrolli kogust ja hinda.');
  return value;
}

function date(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) fail('Sisesta kehtiv kuupäev.');
  return value;
}

function verifyReservation(state, order, today) {
  const { start, end } = reservationDates(order, today);
  for (const line of order.lines) {
    const item = state.items.find(item => item.id === line.id);
    if (line.qty > bookableQuantity(item, state.orders, start, end, today, order.id)) {
      fail(`Laoseis ei kata valitud kuupäevi: ${item.name}.`);
    }
  }
}

function verifyStockReduction(state, item, today) {
  const out = state.orders.filter(order => order.stage === 'out').flatMap(order => order.lines)
    .filter(line => line.id === item.id).reduce((sum, line) => sum + line.qty, 0);
  if (out > item.quantity) fail(`Väljas on rohkem esemeid kui uus laokogus lubab: ${item.name}.`);
  for (const order of state.orders) {
    const line = order.lines.find(line => line.id === item.id);
    const { start, end } = reservationDates(order, today);
    if (!line || order.stage === 'returned' || end < today) continue;
    const from = start < today ? today : start;
    if (line.qty > bookableQuantity(item, state.orders, from, end, today, order.id)) {
      fail(`Laoseis ei kata valitud kuupäevi: ${item.name}.`);
    }
  }
}

export function change(old, input) {
  const state = structuredClone(old);
  const { action, data = {} } = input;
  const today = tallinnDate();
  if (action === 'item') {
    const existing = state.items.find(item => item.id === data.id);
    if (data.id && !existing) fail('Ese on kustutatud.');
    const image = field(data.image ?? existing?.image, 245000, false);
    if (data.image !== undefined && image && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) fail('Pilt peab olema JPEG-vormingus.');
    const item = {
      id: existing?.id || randomUUID(), name: field(data.name, 100), size: field(data.size, 30),
      price: integer(data.price, 0, 10000000), quantity: integer(data.quantity, 0, 10000), image
    };
    if (existing && item.quantity < existing.quantity) verifyStockReduction(state, item, today);
    if (existing) Object.assign(existing, item);
    else state.items.push(item);
  } else if (action === 'order') {
    const existing = state.orders.find(order => order.id === data.id);
    if (data.id && !existing) fail('Tellimust ei leitud.');
    const email = field(data.email, 150, false);
    const phone = field(data.phone, 32, false);
    if (!email && !phone) fail('Lisa vähemalt üks kontakt.');
    if (email && !/^[^\s@?&#/]+@[^\s@?&#/]+\.[^\s@?&#/]+$/.test(email)) fail('Kontrolli e-posti aadressi.');
    if (phone && !/^\+?[\d ()-]{5,32}$/.test(phone)) fail('Kontrolli telefoninumbrit.');
    if (!['invoice', 'cash', 'card'].includes(data.method) || typeof data.paid !== 'boolean') fail('Vali makseviis ja makse seis.');
    if (existing?.stage === 'out' && existing.paid && !data.paid) {
      fail('Väljas olev tellimus peab olema makstud.');
    }
    const editable = !existing || ['packing', 'ready'].includes(existing.stage);
    const pickup = editable ? date(data.pickup) : existing.pickup;
    const due = editable ? date(data.due) : existing.due;
    if (due < pickup) fail('Tagastus peab olema väljastamise päeval või hiljem.');
    if (editable && (!Array.isArray(data.lines) || !data.lines.length || data.lines.length > 100)) fail('Lisa tellimusele vähemalt üks ese.');
    const seen = new Set();
    const lines = editable ? data.lines.map(line => {
      const item = state.items.find(item => item.id === line.id);
      if (!item || seen.has(item.id)) fail('Kontrolli tellimusele lisatud esemeid.');
      seen.add(item.id);
      return { id: item.id, qty: integer(line.qty, 1, 10000), price: existing?.lines.find(old => old.id === item.id)?.price ?? item.price };
    }) : existing.lines;
    const order = {
      ...existing, id: existing?.id || randomUUID(), number: existing?.number || 1001 + state.orders.length,
      stage: existing?.stage || (data.prepareNow === true ? 'ready' : 'packing'), name: field(data.name, 120), email, phone, pickup, due, lines,
      method: data.method, paid: data.paid, notes: field(data.notes, 1500, false)
    };
    if (editable) verifyReservation(state, order, today);
    if (existing) {
      if (existing.stage === 'ready' && JSON.stringify(lines) !== JSON.stringify(existing.lines)) order.stage = 'packing';
      Object.assign(existing, order);
    } else state.orders.push(order);
  } else if (action === 'stage') {
    const order = state.orders.find(order => order.id === data.id);
    if (!order || next[order.stage] !== data.stage) fail('Tellimuse olek muutus. Kontrolli tellimust uuesti.');
    const now = new Date();
    if (data.stage === 'out') {
      if (!order.paid && data.confirmPayment !== true) fail('Kinnita makse enne väljastamist.');
      order.paid = true;
      order.issuedAt = now.toISOString();
      order.issuedDate = today;
      for (const line of order.lines) {
        const item = state.items.find(item => item.id === line.id);
        const out = state.orders.filter(other => other.stage === 'out')
          .flatMap(other => other.lines).filter(other => other.id === line.id)
          .reduce((sum, other) => sum + other.qty, 0);
        if (out + line.qty > item.quantity) fail(`Praegu pole laos piisavalt: ${item.name}.`);
      }
    }
    if (data.stage === 'returned') order.returnedAt = now.toISOString();
    order.stage = data.stage;
    if (data.stage === 'out') verifyReservation(state, order, today);
  } else fail('Tundmatu tegevus.');
  state.version++;
  return state;
}
