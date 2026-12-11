import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import handler from './api/handler.mjs';
import config from './vercel.json' with { type: 'json' };

const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', woff2: 'font/woff2', ttf: 'font/ttf', svg: 'image/svg+xml' };

createServer(async (req, res) => {
  for (const { key, value } of config.headers[0].headers) res.setHeader(key, value);
  if (req.url.startsWith('/api/')) return handler(req, res);
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (/^[\w.-]+$/.test(name) && types[name.split('.').at(-1)]) {
    try {
      const file = await readFile(new URL('./public/' + name, import.meta.url));
      res.setHeader('Content-Type', types[name.split('.').at(-1)]);
      return res.end(file);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(error);
    }
  }
  res.statusCode = 404;
  res.end('Lehte ei leitud.');
}).listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
  console.log('Kostüümirent: http://127.0.0.1:' + (process.env.PORT || 4173));
});
