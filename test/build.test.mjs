// End-to-end: builds the real catalog with a fake GitHub, then checks the pages it wrote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { build, checkRelease, checkOutDir, pickRelease } from '../src/build.mjs';
import { appPage, homePage } from '../src/lib/render.mjs';
import { normalizeRelease } from '../src/lib/releases.mjs';

// Gives every repo a release with one file per platform the catalog may ask for, plus hostile notes.
function fakeGitHub(extra = {}) {
  return async (url) => {
    const repo = url.match(/repos\/([^/]+\/[^/]+)\//)[1];
    const files = ['App-1.0.0.pkg', 'App-1.0.0-Setup-x64.exe', 'App-1.0.0-Setup-arm64.exe', 'App-1.0.0-linux-x64.deb',
      'App-1.0.0.apk', 'App-vs2022-2026.vsix', 'SHA256SUMS'];
    return {
      ok: true,
      json: async () => ({
        tag_name: 'v1.0.0',
        name: 'App 1.0.0',
        published_at: '2026-12-16T00:00:00Z',
        html_url: `https://github.com/${repo}/releases/tag/v1.0.0`,
        body: '## What\'s new\n- Fixed <script>alert(1)</script>\n- [x](javascript:alert(1))',
        assets: files.map((name) => ({ name, size: 1000, browser_download_url: `https://github.com/${repo}/releases/download/v1.0.0/${name}` })),
        ...extra,
      }),
    };
  };
}

test('build writes every page, CNAME, sitemap and assets', async (t) => {
  const out = await mkdtemp(path.join(tmpdir(), 'apps-site-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const { site, apps } = await build({ out, token: '', fetchImpl: fakeGitHub() });

  assert.ok(apps.length >= 1);
  const top = await readdir(out);
  for (const f of ['index.html', '404.html', 'sitemap.xml', 'robots.txt', 'CNAME', '.nojekyll', 'favicon.svg', 'assets']) {
    assert.ok(top.includes(f), f);
  }
  assert.equal((await readFile(path.join(out, 'CNAME'), 'utf8')).trim(), site.domain);
  const home = await readFile(path.join(out, 'index.html'), 'utf8');
  for (const app of apps) {
    assert.ok(home.includes(`href="/${app.id}/"`), `home links ${app.id}`);
    const page = await readFile(path.join(out, app.id, 'index.html'), 'utf8');
    assert.match(page, /Content-Security-Policy/);
    assert.ok(page.includes(`<link rel="canonical" href="https://${site.domain}/${app.id}/">`));
    assert.ok(page.includes(`og:image" content="https://${site.domain}/assets/icons/${app.id}-512.png"`));
    assert.match(page, /id="security"[\s\S]*full security and penetration test/);
    assert.equal(page.includes('id="how"'), Boolean(app.howItWorks), `${app.id} how it works`);
    // Release notes were hostile; nothing executable may come through.
    assert.doesNotMatch(page, /<script>alert|javascript:/);
    // Only platforms the entry promises are listed.
    for (const platform of ['macos', 'windows', 'linux', 'android', 'visualstudio']) {
      const listed = page.includes(`data-platform="${platform}"`);
      assert.equal(listed, Boolean(app.platforms[platform]), `${app.id} ${platform}`);
    }
  }
  const everyday = home.slice(home.indexOf('id="everyday"'));
  assert.ok(home.indexOf('id="tools"') > 0 && home.indexOf('id="tools"') < home.indexOf('id="everyday"'));
  assert.deepEqual([...everyday.matchAll(/class="app-card-link"/g)].length, 2);
  for (const id of ['turnwise', 'sticker-search']) assert.ok(everyday.includes(`href="/${id}/"`), id);
  const sitemap = await readFile(path.join(out, 'sitemap.xml'), 'utf8');
  assert.equal((sitemap.match(/<loc>/g) ?? []).length, 2 * (apps.length + 2));
});

test('build fails when GitHub fails, so a broken site is never deployed', async () => {
  await assert.rejects(
    build({ out: path.join(tmpdir(), 'apps-site-never'), fetchImpl: async () => ({ ok: false, status: 502 }) }),
    /502/,
  );
});

test('checkRelease flags a platform with no download', () => {
  const app = { id: 'x', releases: { repo: 'o/x' }, platforms: { macos: {}, windows: {} }, release: normalizeRelease({ tag_name: 'v1', assets: [
    { name: 'X.pkg', browser_download_url: 'https://github.com/o/x/releases/download/v1/X.pkg' },
  ] }, { repo: 'o/x' }) };
  assert.deepEqual(checkRelease(app), ['x: release v1 of o/x has no windows download']);
});

test('app page escapes catalog text', () => {
  const site = { title: 'T', tagline: 't', domain: 'example.com', owner: 'O', buildId: '1' };
  const app = {
    id: 'x',
    name: '<img src=x onerror=alert(1)>',
    tagline: '"><script>alert(1)</script>',
    description: ['<b>d</b>'],
    features: ['<i>f</i>'],
    releases: { repo: 'o/x' },
    platforms: { macos: { requirements: '<r>', install: ['<script>x</script> `code`'] } },
    links: [{ label: 'l', url: 'javascript:alert(1)' }],
    release: normalizeRelease({ tag_name: 'v1', body: '', assets: [] }, { repo: 'o/x' }),
  };
  const page = appPage(site, app);
  assert.doesNotMatch(page, /<img src=x|<script>alert|<script>x|<b>d|<i>f|<r>|href="javascript/);
  assert.match(page, /<code>code<\/code>/);
});

test('the build refuses an output folder it must not empty', () => {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const bad of [repo, path.dirname(repo), homedir(), '/']) {
    assert.throws(() => checkOutDir(bad), /Refusing/, bad);
  }
  // Inside the repo only dist/; any other folder there would be wiped.
  for (const bad of ['src', '.git', 'catalog', 'assets', 'dist/sub']) {
    assert.throws(() => checkOutDir(path.join(repo, bad)), /Refusing/, bad);
  }
  assert.equal(checkOutDir(path.join(repo, 'dist')), path.join(repo, 'dist'));
  // Elsewhere: a new folder, an empty one, or an earlier build; never a folder with other files in it.
  const scratch = mkdtempSync(path.join(tmpdir(), 'apps-out-'));
  try {
    assert.equal(checkOutDir(path.join(scratch, 'new')), path.join(scratch, 'new'));
    assert.equal(checkOutDir(scratch), scratch);
    writeFileSync(path.join(scratch, 'notes.txt'), 'keep me');
    assert.throws(() => checkOutDir(scratch), /not empty/);
    writeFileSync(path.join(scratch, '.nojekyll'), '');
    assert.equal(checkOutDir(scratch), scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('a latest release missing downloads falls back to the newest complete one', async () => {
  const repo = 'o/app-releases';
  const rel = (tag, date, files, extra = {}) => ({
    tag_name: tag, published_at: date, html_url: `https://github.com/${repo}/releases/tag/${tag}`, body: '',
    assets: files.map((name) => ({ name, size: 1, browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}` })),
    ...extra,
  });
  const partial = rel('v3', '2026-12-20T12:00:00Z', ['App-3-Setup-x64.exe']);
  const list = [
    rel('v4', '2026-12-21T00:00:00Z', ['App-4.pkg', 'App-4-Setup-x64.exe'], { draft: true }),
    partial,
    rel('v1', '2026-12-01T00:00:00Z', ['App-1.pkg', 'App-1-Setup-x64.exe']),
    rel('v2', '2026-12-10T00:00:00Z', ['App-2.pkg', 'App-2-Setup-x64.exe']),
  ];
  const fetchImpl = async (url) => ({ ok: true, json: async () => (url.endsWith('/releases/latest') ? partial : list) });
  const app = { id: 'app', releases: { repo }, platforms: { macos: {}, windows: {} } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal((await pickRelease(app, { fetchImpl })).tag, 'v2', 'newest complete, not the draft');
    const none = async (url) => ({ ok: true, json: async () => (url.endsWith('/releases/latest') ? partial : [partial]) });
    await assert.rejects(pickRelease(app, { fetchImpl: none }), /v3 .* has no macos download/);
  } finally {
    console.warn = warn;
  }
});

test('perSystem: each system gets its newest release, and the page says which one is older', async () => {
  const repo = 'o/app';
  const rel = (tag, date, files) => ({
    tag_name: tag, published_at: date, html_url: `https://github.com/${repo}/releases/tag/${tag}`, body: `Notes of ${tag}`,
    assets: files.map((name) => ({ name, size: 1, browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}` })),
  });
  const latest = rel('v3', '2026-12-20T00:00:00Z', ['App-3.pkg', 'App-3-SHA256SUMS.txt']);
  const list = [latest, rel('v2', '2026-12-10T00:00:00Z', ['App-2.pkg']),
    rel('v1', '2026-12-01T00:00:00Z', ['App-1.pkg', 'App-1-windows-x64.msi', 'App-1-SHA256SUMS.txt'])];
  const github = (all) => async (url) => ({ ok: true, json: async () => (url.endsWith('/releases/latest') ? all[0] : all) });
  const app = {
    id: 'app', name: 'App', tagline: 't', description: ['d'], features: ['f'], releases: { repo, perSystem: true },
    platforms: { macos: { requirements: 'macOS 13' }, windows: { requirements: 'Windows 10' } },
  };
  app.release = await pickRelease(app, { fetchImpl: github(list) });
  assert.equal(app.release.version, '3');
  assert.deepEqual(app.release.assets.map((a) => a.name), ['App-3.pkg', 'App-3-SHA256SUMS.txt', 'App-1-windows-x64.msi']);
  assert.deepEqual(checkRelease(app), []);

  const site = { title: 'T', tagline: 't', domain: 'example.com', owner: 'O', buildId: '1', sections: [{ id: 's', title: 'S' }] };
  const text = (page) => page.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');
  const page = appPage(site, app);
  assert.match(text(page), /Version 3·Released 20 Dec 2026·Windows: 1/);
  assert.match(text(page), /Windows 10·Version 1, 1 Dec 2026/);
  assert.match(page, /download\/v1\/App-1-SHA256SUMS\.txt/);
  assert.match(page, /Notes of v3/);
  assert.doesNotMatch(page, /App-1\.pkg|App-2\.pkg/);
  assert.match(text(homePage(site, [app])), /Version 3·20 Dec 2026·Windows: 1/);

  // No Windows file anywhere: the build stops, as for every other app.
  await assert.rejects(pickRelease(app, { fetchImpl: github(list.slice(0, 2)) }), /has no windows download/);
});

test('a TestFlight platform needs no download and shows an invitation note, with no contact details', () => {
  const release = normalizeRelease({ tag_name: 'v1', published_at: '2026-12-01T00:00:00Z', body: '', assets: [
    { name: 'X.pkg', size: 1, browser_download_url: 'https://github.com/o/x/releases/download/v1/X.pkg' },
  ] }, { repo: 'o/x' });
  const app = {
    id: 'x', name: 'X', tagline: 't', description: ['d'], features: ['f'], releases: { repo: 'o/x' }, release,
    platforms: { macos: { requirements: 'macOS 13' }, ios: { requirements: 'iOS 17', testflight: true } },
  };
  assert.deepEqual(checkRelease(app), []);
  const page = appPage({ title: 'T', tagline: 't', domain: 'example.com', owner: 'O', buildId: '1' }, app);
  assert.match(page, /class="row testflight"/);
  assert.match(page, /ask the author for a TestFlight invitation/);
  assert.doesNotMatch(page, /@[a-z0-9-]+\.[a-z]/i, 'no email address on the page');
  assert.doesNotMatch(page, /data-platform="ios"/, 'the note is not a download row');
});

test('a demo and a Hebrew introduction are shown escaped, right to left, with a still picture for reduced motion', () => {
  const release = normalizeRelease({ tag_name: 'v1', published_at: '2026-12-01T00:00:00Z', body: '', assets: [] }, { repo: 'o/x' });
  const app = { id: 'x', name: 'X', tagline: 't', description: ['d'], features: ['f'], releases: { repo: 'o/x' }, release, platforms: {},
    hebrew: ['שלום <b>'], demo: { file: 'a.webp', still: 'b.webp', alt: 'moves' } };
  const site = { title: 'T', tagline: 't', domain: 'example.com', owner: 'O', buildId: '1' };
  const page = appPage(site, app);
  assert.match(page, /lang="he" dir="rtl"><p>שלום &lt;b&gt;<\/p>/);
  assert.match(page, /prefers-reduced-motion: reduce\)" srcset="\/assets\/screens\/b\.webp"><img src="\/assets\/screens\/a\.webp" alt="moves"/);
  const plain = appPage(site, { ...app, hebrew: undefined, demo: undefined });
  assert.doesNotMatch(plain, /class="demo"|dir="rtl"/);
});

test('the home page and every app page have a Share button, hidden until the script runs; other pages have none', async (t) => {
  const out = await mkdtemp(path.join(tmpdir(), 'apps-site-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const { site, apps } = await build({ out, token: '', fetchImpl: fakeGitHub() });
  const read = (p) => readFile(path.join(out, p), 'utf8');
  assert.ok((await read('index.html')).includes(`data-share="${site.title}" aria-label="Share this page" hidden`));
  for (const app of apps) assert.ok((await read(`${app.id}/index.html`)).includes(`data-share="${app.name}" aria-label="Share this page" hidden`), app.id);
  for (const p of ['404.html', 'feedback/index.html']) assert.ok(!(await read(p)).includes('data-share'), p);
});

test('every page has a Hebrew twin, right to left, and the two link to each other', async (t) => {
  const out = await mkdtemp(path.join(tmpdir(), 'apps-site-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const { site, apps } = await build({ out, token: '', fetchImpl: fakeGitHub() });
  const read = (p) => readFile(path.join(out, p), 'utf8');
  const pages = ['/', ...apps.map((a) => `/${a.id}/`), '/feedback/', '/feedback/sent/', '/feedback/failed/'];
  for (const p of pages) {
    const en = await read(`${p}index.html`);
    const he = await read(`he${p}index.html`);
    assert.match(en, /<html lang="en" dir="ltr">/, p);
    assert.match(he, /<html lang="he" dir="rtl">/, p);
    assert.ok(en.includes(`<a class="button" href="/he${p}" hreflang="he" lang="he">`), p);
    assert.ok(he.includes(`<a class="button" href="${p}" hreflang="en" lang="en">`), p);
    assert.ok(he.includes(`<link rel="canonical" href="https://${site.domain}/he${p}">`), p);
    for (const page of [en, he]) {
      assert.ok(page.includes(`hreflang="en" href="https://${site.domain}${p}"`) && page.includes(`hreflang="he" href="https://${site.domain}/he${p}"`), p);
    }
    // Inside the Hebrew pages every page link stays in Hebrew, except the language link, downloads and plain anchors.
    const links = [...he.matchAll(/<a [^>]*href="(\/[^"]*)"[^>]*>/g)].filter((m) => !m[0].includes('hreflang="en"')).map((m) => m[1]);
    assert.deepEqual(links.filter((l) => !l.startsWith('/he/') && !l.startsWith('/get/')), [], p);
  }
  assert.ok((await read('he/feedback/index.html')).includes('action="/api/feedback?lang=he"'));
  assert.ok((await read('he/404.html')).includes('<a class="button" href="/" hreflang="en"'));
  assert.ok((await read('404.html')).includes('<a class="button" href="/he/" hreflang="he"'));
});

test('the downloads are the same in both languages', async (t) => {
  const out = await mkdtemp(path.join(tmpdir(), 'apps-site-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const { apps } = await build({ out, token: '', fetchImpl: fakeGitHub() });
  const list = JSON.parse(await readFile(path.join(out, 'downloads.json'), 'utf8'));
  const links = (page) => [...page.matchAll(/href="(https:\/\/github\.com[^"]+)"/g)].map((m) => m[1]);
  for (const app of apps) {
    const [en, he] = await Promise.all(['', 'he/'].map((d) => readFile(path.join(out, d, app.id, 'index.html'), 'utf8')));
    assert.ok(links(en).length > 1);
    assert.deepEqual(links(he), links(en), app.id);
    // Every download button uses this site's address, and downloads.json knows it; GitHub's link is next to it.
    for (const page of [en, he]) {
      const rows = [...page.matchAll(/<li class="row"[\s\S]*?<\/li>/g)].map((m) => m[0]);
      assert.ok(rows.length);
      for (const row of rows) {
        const file = decodeURIComponent(row.match(new RegExp(`class="button" href="/get/${app.id}/([^"]+)"`))[1]);
        assert.ok(row.includes(`class="row-github" href="${list[app.id].files[file]}"`), `${app.id} ${file}`);
      }
      assert.equal(rows.length, Object.keys(list[app.id].files).length);
    }
  }
});
