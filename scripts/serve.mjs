#!/usr/bin/env node
/** Tiny zero-dependency static server for local dev/verification:
 *  serves the repo root as the site root (index.html, app.js, data/...). */
import { createServer } from 'node:http';
import { readFile, existsSync, statSync } from 'node:fs';
import { extname, join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = process.env.PORT || 4174;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = normalize(join(root, p));
  const dotfile = p.split('/').some(seg => seg.startsWith('.') && seg.length > 1);
  if (dotfile || !file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  readFile(file, (e, buf) => { if (e) { res.writeHead(500); return res.end('err'); } res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }); res.end(buf); });
}).listen(port, () => console.log(`Survival Check at http://localhost:${port}`));
