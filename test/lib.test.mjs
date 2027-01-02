import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escape, html, raw, safeUrl } from '../src/lib/html.mjs';
import { classify, groupByPlatform, formatSize, archOf } from '../src/lib/assets.mjs';
import { renderMarkdown, MAX_NOTES } from '../src/lib/markdown.mjs';
import { validateApp } from '../src/lib/catalog.mjs';
import { normalizeRelease, fetchLatestRelease, isReleaseDownload } from '../src/lib/releases.mjs';

// ---------- html ----------
test('escape covers the five HTML special characters', () => {
  assert.equal(escape(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(escape(null), '');
});

test('html escapes values but not nested html or raw', () => {
  const inner = html`<b>${'<i>'}</b>`;
  assert.equal(String(html`<p>${inner}${'<script>'}${raw('<br>')}${['<x>', 1]}${false}${null}</p>`),
    '<p><b>&lt;i&gt;</b>&lt;script&gt;<br>&lt;x&gt;1</p>');
});

test('safeUrl allows only https and site-relative links', () => {
  assert.equal(safeUrl('https://github.com/a/b'), 'https://github.com/a/b');
  assert.equal(safeUrl('/conduit/'), '/conduit/');
  assert.equal(safeUrl('#download'), '#download');
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:x', 'data:text/html,x', 'http://x.com', '//evil.com/x', '/\\evil.com', '/a\\b', 'https://a b', '', null]) {
    assert.equal(safeUrl(bad), '#', String(bad));
  }
});

// ---------- assets ----------
test('classify knows every file name the release scripts produce', () => {
  const cases = {
    'Conduit-0.1.3.pkg': ['macos', 'universal'],
    'RDPilot-0.3.14-202612161442.pkg': ['macos', 'universal'],
    'Conduit-0.1.3-Setup-x64.exe': ['windows', 'x64'],
    'Strata-0.2.8-Setup-arm64.exe': ['windows', 'arm64'],
    'Conduit-0.1.3-linux-amd64.deb': ['linux', 'x64'],
    'Strata-0.2.8-linux-arm64.rpm': ['linux', 'arm64'],
    'RDPilot-0.3.14-x64.AppImage': ['linux', 'x64'],
    'Conduit-0.1.3-linux-arm64.tar.gz': ['linux', 'arm64'],
    'sticker-search-0.4.0.apk': ['android', null],
    'ClaudeCode.VisualStudio-vs2022-2026.vsix': ['visualstudio', null],
    SHA256SUMS: ['checksums', null],
    'notes.txt': ['other', null],
  };
  for (const [name, [platform, arch]] of Object.entries(cases)) {
    const c = classify(name);
    assert.equal(c.platform, platform, name);
    assert.equal(c.arch, arch, name);
  }
});

test('a .pkg takes the app macosArch when its name has none', () => {
  assert.equal(classify('Inkpad++-1.1.10.pkg', { macosArch: 'arm64' }).arch, 'arm64');
  assert.match(classify('Inkpad++-1.1.10.pkg', { macosArch: 'arm64' }).label, /Apple silicon/);
});

test('archOf does not match arch words inside other words', () => {
  assert.equal(archOf('myx64tool.exe'), null);
  assert.equal(archOf('tool_aarch64.AppImage'), 'arm64');
});

test('Visual Studio labels and newest first', () => {
  const groups = groupByPlatform(
    ['x-vs2017.vsix', 'x-vs2022-2026.vsix', 'x-vs2019.vsix'].map((name) => ({ name, ...classify(name) })),
  );
  assert.deepEqual(groups[0].assets.map((a) => a.label), ['Visual Studio 2022–2026', 'Visual Studio 2019', 'Visual Studio 2017']);
});

test('groupByPlatform orders platforms, x64 before ARM, drops checksums and unknown files', () => {
  const names = ['A-linux-arm64.deb', 'A-linux-x64.deb', 'A-Setup-arm64.exe', 'A.pkg', 'A-Setup-x64.exe', 'SHA256SUMS', 'readme.txt'];
  const groups = groupByPlatform(names.map((name) => ({ name, ...classify(name) })));
  assert.deepEqual(groups.map((g) => g.platform), ['macos', 'windows', 'linux']);
  assert.deepEqual(groups[1].assets.map((a) => a.arch), ['x64', 'arm64']);
  assert.deepEqual(groups[2].assets.map((a) => a.arch), ['x64', 'arm64']);
});

test('formatSize', () => {
  assert.equal(formatSize(0), '');
  assert.equal(formatSize(512), '512 B');
  assert.equal(formatSize(1_400_000), '1.4 MB');
  assert.equal(formatSize(123_456_789), '123 MB');
});

// ---------- markdown ----------
test('markdown renders the subset release notes use', () => {
  const out = renderMarkdown('## Fixes\n\n- **Bold** and `code`\n  continued\n- [link](https://x.com/a)\n\n1. one\n2. two\n\nPlain *italic* text https://github.com/a.');
  assert.match(out, /<h3>Fixes<\/h3>/);
  assert.match(out, /<li><strong>Bold<\/strong> and <code>code<\/code> continued<\/li>/);
  assert.match(out, /<a href="https:\/\/x.com\/a" rel="noopener">link<\/a>/);
  assert.match(out, /<ol><li>one<\/li><li>two<\/li><\/ol>/);
  assert.match(out, /<em>italic<\/em>/);
  assert.match(out, /<a href="https:\/\/github.com\/a" rel="noopener">https:\/\/github.com\/a<\/a>\./);
});

test('markdown drops the Downloads section and the What\'s new heading', () => {
  const out = renderMarkdown("## What's new\n\n- A\n\n## Downloads\n| System | File |\n|---|---|\n| mac | x.pkg |\n\n### Sub\nstill dropped\n\n## Notes\nkept");
  assert.doesNotMatch(out, /What/);
  assert.match(out, /<li>A<\/li>/);
  assert.doesNotMatch(out, /x\.pkg|still dropped/);
  assert.match(out, /<h3>Notes<\/h3>\n<p>kept<\/p>/);
});

test('markdown never nests a link inside a link', () => {
  const out = renderMarkdown('[https://a.example/](https://b.example/)');
  assert.equal((out.match(/<a /g) ?? []).length, 1);
  assert.match(out, /href="https:\/\/b.example\/"/);
});

test('markdown drops "**Install**:" and "**Checks**:" paragraphs and "What\'s new in x" headings', () => {
  const out = renderMarkdown("## What's new in 0.2.8\n\n- A\n\n**Fixes**\n- B\n\n**Install**: open the pkg.\n\n**Checks**: SHA256SUMS.\n\n**Tip**: hold Cmd.");
  assert.doesNotMatch(out, /What|open the pkg|SHA256SUMS/);
  assert.match(out, /<strong>Fixes<\/strong>/);
  assert.match(out, /<strong>Tip<\/strong>: hold Cmd/);
  // Options turn all of it off (used for the catalog's own install lines).
  assert.match(renderMarkdown('**Install**: x', { dropLabels: [] }), /Install/);
});

test('markdown renders tables and code blocks', () => {
  const out = renderMarkdown('| A | B |\n|---|---|\n| 1 | `2` |\n\n```\n<raw> & stuff\n```');
  assert.match(out, /<th>A<\/th><th>B<\/th>/);
  assert.match(out, /<td>1<\/td><td><code>2<\/code><\/td>/);
  assert.match(out, /<pre><code>&lt;raw&gt; &amp; stuff<\/code><\/pre>/);
});

test('markdown cannot inject HTML or scripts', () => {
  const evil = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '[click](javascript:alert(1))',
    '[x](data:text/html,<script>)',
    '**<b onmouseover=1>**',
    '`</code><script>`',
    '| <script> |\n|---|\n| <img> |',
    '## <svg onload=1>',
    'https://x.com/"onmouseover="alert(1)',
  ].join('\n\n');
  const out = renderMarkdown(evil);
  assert.doesNotMatch(out, /<(script|img|svg|b )/i);
  assert.doesNotMatch(out, /href="(javascript|data):/i);
  assert.doesNotMatch(out, /"onmouseover=/);
});

// ---------- catalog ----------
const goodApp = () => ({
  id: 'demo',
  name: 'Demo',
  tagline: 'A demo.',
  description: ['One.'],
  features: ['Two.'],
  releases: { repo: 'owner/demo-releases' },
  platforms: { macos: { requirements: 'macOS 12+', install: ['Open it.'] } },
});

test('validateApp accepts a good entry', () => {
  assert.equal(validateApp(goodApp()).id, 'demo');
});

test('validateApp reports every problem at once', () => {
  const app = goodApp();
  app.id = 'Bad Id';
  app.releases.repo = 'not a repo';
  app.platforms.symbian = { requirements: 'x' };
  app.screenshots = [{ file: '../etc/passwd' }];
  app.links = [{ label: 'x', url: 'javascript:alert(1)' }];
  const err = assert.throws(() => validateApp(app, 'demo.json'), (e) => {
    for (const bit of ['"id"', 'releases.repo', 'unknown platform "symbian"', 'screenshots[0].file', 'screenshots[0].alt', 'links[0]']) {
      assert.match(e.message, new RegExp(bit.replace(/[[\]]/g, '\\$&')));
    }
    return true;
  });
});

// ---------- releases ----------
const ghRelease = {
  tag_name: 'v1.2.3',
  name: 'Demo 1.2.3',
  published_at: '2026-12-16T12:00:00Z',
  body: 'notes',
  html_url: 'https://github.com/owner/demo-releases/releases/tag/v1.2.3',
  assets: [
    { name: 'Demo-1.2.3.pkg', size: 10, browser_download_url: 'https://github.com/owner/demo-releases/releases/download/v1.2.3/Demo-1.2.3.pkg' },
    { name: 'evil.pkg', size: 1, browser_download_url: 'https://evil.example/evil.pkg' },
    { name: 'other.pkg', size: 1, browser_download_url: 'https://github.com/other/repo/releases/download/v1/other.pkg' },
  ],
};

test('isReleaseDownload accepts only this repo\'s release files, without path tricks', () => {
  const repo = 'owner/demo-releases';
  assert.ok(isReleaseDownload('https://github.com/owner/demo-releases/releases/download/v1/A.pkg', repo));
  assert.ok(isReleaseDownload('https://github.com/Owner/Demo-Releases/releases/download/v1/A.pkg', repo));
  for (const bad of [
    'https://github.com/other/repo/releases/download/v1/A.pkg',
    'https://github.com/owner/demo-releases/releases/download/../../../../evil/x.exe',
    'https://github.com/owner/demo-releases/releases/download/%2e%2e/x',
    'https://github.com/owner/demo-releases/releases/download/v1\\..\\x',
    'http://github.com/owner/demo-releases/releases/download/v1/A.pkg',
    'https://github.com.evil/owner/demo-releases/releases/download/v1/A.pkg',
    undefined,
  ]) assert.equal(isReleaseDownload(bad, repo), false, String(bad));
});

test('normalizeRelease strips v, keeps only this repo\'s download links', () => {
  assert.throws(() => normalizeRelease(ghRelease, {}), /needs the repo/);
  const r = normalizeRelease(ghRelease, { repo: 'owner/demo-releases' });
  assert.equal(r.version, '1.2.3');
  assert.equal(r.assets.length, 1);
  assert.equal(r.assets[0].platform, 'macos');
});

test('fetchLatestRelease sends the token and reports HTTP errors', async () => {
  let seen;
  const ok = async (url, init) => {
    seen = { url, init };
    return { ok: true, json: async () => ghRelease };
  };
  const r = await fetchLatestRelease('owner/demo-releases', { token: 't0k', fetchImpl: ok });
  assert.equal(seen.url, 'https://api.github.com/repos/owner/demo-releases/releases/latest');
  assert.equal(seen.init.headers.Authorization, 'Bearer t0k');
  assert.ok(seen.init.signal instanceof AbortSignal, 'request has a timeout');
  assert.equal(r.tag, 'v1.2.3');

  await assert.rejects(fetchLatestRelease('owner/x', { fetchImpl: async () => ({ ok: false, status: 404 }) }), /404/);
  await assert.rejects(fetchLatestRelease('../../evil', { fetchImpl: ok }), /Not a GitHub repo/);
});

test('markdown stays fast on hostile release notes (no regex backtracking blow-up)', () => {
  const hostile = [
    '# a' + ' '.repeat(30000) + 'x', // heading: was cubic
    '| a |\n' + ' '.repeat(30000) + 'x', // table separator: was quadratic
    '['.repeat(30000), // link: was quadratic
    '** https://a' + '.'.repeat(30000) + '**', // autolink: was quadratic
    'x'.repeat(200000), // longer than GitHub allows
  ];
  for (const input of hostile) {
    const start = performance.now();
    renderMarkdown(input);
    assert.ok(performance.now() - start < 500, `took too long on ${input.slice(0, 20)}…`);
  }
  assert.ok(renderMarkdown('y'.repeat(MAX_NOTES * 2)).length < MAX_NOTES + 100, 'notes are cut at MAX_NOTES');
});

test('markdown headings drop closing hashes but keep a # inside the title', () => {
  assert.equal(renderMarkdown('## Title ##'), '<h3>Title</h3>');
  assert.equal(renderMarkdown('### C# notes'), '<h4>C# notes</h4>');
  assert.equal(renderMarkdown('#nospace'), '<p>#nospace</p>');
});

test('autolinks need a real host name and keep entities whole', () => {
  const out = renderMarkdown('Saved for https://host:1443 and https://example.com/a?b=1&c=2).');
  assert.ok(!out.includes('href="https://host'), out);
  assert.ok(out.includes('<a href="https://example.com/a?b=1&amp;c=2" rel="noopener">https://example.com/a?b=1&amp;c=2</a>).'), out);
});

test('Windows portable zips and <app>-<version>-SHA256SUMS.txt are recognised', () => {
  assert.equal(classify('Wend-1.2.9-SHA256SUMS.txt').platform, 'checksums');
  assert.equal(classify('SHA256SUMS').platform, 'checksums');
  assert.equal(classify('notsha256sums.txt').platform, 'other');
  const zip = classify('Wend-1.2.9-windows-x64-portable.zip');
  assert.deepEqual([zip.platform, zip.kind, zip.arch], ['windows', 'zip', 'x64']);
  assert.ok(zip.order > classify('Wend-1.2.9-windows-x64.msi').order, 'installer comes first');
  assert.equal(classify('Vitals-0.1.5-osx-arm64.zip').platform, 'other', 'only Windows zips are offered');
  assert.equal(classify('twinkle.zip').platform, 'other', '"win" must be a whole word');
});

test('release notes drop file tables and checksum-only code blocks, keep other tables and code', () => {
  const notes = [
    'Intro.',
    '',
    '| File | |',
    '|---|---|',
    '| `App.msi` | Windows installer |',
    '',
    '```',
    `${'a'.repeat(64)}  App.msi`,
    `${'b'.repeat(64)}  App.pkg`,
    '```',
    '',
    '```powershell',
    'Get-FileHash .\\App.msi -Algorithm SHA256',
    '```',
    '',
    '| Setting | Default |',
    '|---|---|',
    '| Theme | Auto |',
  ].join('\n');
  const out = renderMarkdown(notes);
  assert.ok(!out.includes('App.msi</code></td>'), 'file table dropped');
  assert.ok(!out.includes('a'.repeat(64)), 'checksum block dropped');
  assert.ok(out.includes('Get-FileHash'), 'other code kept');
  assert.ok(out.includes('<th>Setting</th>'), 'other tables kept');
});

test('iOS is offered only through TestFlight', () => {
  const app = goodApp();
  app.platforms.ios = { requirements: 'iOS 17' };
  assert.throws(() => validateApp(app, 'demo.json'), /platforms\.ios needs "testflight": true/);
  app.platforms.ios.testflight = 'yes';
  assert.throws(() => validateApp(app, 'demo.json'), /testflight must be true/);
  app.platforms.ios.testflight = true;
  assert.equal(validateApp(app, 'demo.json').id, 'demo');
});

test('Cloudflare _headers carries the page CSP plus frame-ancestors, and the security headers', async () => {
  const { readFile } = await import('node:fs/promises');
  const { CSP } = await import('../src/lib/render.mjs');
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  assert.ok(headers.includes(`Content-Security-Policy: ${CSP}; frame-ancestors 'none'\n`), 'CSP in _headers must match render.mjs');
  for (const h of ['Strict-Transport-Security:', 'X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy:', 'Permissions-Policy:']) {
    assert.ok(headers.includes(h), h);
  }
  assert.match(headers, /https:\/\/:project\.pages\.dev\/\*\n {2}X-Robots-Tag: noindex/);
});

test('the security text names the tested version and date, and claims nothing about newer versions', async () => {
  const { securityText } = await import('../src/lib/render.mjs');
  assert.equal(securityText({ date: '2026-12-26', version: '1.1.10' }),
    'We ran a full security and penetration test of this app on version 1.1.10 (26 Dec 2026). The changes in every new version are reviewed for security before it is published.');
  assert.match(securityText({ date: '2026-12-26' }), /of this app on 26 Dec 2026\. /);
});

test('validateApp refuses a security test without a real date or version', () => {
  for (const bad of [{}, null, { date: '26 Dec 2026' }, { date: '2026-13-40' }, { date: '2026-12-26', version: 'latest' }]) {
    assert.throws(() => validateApp({ ...goodApp(), securityTest: bad }, 'demo.json'), /securityTest\./, JSON.stringify(bad));
  }
  assert.equal(validateApp({ ...goodApp(), securityTest: { date: '2026-12-26', version: '1.0.0' } }).id, 'demo');
});

test('every app in the catalog has its last full security test noted', async () => {
  const { loadCatalog } = await import('../src/lib/catalog.mjs');
  for (const app of await loadCatalog(new URL('../catalog', import.meta.url).pathname)) assert.ok(app.securityTest, app.id);
});

test('groupApps puts apps without a section first, leaves out empty sections and refuses unknown ones', async () => {
  const { groupApps } = await import('../src/lib/catalog.mjs');
  const site = { sections: [{ id: 'tools', title: 'Tools' }, { id: 'fun', title: 'Fun' }, { id: 'none', title: 'None' }] };
  const groups = groupApps(site, [{ id: 'a' }, { id: 'b', section: 'fun' }, { id: 'c' }]);
  assert.deepEqual(groups.map((g) => [g.id, g.apps.map((a) => a.id)]), [['tools', ['a', 'c']], ['fun', ['b']]]);
  assert.throws(() => groupApps(site, [{ id: 'x', section: 'fnu' }]), /unknown section "fnu"/);
});

test('validateApp wants releases.perSystem to be true or left out', () => {
  assert.throws(() => validateApp({ ...goodApp(), releases: { repo: 'o/demo', perSystem: 'yes' } }, 'demo.json'), /perSystem/);
  assert.equal(validateApp({ ...goodApp(), releases: { repo: 'o/demo', perSystem: true } }).id, 'demo');
});

test('validateApp wants howItWorks as a list of lines', () => {
  assert.throws(() => validateApp({ ...goodApp(), howItWorks: 'text' }, 'demo.json'), /"howItWorks" must be a list/);
  assert.equal(validateApp({ ...goodApp(), howItWorks: ['One.'] }).id, 'demo');
});

test('validateApp checks releases.dates, hebrew and demo', () => {
  const bad = (extra, why) => assert.throws(() => validateApp({ ...goodApp(), ...extra }, 'demo.json'), why);
  for (const dates of [{}, { latest: '2026-12-27' }, { '1.0': '27 Dec' }]) bad({ releases: { repo: 'o/demo', dates } }, /releases\.dates/);
  bad({ hebrew: 'text' }, /"hebrew" must be a list/);
  bad({ demo: { file: '../x.webp', still: 'x.webp', alt: 'a' } }, /demo\.file/);
  bad({ demo: { file: 'x.webp', still: 'x.webp' } }, /demo\.alt/);
  const good = { releases: { repo: 'o/demo', dates: { '1.0.0': '2026-12-27' } }, hebrew: ['א'], demo: { file: 'x.webp', still: 'y.webp', alt: 'a' } };
  assert.equal(validateApp({ ...goodApp(), ...good }).id, 'demo');
});

test('normalizeRelease prefers the noted date of a moved release', () => {
  const r = { tag_name: 'v1.2.9', published_at: '2027-01-02T10:00:00Z' };
  assert.equal(normalizeRelease(r, { repo: 'o/a', dates: { '1.2.9': '2026-09-28' } }).publishedAt, '2026-09-28');
  assert.equal(normalizeRelease(r, { repo: 'o/a', dates: { '1.3.2': '2026-12-27' } }).publishedAt, '2027-01-02T10:00:00Z');
});
