const { createHash } = require('node:crypto');
const { mkdir, readFile, readdir, rm, stat, utimes, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { net } = require('electron');
const { CACHE, directorySize } = require('./storage.js');

const LIMIT = 1024 ** 3;
const pending = new Map();

function targetUrl(requestUrl) {
  const url = new URL(requestUrl);
  if (url.protocol !== 'map-motion-tile:' || url.hostname !== 'tiles.openfreemap.org') throw new Error('Tile host is not allowed');
  return `https://tiles.openfreemap.org${url.pathname}${url.search}`;
}
function files(url) {
  const key = createHash('sha256').update(url).digest('hex');
  return { body: path.join(CACHE, `${key}.data`), meta: path.join(CACHE, `${key}.json`) };
}
async function cached(url) {
  const target = files(url);
  try {
    const [body, meta] = await Promise.all([readFile(target.body), readFile(target.meta, 'utf8').then(JSON.parse)]);
    const now = new Date();
    void Promise.all([utimes(target.body, now, now), utimes(target.meta, now, now)]).catch(() => {});
    return new Response(body, { status: 200, headers: { 'content-type': meta.contentType, 'access-control-allow-origin': '*' } });
  } catch (error) { if (error.code !== 'ENOENT') console.warn('Tile cache read failed', error); return null; }
}
async function prune() {
  const entries = [];
  let bytes = 0;
  try {
    for (const name of await readdir(CACHE)) {
      const file = path.join(CACHE, name);
      const info = await stat(file);
      bytes += info.size;
      if (name.endsWith('.data')) entries.push({ file, key: name.slice(0, -5), mtime: info.mtimeMs, bytes: info.size });
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  entries.sort((a, b) => a.mtime - b.mtime);
  for (const entry of entries) {
    if (bytes <= LIMIT) break;
    const meta = path.join(CACHE, `${entry.key}.json`);
    let metaBytes = 0;
    try { metaBytes = (await stat(meta)).size; } catch {}
    await Promise.all([rm(entry.file, { force: true }), rm(meta, { force: true })]);
    bytes -= entry.bytes + metaBytes;
  }
}
async function fetchAndCache(url) {
  const existing = await cached(url);
  if (existing) return existing;
  const response = await net.fetch(url);
  if (!response.ok) throw new Error(`Tile request failed with HTTP ${response.status}`);
  let body = Buffer.from(await response.arrayBuffer());
  let contentType = response.headers.get('content-type') || 'application/octet-stream';
  if (contentType.includes('json')) body = Buffer.from(body.toString('utf8').replaceAll('https://tiles.openfreemap.org', 'map-motion-tile://tiles.openfreemap.org'));
  await mkdir(CACHE, { recursive: true });
  const target = files(url);
  await Promise.all([writeFile(target.body, body), writeFile(target.meta, JSON.stringify({ contentType }))]);
  await prune();
  return new Response(body, { status: 200, headers: { 'content-type': contentType, 'access-control-allow-origin': '*' } });
}
async function handleTile(request) {
  try {
    const url = targetUrl(request.url);
    if (!pending.has(url)) pending.set(url, fetchAndCache(url).finally(() => pending.delete(url)));
    return await pending.get(url);
  } catch (error) {
    return new Response(String(error.message || error), { status: 502, headers: { 'content-type': 'text/plain' } });
  }
}
async function status() { return { ...(await directorySize(CACHE)), limit: LIMIT }; }
async function clear() { await rm(CACHE, { recursive: true, force: true }); await mkdir(CACHE, { recursive: true }); return status(); }
module.exports = { LIMIT, handleTile, status, clear, prune };
