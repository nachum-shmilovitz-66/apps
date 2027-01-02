import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { onRequestPost, parseForm, MAX_MESSAGE, PER_DAY } from '../functions/api/feedback.mjs';
import { feedbackPage, feedbackFailedPage, feedbackSentPage } from '../src/lib/render.mjs';

const good = { app: 'Vitals', topic: 'install', message: 'It does not start', email: 'a@example.com', website: '' };

function setup({ n = 0, answer = { ok: true } } = {}) {
  const state = { n, sent: [] };
  const env = {
    FEEDBACK_KEY: 'test-key',
    DB: { prepare: (sql) => ({ bind: (_day, max) => ({
      first: async () => (state.n < max ? { n: ++state.n } : null),
      run: async () => { assert.match(sql, /^UPDATE/); state.n--; },
    }) }) },
    FEEDBACK: { fetch: async (url, init) => {
      state.sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      if (answer instanceof Error) throw answer;
      return Response.json(answer);
    } },
  };
  return { env, state };
}

function post(fields, { headers = {}, body } = {}) {
  return new Request('https://apps.example/api/feedback', {
    method: 'POST',
    headers: { Origin: 'https://apps.example', 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '203.0.113.7', 'User-Agent': 'Test/1', ...headers },
    body: body ?? new URLSearchParams(fields).toString(),
  });
}

const send = async (env, request) => {
  const r = await onRequestPost({ request, env });
  assert.equal(r.status, 303);
  return r.headers.get('Location');
};

test('a good report goes to the service with the visitor address, and lands on the thank-you page', async () => {
  const { env, state } = setup();
  assert.equal(await send(env, post(good)), '/feedback/sent/');
  const [{ headers, body }] = state.sent;
  assert.equal(headers['CF-Connecting-IP'], '203.0.113.7');
  assert.equal(headers.Origin, undefined, 'the service refuses requests with an Origin');
  assert.equal(body.app, 'Apps site');
  assert.equal(body.subject, 'Apps site feedback: Vitals, Installing');
  assert.equal(body.contact, 'a@example.com');
  assert.match(body.body, /^App: Vitals\nTopic: Installing\nBrowser: Test\/1\n\nIt does not start$/);
  assert.equal(state.n, 1);
});

test('"How bad is it?" is sent when chosen, and left out otherwise', async () => {
  for (const [fields, want] of [[{ impact: 'blocked' }, 'blocked'], [{ impact: 'idea', topic: 'idea' }, 'idea'], [{ topic: 'problem', impact: 'annoying' }, 'annoying'],
    [{}, undefined], [{ impact: 'constructor' }, undefined], [{ impact: 'blocked', topic: 'testflight' }, undefined], [{ impact: 'blocked', topic: 'other' }, undefined]]) {
    const { env, state } = setup();
    assert.equal(await send(env, post({ ...good, ...fields })), '/feedback/sent/');
    assert.equal(state.sent[0].body.impact, want, JSON.stringify(fields));
    assert.equal('impact' in state.sent[0].body, want !== undefined);
  }
});

const sendJson = async (env, fields, headers = {}) => {
  const r = await onRequestPost({ request: post(fields, { headers: { Accept: 'application/json', ...headers } }), env });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('Content-Type'), /application\/json/);
  return r.json();
};

test('the id and the time it was written are passed on when they are well formed', async () => {
  const id = '0123456789abcdef'.repeat(2);
  const { env, state } = setup();
  await sendJson(env, { ...good, id, written: '2026-12-23 14:05 +02:00' });
  assert.equal(state.sent[0].body.id, id);
  assert.match(state.sent[0].body.body, /\nWritten: 2026-12-23 14:05 \+02:00\n\nIt does not start$/);
  for (const bad of [{}, { id: id.toUpperCase(), written: 'now' }, { id: id + '0', written: '2026-12-23 14:05 +02:00\nX: y' }]) {
    await sendJson(env, { ...good, ...bad });
    const { body } = state.sent.at(-1);
    assert.equal('id' in body, false);
    assert.doesNotMatch(body.body, /Written/);
  }
});

test('the script gets JSON that says whether to try again', async () => {
  assert.deepEqual(await sendJson(setup().env, good), { ok: true, message: 'Sent.' });
  assert.equal((await sendJson(setup({ answer: { ok: false, message: 'busy', retry: true } }).env, good)).retry, true);
  assert.equal((await sendJson(setup({ answer: new Error('down') }).env, good)).retry, true);
  assert.equal((await sendJson(setup({ answer: {} }).env, good)).retry, true, 'an answer that says nothing is not final');
  assert.equal((await sendJson(setup({ n: PER_DAY }).env, good)).retry, true, 'the daily cap passes');
  for (const said of [await sendJson(setup({ answer: { ok: false, message: 'unknown app' } }).env, good),
    await sendJson(setup().env, { ...good, message: ' ' }), await sendJson(setup().env, good, { Origin: 'https://evil.example' })]) {
    assert.equal(said.ok, false);
    assert.equal('retry' in said, false);
  }
});

