import { orderMessage } from '../public/order-messages.js';

export function orderNotification(previous, current, input) {
  const { action, data } = input;
  if (action === 'order' && !data.id) {
    const order = current.orders.at(-1);
    return { order, kind: order.stage === 'ready' ? 'confirmedReady' : 'confirmation' };
  }
  if (action === 'stage' && data.stage === 'ready') {
    const order = current.orders.find(entry => entry.id === data.id);
    // An edited order can return to packing, then be marked ready again.
    return { order, kind: 'ready', revision: previous.version };
  }
  return null;
}

function emailRequest(order, kind, revision, env) {
  if (!env.RESEND_API_KEY || !env.RENTAL_MAIL_FROM ||
      !/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(order.email) ||
      /\.(invalid|test|localhost|example)$/i.test(order.email)) return null;
  return {
    channel: 'email',
    url: 'https://api.resend.com/emails',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'rental/' + order.id + '/' + kind + (revision === undefined ? '' : '/' + revision)
    },
    body: JSON.stringify({ from: env.RENTAL_MAIL_FROM, to: [order.email], ...orderMessage(order, kind) })
  };
}

function smsRequest(order, kind, env) {
  const { TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET, TWILIO_MESSAGING_SERVICE_SID } = env;
  if (!/^AC[a-f0-9]{32}$/i.test(TWILIO_ACCOUNT_SID ?? '') ||
      !TWILIO_API_KEY_SID || !TWILIO_API_KEY_SECRET || !TWILIO_MESSAGING_SERVICE_SID) return null;
  const number = order.phone.replace(/[^+\d]/g, '');
  const to = /^5\d{6,7}$/.test(number) ? '+372' + number : number;
  if (!/^\+[1-9]\d{6,14}$/.test(to)) return null;
  return {
    channel: 'sms',
    url: `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
    headers: {
      Authorization: 'Basic ' + Buffer.from(TWILIO_API_KEY_SID + ':' + TWILIO_API_KEY_SECRET).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({ To: to, MessagingServiceSid: TWILIO_MESSAGING_SERVICE_SID, Body: orderMessage(order, kind).text })
  };
}

export async function sendOrderNotification(notification, { env = process.env, demo = false, send = fetch } = {}) {
  const { order, kind, revision } = notification;
  const details = { orderId: order.id, kind };
  const draft = { ...details, delivery: 'draft' };
  const request = !demo && (emailRequest(order, kind, revision, env) || smsRequest(order, kind, env));
  if (!request) return draft;
  try {
    const { channel, url, headers, body } = request;
    const response = await send(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(6000) });
    return response.ok ? { ...details, delivery: 'sent', channel } : draft;
  } catch {
    return draft;
  }
}
