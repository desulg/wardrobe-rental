import assert from 'node:assert/strict';
import { test } from 'node:test';
import { change, empty } from '../lib/model.mjs';
import { orderNotification, sendOrderNotification } from '../lib/notifications.mjs';

const seeded = change(empty, { action: 'item', data: { name: 'Kleit', size: 'M', price: 2500, quantity: 2 } });
const booking = {
  name: 'Mari', email: 'mari@example.invalid', phone: '', pickup: '2027-01-02', due: '2027-01-04',
  method: 'card', paid: false, lines: [{ id: seeded.items[0].id, qty: 1 }]
};

test('a standard booking and packing confirmation produce two different draft messages', async () => {
  const create = { action: 'order', data: booking };
  const pending = change(seeded, create);
  assert.equal(pending.orders[0].stage, 'packing');
  assert.equal(pending.orders[0].method, 'card');
  const confirmation = orderNotification(seeded, pending, create);
  assert.equal(confirmation.kind, 'confirmation');
  assert.equal((await sendOrderNotification(confirmation, { env: {} })).delivery, 'draft');

  const pack = { action: 'stage', data: { id: pending.orders[0].id, stage: 'ready' } };
  const ready = change(pending, pack);
  assert.equal(orderNotification(pending, ready, pack).kind, 'ready');
});

test('the quick action saves a packed order and issues one combined confirmation', async () => {
  const input = { action: 'order', data: { ...booking, prepareNow: true, email: 'fixture@example.com' } };
  const current = change(seeded, input);
  assert.equal(current.orders[0].stage, 'ready');
  assert.equal(current.orders[0].paid, false);
  assert.throws(() => change(current, { action: 'stage', data: { id: current.orders[0].id, stage: 'out' } }), /Kinnita makse/);

  const notification = orderNotification(seeded, current, input);
  assert.equal(notification.kind, 'confirmedReady');
  const result = await sendOrderNotification(notification, {
    env: { RESEND_API_KEY: 'fixture', RENTAL_MAIL_FROM: 'orders@example.com' },
    send: async (url, options) => {
      assert.equal(url, 'https://api.resend.com/emails');
      assert.match(options.headers['Idempotency-Key'], /confirmedReady$/);
      assert.match(JSON.parse(options.body).text, /kinnitatud ja valmis väljastamiseks/);
      return { ok: true };
    }
  });
  assert.equal(result.delivery, 'sent');
  assert.equal(result.channel, 'email');
});

test('a phone-only booking can send SMS, and a provider failure gives a draft', async () => {
  const input = { action: 'order', data: { ...booking, email: '', phone: '555 12345' } };
  const current = change(seeded, input);
  const notification = orderNotification(seeded, current, input);
  const result = await sendOrderNotification(notification, {
    env: {
      TWILIO_ACCOUNT_SID: 'AC' + '1'.repeat(32), TWILIO_API_KEY_SID: 'key',
      TWILIO_API_KEY_SECRET: 'secret', TWILIO_MESSAGING_SERVICE_SID: 'service'
    },
    send: async (url, options) => {
      assert.match(url, /^https:\/\/api\.twilio\.com\//);
      assert.equal(options.body.get('To'), '+37255512345');
      assert.match(options.body.get('Body'), /broneering/);
      return { ok: false };
    }
  });
  assert.equal(result.delivery, 'draft');
});
