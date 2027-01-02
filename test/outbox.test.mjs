import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox, newId, post, writtenAt, KEEP, MAX_KEPT, MAX_TRIES } from '../src/static/feedback.js';

const MIN = 60_000;

/** A browser in miniature: its clock, timers, storage and network are all moved by the test. Nothing is really sent. */
function world({ store = new Map(), start = 1_800_000_000_000 } = {}) {
  const w = { store, clock: start, online: true, result: 'offline', sent: [], timers: new Map(), listeners: new Set(), nextTimer: 1, full: false };
  w.page = () => createOutbox({
    storage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => { if (w.full) throw new Error('quota'); store.set(k, v); },
      removeItem: (k) => store.delete(k),
    },
    send: async (r) => { w.sent.push(r.id); return { result: w.result, message: 'no' }; },
    now: () => w.clock,
    random: () => 0.5, // no spread: the steps are exact, and the pause after "online" is 32.5 seconds
    setTimer: (fn, ms) => { w.timers.set(w.nextTimer, { at: w.clock + ms, fn }); return w.nextTimer++; },
    clearTimer: (id) => w.timers.delete(id),
    isOnline: () => w.online,
    events: { addEventListener: (_n, fn) => w.listeners.add(fn), removeEventListener: (_n, fn) => w.listeners.delete(fn) },
  });
  w.settle = () => new Promise((r) => setImmediate(r));
  w.pass = async (ms) => {
    const end = w.clock + ms;
    for (;;) {
      const due = [...w.timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      w.timers.delete(due[0]);
      w.clock = Math.max(w.clock, due[1].at);
      due[1].fn();
      await w.settle();
    }
    w.clock = end;
  };
  w.network = async (on) => { w.online = on; if (on) for (const fn of [...w.listeners]) fn(); await w.settle(); };
  w.report = () => ({ id: newId(), written: w.clock, fields: { message: 'Hello' } });
  w.idle = () => w.timers.size === 0 && w.listeners.size === 0;
  return w;
}

test('nothing is scheduled while nothing waits', async () => {
  const w = world();
  await w.page().open();
  assert.ok(w.idle());
  assert.equal(w.store.size, 0);
});

test('offline, then online: sent once, after a short pause, and nothing stays behind', async () => {
  const w = world();
  const box = w.page();
  w.online = false;
  const r = w.report();
  assert.equal(box.keep(r, 'offline'), true);
  assert.equal(w.timers.size, 0, 'no timer while offline');
  await w.pass(2 * 60 * MIN);
  assert.equal(w.sent.length, 0);
  w.result = 'sent';
  await w.network(true);
  assert.equal(w.sent.length, 0, 'not at once');
  await w.pass(MIN);
  assert.deepEqual(w.sent, [r.id]);
  assert.ok(w.idle());
  assert.equal(w.store.size, 0);
});

test('the steps are 1, 5 and 30 minutes, 3 hours, then every 6 hours, always with the same id', async () => {
  const w = world();
  const r = w.report();
  w.page().keep(r, 'offline');
  const at = [];
  const begin = w.clock;
  for (let i = 0; i < 6; i++) {
    const before = w.sent.length;
    while (w.sent.length === before) await w.pass(MIN);
    at.push((w.clock - begin) / MIN);
  }
  assert.deepEqual(at, [1, 6, 36, 216, 576, 936]);
  assert.deepEqual(new Set(w.sent), new Set([r.id]));
});

test('going on and off again and again tries at most once in 10 minutes', async () => {
  const w = world();
  w.page().keep(w.report(), 'offline');
  await w.pass(7 * MIN); // past the first two steps: the next is 30 minutes away
  const before = w.sent.length;
  for (let i = 0; i < 8; i++) { await w.network(false); await w.network(true); await w.pass(MIN); }
  assert.equal(w.sent.length - before, 1);
});

test('after "send it later" from the server, neither "online" nor opening the page tries early', async () => {
  const w = world();
  w.result = 'later';
  w.page().keep(w.report(), 'later');
  await w.pass(MIN);
  assert.equal(w.sent.length, 1);
  await w.network(true);
  await w.pass(2 * MIN);
  await w.page().open();
  assert.equal(w.sent.length, 1);
});

test('a kept report survives closing the page, and goes when the page opens', async () => {
  const w = world();
  const r = w.report();
  w.page().keep(r, 'offline');
  const next = world({ store: w.store, start: w.clock + MIN / 2 });
  next.result = 'sent';
  await next.page().open();
  assert.deepEqual(next.sent, [r.id]);
  assert.equal(w.store.size, 0);
});

test('a final refusal of a kept report stops the tries, keeps it and shows the reason', async () => {
  const w = world();
  const box = w.page();
  w.result = 'final';
  box.keep(w.report(), 'offline');
  await w.pass(24 * 60 * MIN);
  assert.equal(w.sent.length, 1);
  assert.equal(box.list()[0].stopped, 'no');
  assert.ok(w.idle());
  box.remove(box.list()[0].id);
  assert.equal(w.store.size, 0);
});