test('other origins, a missing origin and other content types are refused', async () => {
  const { env, state } = setup();
  const noOrigin = post(good);
  noOrigin.headers.delete('Origin');
  for (const r of [post(good, { headers: { Origin: 'https://evil.example' } }), post(good, { headers: { Origin: 'null' } }), noOrigin,
    post(good, { headers: { 'Content-Type': 'text/plain' } })]) {
    assert.equal(await send(env, r), '/feedback/failed/');
  }
  assert.equal(state.sent.length, 0);
  assert.equal(state.n, 0);
});

test('bad fields and too large requests are refused before anything is counted', async () => {
  const { env, state } = setup();
  for (const bad of [{ message: '  ' }, { message: 'x'.repeat(MAX_MESSAGE + 1) }, { email: 'a@b@c.com' }, { email: 'a@b.com\nBcc: x@y.z' },
    { topic: 'constructor' }, { topic: '' }, { app: 'x\ny' }, { app: '<b>' }]) {
    assert.equal(await send(env, post({ ...good, ...bad })), '/feedback/failed/', JSON.stringify(bad).slice(0, 60));
  }
  assert.equal(await send(env, post(null, { body: 'message=' + 'x'.repeat(70_000) })), '/feedback/failed/');
  assert.equal(state.sent.length, 0);
  assert.equal(state.n, 0);
});

test('the longest message fits the request limit in any script', () => {
  for (const ch of ['x', 'ש', '漢']) {
    const text = new URLSearchParams({ ...good, message: ch.repeat(MAX_MESSAGE) }).toString();
    assert.ok(text.length < 64 * 1024, ch);
    assert.equal(parseForm(text).message.length, MAX_MESSAGE);
  }
});

test('a filled trap field looks sent but goes nowhere', async () => {
  const { env, state } = setup();
  assert.equal(await send(env, post({ ...good, website: 'http://spam' })), '/feedback/sent/');
  assert.equal(state.sent.length, 0);
});

test('the daily cap stops sending; refused and failed reports give their place back', async () => {
  const full = setup({ n: PER_DAY });
  assert.equal(await send(full.env, post(good)), '/feedback/failed/');
  assert.equal(full.state.sent.length, 0);
  assert.equal(full.state.n, PER_DAY);
  for (const answer of [{ ok: false, message: 'too many reports, try again later' }, new Error('down')]) {
    const { env, state } = setup({ n: 5, answer });
    assert.equal(await send(env, post(good)), '/feedback/failed/');
    assert.equal(state.n, 5);
  }
});

test('the form works without JavaScript, matches the function, and shows no contact details', () => {
  const site = { title: 'T', tagline: 't', domain: 'example.com', owner: 'O', buildId: '1' };
  const page = feedbackPage(site, [{ name: 'A&B "x"' }]);
  assert.match(page, /<form [^>]*method="post" action="\/api\/feedback"/);
  assert.match(page, /value="A&amp;B &quot;x&quot;"/);
  for (const name of ['app', 'topic', 'message', 'email', 'website']) assert.ok(page.includes(`name="${name}"`), name);
  assert.equal((page.match(/type="radio" name="impact"/g) ?? []).length, 3);
  assert.doesNotMatch(page, /checked/, 'nothing is chosen at first');
  assert.doesNotMatch(page, /[a-z0-9]@[a-z0-9-]+\.[a-z]/i);
  for (const p of [feedbackSentPage(site), feedbackFailedPage(site)]) assert.match(p, /name="robots" content="noindex"/);
});

test('every catalog app name is one the function accepts', async () => {
  const { loadCatalog } = await import('../src/lib/catalog.mjs');
  for (const app of await loadCatalog(new URL('../catalog', import.meta.url).pathname)) {
    assert.ok(parseForm(new URLSearchParams({ ...good, app: app.name }).toString()), app.name);
  }
});

test('the feedback key is not in the repository', async () => {
  for (const f of ['../functions/api/feedback.mjs', '../wrangler.toml']) {
    assert.doesNotMatch(await readFile(new URL(f, import.meta.url), 'utf8'), /shmilovitz-feedback/);
  }
});

test('the Hebrew form comes back to the Hebrew pages; any other language value is ignored', async () => {
  const from = (query, fields) => new Request(`https://apps.example/api/feedback${query}`, post(fields));
  assert.equal(await send(setup().env, from('?lang=he', good)), '/he/feedback/sent/');
  assert.equal(await send(setup().env, from('?lang=he', { ...good, message: '' })), '/he/feedback/failed/');
  assert.equal(await send(setup().env, from('?lang=//evil.example', good)), '/feedback/sent/');
});
