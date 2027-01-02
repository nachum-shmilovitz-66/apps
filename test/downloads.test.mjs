import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/get/[[path]].mjs';
import { downloadList, downloadPath } from '../src/lib/downloads.mjs';
import { classify } from '../src/lib/assets.mjs';

const SITE = 'https://apps.example';
const GITHUB = 'https://github.com/o/r/releases/download/v1/';
const assets = ['Ink++-1.pkg', 'Ink-1-Setup-arm64.exe', 'Ink-1-Setup-x64.exe', 'Ink-1.apk', 'SHA256SUMS', 'readme.bin']
  .map((name) => ({ name, size: 5, url: GITHUB + name, ...classify(name) }));
const app = { id: 'ink', platforms: { macos: {}, windows: {} }, release: { assets } };
const list = downloadList([app]);
const env = { ASSETS: { fetch: async (url) => (new URL(url).pathname === '/downloads.json'
  ? Response.json(list)
  : new Response('the 404 page', { headers: { 'Content-Type': 'text/html' } })) } };

async function get(path, { method = 'GET', headers = {}, github = () => new Response('12345', { headers: { 'Content-Length': '5', ETag: '"x"', 'Set-Cookie': 'a=b', Server: 'gh' } }) } = {}) {
  const calls = [];
  const fake = mock.method(globalThis, 'fetch', async (url, init) => { calls.push({ url: String(url), ...init }); return github(); });
  try {
    return { r: await onRequest({ request: new Request(SITE + path, { method, headers }), env }), calls };
  } finally { fake.mock.restore(); }
}

test('only the files of the systems on the page are listed, x64 first', () => {
  assert.deepEqual(Object.keys(list.ink.files), ['Ink++-1.pkg', 'Ink-1-Setup-x64.exe', 'Ink-1-Setup-arm64.exe']);
  assert.deepEqual(list.ink.newest, { macos: 'Ink++-1.pkg', windows: 'Ink-1-Setup-x64.exe' });
  assert.throws(() => downloadList([{ ...app, release: { assets: [assets[0], assets[0]] } }]), /same file name/);
});

test('a listed file is passed through under its own name, without GitHub\'s other headers', async () => {
  const { r, calls } = await get(downloadPath(app, assets[0]));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '12345');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${GITHUB}Ink++-1.pkg`);
  assert.equal(r.headers.get('Content-Disposition'), 'attachment; filename="Ink++-1.pkg"');
  assert.equal(r.headers.get('Content-Length'), '5');
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  for (const h of ['Set-Cookie', 'Server']) assert.equal(r.headers.get(h), null, h);
});

test('a download can go on after a break; no cookie or address of the visitor reaches GitHub', async () => {
  const { r, calls } = await get('/get/ink/Ink-1-Setup-x64.exe', {
    headers: { Range: 'bytes=3-', Cookie: 'secret=1', 'CF-Connecting-IP': '203.0.113.7' },
    github: () => new Response('45', { status: 206, headers: { 'Content-Range': 'bytes 3-4/5' } }),
  });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('Content-Range'), 'bytes 3-4/5');
  assert.deepEqual([...calls[0].headers.keys()].sort(), ['accept-encoding', 'range']);
});

test('a system name leads to its newest file', async () => {
  for (const [name, file] of [['mac', 'Ink%2B%2B-1.pkg'], ['macos', 'Ink%2B%2B-1.pkg'], ['Windows', 'Ink-1-Setup-x64.exe']]) {
    const { r, calls } = await get(`/get/ink/${name}`);
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('Location'), `/get/ink/${file}`);
    assert.equal(calls.length, 0);
  }
});

test('anything that is not listed never reaches GitHub', async () => {
  for (const p of ['/get/ink/Ink-0.9.pkg', '/get/ink/android', '/get/ink/SHA256SUMS', '/get/ink', '/get/ink/constructor', '/get/ink/https%3A%2F%2Fevil.example%2Fx', '/get/ink/..%2F..%2Fx']) {
    const { r, calls } = await get(p);
    assert.equal(r.status, 302, p);
    assert.equal(r.headers.get('Location'), '/ink/#download', p);
    assert.equal(calls.length, 0, p);
  }
  for (const p of ['/get/', '/get/nope/x', '/get/constructor/x', '/get/__proto__/x', '/get/ink/a/b', '/get/%E0%A4%A', '/get//evil.example/x']) {
    const { r, calls } = await get(p);
    assert.equal(r.status, 404, p);
    assert.equal(calls.length, 0, p);
  }
  assert.equal((await get('/get/ink/mac', { method: 'POST' })).r.status, 405);
});

test('when GitHub fails, the visitor is sent to its own link', async () => {
  for (const github of [() => new Response('no', { status: 503 }), () => new Response('no', { status: 404 }), () => { throw new Error('offline'); }]) {
    const { r } = await get('/get/ink/Ink-1-Setup-x64.exe', { github });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('Location'), `${GITHUB}Ink-1-Setup-x64.exe`);
  }
});
