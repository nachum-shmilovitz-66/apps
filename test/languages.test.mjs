import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileLabel, isolate, texts } from '../src/lib/texts.mjs';
import { inHebrew, loadCatalog, validateHebrew } from '../src/lib/catalog.mjs';
import { HE } from '../src/static/feedback.js';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const KEY = /\bt\((?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g;
const keys = (source) => [...source.matchAll(KEY)].map((m) => (m[1] ?? m[2]).replace(/\\'/g, "'"));
const holes = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();

test('every text in the templates has a Hebrew version with the same values in it', async () => {
  const used = keys(await read('src/lib/render.mjs'));
  assert.ok(used.length > 40);
  const t = texts('he');
  for (const text of used) {
    assert.match(t(text), /[\u0590-\u05ff]/, text);
    assert.equal(holes(t(text)), holes(text), text);
  }
  assert.throws(() => t('Not in the list'), /No Hebrew text/);
  assert.equal(texts('en')('Version {version}', { version: '1.2' }), 'Version 1.2');
});

test('every text the page scripts write has a Hebrew version', async () => {
  const feedback = keys(await read('src/static/feedback.js'));
  assert.ok(feedback.length > 10);
  for (const text of feedback) assert.equal(holes(HE[text] ?? 'missing'), holes(text), text);
  const refusal = (await read('functions/api/feedback.mjs')).match(/REFUSED = \{ ok: false, message: '([^']+)'/)[1];
  assert.ok(HE[refusal], 'the refusal the function sends');
  const site = await read('src/static/site.js');
  const table = site.slice(site.indexOf('var HE = {'), site.indexOf('};', site.indexOf('var HE = {')));
  const used = keys(site);
  assert.ok(used.length >= 8);
  for (const text of used) assert.ok(table.includes(`'${text}':`), text);
});

test('Latin pieces that would be shown in the wrong order are kept together, commands are left alone', () => {
  const marks = (s) => s.replace(/\u2066/g, '[').replace(/\u2069/g, ']');
  const shown = (s) => marks(isolate(s));
  assert.equal(shown('קובץ .pkg, Inkpad++ וגם 24.04+'), 'קובץ [.pkg], [Inkpad++] וגם [24.04+]');
  assert.equal(shown('2.9 MB'), '[2.9 MB]');
  assert.equal(shown('.tar.gz לכל הפצה. סוף'), '[.tar.gz] לכל הפצה. סוף');
  assert.equal(shown('מריצים `sudo apt install ./App.deb` עכשיו'), 'מריצים `sudo apt install ./App.deb` עכשיו');
  assert.equal(marks(fileLabel('Installer (.pkg), Apple silicon and Intel', 'he')), 'קובץ התקנה ([.pkg]), Apple silicon ו-Intel');
  assert.equal(fileLabel('Installer (.pkg), Apple silicon', 'en'), 'Installer (.pkg), Apple silicon');
});

test('a Hebrew entry must have the same texts as the English one', async () => {
  const [app] = await loadCatalog(new URL('../catalog', import.meta.url).pathname);
  assert.equal(validateHebrew(app.he, app), app.he);
  assert.throws(() => validateHebrew({ ...app.he, features: app.he.features.slice(1) }, app), /"features" must have/);
  assert.throws(() => validateHebrew({ ...app.he, platforms: {} }, app), /"platforms" must be the same/);
  assert.throws(() => validateHebrew({ ...app.he, tagline: '' }, app), /tagline/);
  const he = inHebrew(app);
  assert.equal(he.id, app.id);
  assert.deepEqual(Object.keys(he.platforms), Object.keys(app.platforms));
});

test('the commands in the Hebrew instructions are the English ones', async () => {
  const code = (lines) => (lines ?? []).join(' ').match(/`[^`]+`/g) ?? [];
  for (const app of await loadCatalog(new URL('../catalog', import.meta.url).pathname)) {
    for (const [p, v] of Object.entries(app.platforms)) assert.deepEqual(code(app.he.platforms[p].install), code(v.install), `${app.id} ${p}`);
  }
});

test('dark colors are the same for a dark system and for a visitor who chose dark', async () => {
  const css = await read('src/static/style.css');
  const block = (start) => css.slice(css.indexOf(start)).match(/\{([^{}]*)\}/)[1].match(/--[\w-]+: [^;]+;/g);
  const system = block(':root:not([data-theme="light"])');
  assert.ok(system.length > 10);
  assert.deepEqual(block(':root[data-theme="dark"]'), system);
});
