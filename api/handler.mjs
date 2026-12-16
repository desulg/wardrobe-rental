import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { change } from '../lib/model.mjs';
import { read, readBrandLogo, readPhoto, remote, removePhoto, save, writePhoto } from '../lib/storage.mjs';
import { demoData } from '../lib/demo.mjs';
import { orderNotification, sendOrderNotification } from '../lib/notifications.mjs';

const env = process.env;
const cloud = Boolean(env.VERCEL);
const demo = !cloud && env.RENTAL_DEMO === '1';
const email = demo ? 'haldus@example.invalid' : env.RENTAL_ADMIN_EMAIL;
const password = demo ? 'Kostuumirent2026!' : env.RENTAL_ADMIN_PASSWORD;
const secret = demo ? randomBytes(32).toString('hex') : env.RENTAL_SESSION_SECRET;
const attempts = new Map();
let demoState = demo ? demoData() : null;
const digest = value => createHash('sha256').update(value).digest();
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && timingSafeEqual(digest(a), digest(b));
const sign = value => createHmac('sha256', secret).update(value + '\n' + email + '\n' + password).digest('hex');
const cookie = (value, age) => `rental_session=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${age}${cloud || env.RENTAL_SECURE_COOKIE === '1' ? '; Secure' : ''}`;

function withinLimit(req) {
  const ip = cloud ? req.headers['x-vercel-forwarded-for'] || 'unknown' : req.socket?.remoteAddress || 'local';
  const minute = Math.floor(Date.now() / 900000);
  const key = 'kostuumirent:login:' + digest(ip + ':' + minute).toString('hex');
  for (const [id, value] of attempts) if (value.minute !== minute) attempts.delete(id);
  const count = (attempts.get(key)?.count || 0) + 1;
  attempts.set(key, { minute, count });
  return count <= 12;
}

async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let content = '';
  for await (const chunk of req) {
    content += chunk;
    if (content.length > 300000) throw Object.assign(new Error('Pilt või vorm on liiga suur.'), { status: 413 });
  }
  try {
    return JSON.parse(content);
  } catch {
    throw Object.assign(new Error('Vigane päring.'), { status: 400 });
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const reply = (status, data) => {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  };
  const action = req.query?.action || new URL(req.url, 'http://localhost').searchParams.get('action') || req.url.split('/')[2];
  try {
    if (action === 'session' && req.method === 'GET') return reply(200, {
      demo, available: Boolean(email && password?.length >= 16 && secret?.length >= 32 && (!cloud || remote)),
      loggedIn: Boolean(email && password && secret && validSession(req))
    });
    if (!email || password?.length < 16 || !password || !secret || secret.length < 32 || (cloud && !remote))
      return reply(503, { error: 'Halduskonto või andmehoidla pole seadistatud.' });
    if (req.method === 'POST' && (!req.headers['content-type']?.startsWith('application/json') ||
      (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))))
      return reply(403, { error: 'Päring tuleb avada halduslehest.' });
    if (action === 'login' && req.method === 'POST') {
      if (!withinLimit(req)) return reply(429, { error: 'Liiga palju katseid. Proovi mõne minuti pärast uuesti.' });
      const input = await body(req);
      if (!equal(input?.email?.toLowerCase?.(), email.toLowerCase()) || !equal(input?.password, password))
        return reply(401, { error: 'E-posti aadress või parool ei sobi.' });
      const value = (Date.now() + 12 * 3600000) + '.' + randomBytes(16).toString('hex');
      res.setHeader('Set-Cookie', cookie(value + '.' + sign(value), 43200));
      return reply(200, { ok: true });
    }
    if (!validSession(req)) return reply(401, { error: 'Logi uuesti sisse.' });
    if (action === 'logout' && req.method === 'POST') {
      res.setHeader('Set-Cookie', cookie('', 0));
      return reply(200, { ok: true });
    }
    if (action === 'brand' && req.method === 'GET') {
      const logo = await readBrandLogo();
      if (!logo) return reply(404, { error: 'Logo ei leitud.' });
      res.setHeader('Content-Type', 'image/png');
      return res.end(logo);
    }
    if (action === 'photo' && req.method === 'GET') {
      const id = new URL(req.url, 'http://localhost').searchParams.get('id');
      const photo = /^[0-9a-f-]{36}$/.test(id ?? '') ? await readPhoto(id) : null;
      if (!photo) return reply(404, { error: 'Pilti ei leitud.' });
      res.setHeader('Content-Type', 'image/jpeg');
      return res.end(photo);
    }
    if (action === 'state' && req.method === 'GET') return reply(200, demoState ?? (await read()).state);
    if (action === 'state' && req.method === 'POST') {
      const input = await body(req);
      const current = demo ? { state: demoState } : await read();
      if (input?.version !== current.state.version) return reply(409, { error: 'Andmed on vahepeal muutunud. Sulge vorm ja proovi uuesti.' });
      const state = change(current.state, input);
      if (demo) demoState = state;
      else {
        const updated = input.action === 'item' && input.data.image !== undefined
          ? state.items.find(item => item.id === input.data.id) ?? state.items.at(-1) : null;
        const previousPhoto = updated && current.state.items.find(item => item.id === updated.id)?.image;
        let newPhoto;
        if (updated?.image) {
          newPhoto = randomUUID();
          await writePhoto(newPhoto, updated.image);
          updated.image = newPhoto;
        }
        if (!await save(current.raw, state)) {
          await removePhoto(newPhoto);
          return reply(409, { error: 'Andmed on vahepeal muutunud. Sulge vorm ja proovi uuesti.' });
        }
        await removePhoto(previousPhoto);
      }
      const notification = orderNotification(current.state, state, input);
      return reply(200, notification
        ? { ...state, notification: await sendOrderNotification(notification, { demo }) }
        : state);
    }
    return reply(404, { error: 'Lehte ei leitud.' });
  } catch (error) {
    if (!error.status) console.error(error.name, error.message);
    return reply(error.status || 503, { error: error.status ? error.message : 'Andmete laadimine ebaõnnestus. Proovi uuesti.' });
  }
}

function validSession(req) {
  const session = String(req.headers.cookie || '').split(/;\s*/).find(value => value.startsWith('rental_session='))?.slice(15);
  if (!session) return false;
  const [expires, nonce, signature, extra] = session.split('.');
  return !extra && Number(expires) > Date.now() && equal(signature, sign(expires + '.' + nonce));
}