test('it stops after 10 tries that reached a server; tries without a connection do not count', async () => {
  const w = world();
  const box = w.page();
  box.keep(w.report(), 'offline');
  await w.pass(5 * 24 * 60 * MIN);
  assert.ok(w.sent.length > MAX_TRIES);
  assert.equal(box.list()[0].stopped, undefined);
  const before = w.sent.length;
  w.result = 'later';
  await w.pass(5 * 24 * 60 * MIN);
  assert.equal(w.sent.length - before, MAX_TRIES);
  assert.match(box.list()[0].stopped, /\{n\} tries/);
  assert.ok(w.idle());
});

test('the limits: 5 reports, and 14 days', async () => {
  const w = world();
  const box = w.page();
  w.online = false;
  for (let i = 0; i < MAX_KEPT; i++) assert.equal(box.keep(w.report(), 'offline'), true);
  assert.equal(box.keep(w.report(), 'offline'), false, 'an older one is never dropped');
  assert.equal(box.list().length, MAX_KEPT);
  w.clock += KEEP;
  await w.network(true);
  await w.pass(60 * MIN);
  assert.equal(w.sent.length, 0);
  let shown;
  await w.page().open((old) => { shown = old; });
  assert.equal(shown.length, MAX_KEPT);
  assert.equal(w.store.size, 0);
});

test('one at a time, and Delete during a try is respected', async () => {
  const w = world();
  const box = w.page();
  const [a, b] = [w.report(), w.report()];
  box.keep(a, 'offline');
  box.keep(b, 'offline');
  const trying = box.sendNow(a.id);
  box.sendNow(b.id);
  box.remove(a.id);
  await trying;
  assert.deepEqual(w.sent, [a.id]);
  assert.deepEqual(box.list().map((r) => r.id), [b.id]);
});

test('storage that is full or damaged neither breaks the page nor causes a storm of tries', async () => {
  const w = world();
  w.full = true;
  assert.equal(w.page().keep(w.report(), 'offline'), false);
  for (const junk of ['{', '{}', '[null, {"id": 1}, {"id":"x","written":1,"fields":{"message":"m"}}]']) {
    w.store.set('feedback-outbox', junk);
    assert.deepEqual(w.page().list(), []);
  }
  w.full = false;
  w.store.clear();
  w.page().keep(w.report(), 'offline');
  w.full = true; // the next step can't be written down any more
  await w.pass(10 * MIN);
  assert.ok(w.sent.length <= 20, String(w.sent.length));
});

test('answers are read by the rules: only our JSON is a yes or a final no', async () => {
  const report = { id: newId(), written: 0, fields: { message: 'm', topic: 'idea' } };
  const say = async (answer) => (await post(report, { fetch: async () => { if (answer instanceof Error) throw answer; return answer; } })).result;
  assert.equal(await say(Response.json({ ok: true })), 'sent');
  assert.equal(await say(Response.json({ ok: false, message: 'x' })), 'final');
  assert.equal(await say(Response.json({ ok: false, retry: true })), 'later');
  assert.equal(await say(Response.json({})), 'later');
  assert.equal(await say(Response.json(null)), 'later');
  assert.equal(await say(new Response('<h1>Sign in to Wi-Fi</h1>')), 'later');
  assert.equal(await say(new Response('down', { status: 502 })), 'later');
  assert.equal(await say(new TypeError('Failed to fetch')), 'offline');
  const never = (_url, { signal }) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
  assert.equal((await post(report, { fetch: never, timeout: 5 })).result, 'offline');
});

test('the request carries the id, asks for JSON, and says when it was written only if it is late', async () => {
  const report = { id: newId(), written: Date.UTC(2026, 11, 23, 12, 5), fields: { message: 'm' } };
  const seen = [];
  const fetch = async (url, init) => { seen.push({ url, ...init }); return Response.json({ ok: true }); };
  await post(report, { fetch });
  await post(report, { fetch, late: true });
  assert.equal(seen[0].url, '/api/feedback');
  assert.equal(seen[0].headers.Accept, 'application/json');
  assert.match(seen[0].body.get('id'), /^[0-9a-f]{32}$/);
  assert.equal(seen[0].body.get('id'), seen[1].body.get('id'));
  assert.equal(seen[0].body.has('written'), false);
  assert.match(seen[1].body.get('written'), /^2026-12-2\d \d\d:\d\d [+-]\d\d:\d\d$/);
  assert.equal(writtenAt(report.written, 120), '2026-12-23 14:05 +02:00');
  assert.equal(writtenAt(report.written, -210), '2026-12-23 08:35 -03:30');
});
