import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { BlobPreconditionFailedError, get, head, put, del } from '@vercel/blob';
import { empty } from './model.mjs';

const key = 'rentals.json';
const env = process.env;
export const remote = Boolean(env.BLOB_READ_WRITE_TOKEN || (env.BLOB_STORE_ID && env.VERCEL_OIDC_TOKEN));
const credentials = env.BLOB_READ_WRITE_TOKEN ? { token: env.BLOB_READ_WRITE_TOKEN }
  : { storeId: env.BLOB_STORE_ID, oidcToken: env.VERCEL_OIDC_TOKEN };
const directory = env.RENTAL_DATA_DIR || '.data';
const file = directory + '/' + key;
const privateBlob = { access: 'private', ...credentials };

function readLocal(path) {
  try {
    return readFileSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function read() {
  if (remote) {
    const result = await get(key, { ...privateBlob, useCache: false });
    if (!result) return { raw: null, state: empty };
    const state = await new Response(result.stream).json();
    const etag = result.blob.etag;
    if (!etag.startsWith('W/')) return { raw: etag, state };

    // Vercel may compress a read and return a weak ETag. Conditional writes
    // require the strong metadata ETag for the exact version just read.
    const { etag: strong } = await head(key, credentials);
    if (etag.slice(2) !== strong) {
      throw Object.assign(new Error('Andmed on vahepeal muutunud. Proovi uuesti.'), { status: 409 });
    }
    return { raw: strong, state };
  }
  const raw = readLocal(file)?.toString() ?? null;
  return { raw, state: raw ? JSON.parse(raw) : empty };
}

export async function save(previous, state) {
  const data = JSON.stringify(state);
  if (Buffer.byteLength(data) >= 3_000_000) {
    throw Object.assign(new Error('Andmehoidla mahupiir on täis.'), { status: 422 });
  }
  if (remote) {
    try {
      await put(key, data, { ...privateBlob, contentType: 'application/json',
        ...(previous ? { allowOverwrite: true, ifMatch: previous } : {}) });
      return true;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError || (!previous && (await read()).raw)) return false;
      throw error;
    }
  }
  if ((readLocal(file)?.toString() ?? null) !== previous) return false;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeFileSync(file + '.new', data, { mode: 0o600 });
  renameSync(file + '.new', file);
  return true;
}

export async function writePhoto(id, data) {
  const bytes = Buffer.from(data.split(',')[1], 'base64');
  if (remote) await put('photos/' + id, bytes, { ...privateBlob, contentType: 'image/jpeg' });
  else {
    mkdirSync(directory + '/photos', { recursive: true, mode: 0o700 });
    writeFileSync(directory + '/photos/' + id, bytes, { mode: 0o600 });
  }
}

export async function readPhoto(id) {
  if (!remote) return readLocal(directory + '/photos/' + id);
  const result = await get('photos/' + id, privateBlob);
  return result ? Buffer.from(await new Response(result.stream).arrayBuffer()) : null;
}

export async function removePhoto(id) {
  if (!id) return;
  try {
    if (remote) await del('photos/' + id, credentials);
    else rmSync(directory + '/photos/' + id, { force: true });
  } catch (error) {
    console.error('Photo cleanup failed:', error.name);
  }
}

export async function readBrandLogo() {
  if (!remote) return readLocal(directory + '/brand.png');
  const result = await get('brand/kostuumirent.png', { ...privateBlob, useCache: false });
  return result ? Buffer.from(await new Response(result.stream).arrayBuffer()) : null;
}
