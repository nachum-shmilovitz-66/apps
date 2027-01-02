// Page templates. Plain functions that return HTML strings; every dynamic value goes through `html` (escaped).

import { html, raw, escape, safeUrl } from './html.mjs';
import { groupByPlatform, formatSize, PLATFORMS } from './assets.mjs';
import { renderMarkdown } from './markdown.mjs';
import { groupApps } from './catalog.mjs';
import { fileLabel, isolate, texts } from './texts.mjs';
import { downloadPath } from './downloads.mjs';
import { IMPACTS, MAX_MESSAGE, TOPICS } from '../../functions/api/feedback.mjs';

// Stroked 24x24 line icons (RDPilot style: stroke 1.7, round caps). No brand logos.
const GLYPHS = {
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  external: 'M14 5h5v5M19 5l-8 8M18 13.5V18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4.5',
  back: 'M14.5 6 8.5 12l6 6',
  shield: 'M12 3.5 5 6v5.5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6zM9 12l2.2 2.2L15.5 10',
  grid: 'M5.5 4.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM14.5 4.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM5.5 13.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM14.5 13.5h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
  check: 'M5 12.5 10 17.5 19 7',
  message: 'M5.5 5h13a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3.5V16h-1A1.5 1.5 0 0 1 4 14.5v-8A1.5 1.5 0 0 1 5.5 5zM8 9h8M8 12h5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4',
  moon: 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z',
  share: 'M12 14.5V4M8 7.5 12 3.5l4 4M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5H16',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.6v.1',
};

export function glyph(name, cls = 'glyph') {
  return raw(
    `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${GLYPHS[name]}"/></svg>`,
  );
}

/** The address of a page in the site's language: Hebrew pages are under /he/. */
function at(site, p) {
  return site.lang === 'he' ? `/he${p}` : p;
}

/** A name or a size inside a Hebrew line. */
function keep(site, text) {
  return site.lang === 'he' ? isolate(text) : text;
}

export function formatDate(iso, lang = 'en') {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: lang === 'he' ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** Says only what was done: the full test's own version and date, never "this version passed" (#35). */
export function securityText({ date, version }, lang = 'en') {
  const t = texts(lang);
  const when = formatDate(date, lang);
  const tested = version
    ? t('We ran a full security and penetration test of this app on version {version} ({date}).', { version, date: when })
    : t('We ran a full security and penetration test of this app on {date}.', { date: when });
  return `${tested} ${t('The changes in every new version are reviewed for security before it is published.')}`;
}

function absolute(site, p) {
  return `https://${site.domain}${p}`;
}

function jsonLd(data) {
  // Inside <script type="application/ld+json">; "<" escaped so no text can close the tag.
  return raw(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
}

export const CSP =
  "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; " +
  "connect-src 'self'; base-uri 'none'; form-action 'self'; manifest-src 'self'";

/**
 * path: the page's English address; the Hebrew one is the same under /he. other: where the language link goes, if not there.
 * share: the name to send with the page's link; pages without it have no Share button.
 */
export function layout(site, { title, description, path, image, body, share, other = path, extraHead = '' }) {
  const t = texts(site.lang);
  const hebrew = site.lang === 'he';
  const url = absolute(site, at(site, path));
  return `<!DOCTYPE html>
${html`<html lang="${hebrew ? 'he' : 'en'}" dir="${hebrew ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${url}">
${other === path ? html`<link rel="alternate" hreflang="en" href="${absolute(site, path)}">
<link rel="alternate" hreflang="he" href="${absolute(site, `/he${path}`)}">
<link rel="alternate" hreflang="x-default" href="${absolute(site, path)}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#F6F5F4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#3E3C3A" media="(prefers-color-scheme: dark)">
<script src="/assets/theme.js?v=${site.buildId}"></script>
<meta property="og:type" content="website">
<meta property="og:locale" content="${hebrew ? 'he_IL' : 'en_US'}">
<meta property="og:site_name" content="${site.title}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${absolute(site, image)}">
<meta name="twitter:card" content="summary">
<link rel="stylesheet" href="/assets/style.css?v=${site.buildId}">
<script src="/assets/site.js?v=${site.buildId}" defer></script>
${raw(extraHead)}
</head>
<body>
<a class="skip" href="#main">${t('Skip to content')}</a>
<header class="topbar">
  <div class="wrap topbar-inner">
    <a class="brand" href="${at(site, '/')}">${glyph('grid', 'brand-glyph')}<span dir="ltr">${site.title}</span></a>
    <div class="tools">
      <span class="share-note" role="status"></span>
      ${hebrew
        ? html`<a class="button" href="${other}" hreflang="en" lang="en">English</a>`
        : html`<a class="button" href="/he${other}" hreflang="he" lang="he">עברית</a>`}
      <button type="button" class="button icon-button" data-theme-switch data-to-dark="${t('Switch to dark mode')}" data-to-light="${t('Switch to light mode')}" hidden>${glyph('moon', 'glyph moon')}${glyph('sun', 'glyph sun')}</button>
      ${share ? html`<button type="button" class="button" data-share="${share}" aria-label="${t('Share this page')}" hidden>${glyph('share')}<span class="share-label">${t('Share')}</span></button>` : ''}
    </div>
  </div>
</header>
<main id="main" class="wrap">
${raw(body)}
</main>
<footer class="footer">
  <div class="wrap footer-inner">
    <span>© ${new Date().getUTCFullYear()} ${site.owner}</span>
    <span class="dot" aria-hidden="true">·</span>
    <span>${t('Installers are stored on GitHub Releases.')}</span>
    <span class="dot" aria-hidden="true">·</span>
    <a href="${at(site, '/feedback/')}">${t('Send feedback')}</a>
    ${site.footerLinks?.length ? html`<span class="dot" aria-hidden="true">·</span>${site.footerLinks.map((l) => html`<a href="${safeUrl(l.url)}" rel="noopener">${l.label}</a> `)}` : ''}
  </div>
</footer>
</body>
</html>`}
`;
}

function platformChips(platforms, t) {
  return html`<ul class="chips" aria-label="${t('Available for')}">${platforms.map(
    (p) => html`<li class="chip">${PLATFORMS[p]?.label ?? p}</li>`,
  )}</ul>`;
}

function appPlatforms(app) {
  return Object.keys(app.platforms).sort((a, b) => PLATFORMS[a].order - PLATFORMS[b].order);
}

/** "Windows: 1.2.9" for each system whose newest download is from an earlier release (see pickRelease). */
function earlierVersions(app) {
  return appPlatforms(app)
    .filter((p) => app.release.earlier?.[p])
    .map((p) => html`<span class="dot" aria-hidden="true">·</span>${PLATFORMS[p].label}: ${app.release.earlier[p].version}`);
}

function appCard(site, app) {
  const t = texts(site.lang);
  return html`
  <li class="app-card" data-platforms="${appPlatforms(app).join(' ')}">
    <a href="${at(site, `/${app.id}/`)}" class="app-card-link">
      <img class="app-icon" src="/assets/icons/${app.id}-256.png" alt="" width="64" height="64">
      <div class="app-card-text">
        <h3 class="app-name">${keep(site, app.name)}</h3>
        <p class="app-tagline">${app.tagline}</p>
        ${platformChips(appPlatforms(app), t)}
        <p class="app-meta">${t('Version {version}', { version: app.release.version })}<span class="dot" aria-hidden="true">·</span>${formatDate(app.release.publishedAt, site.lang)}${earlierVersions(app)}</p>
      </div>
    </a>
  </li>`;
}

export function homePage(site, apps) {
  const t = texts(site.lang);
  const present = [...new Set(apps.flatMap(appPlatforms))].sort((a, b) => PLATFORMS[a].order - PLATFORMS[b].order);
  const body = html`
<section class="hero">
  <h1><bdi>${site.title}</bdi></h1>
  <p class="lead">${site.tagline}</p>
</section>
<div class="filters" role="group" aria-label="${t('Show apps for')}" data-filters hidden>
  <button type="button" class="segment" aria-pressed="true" data-filter="all">${t('All')}</button>
  ${present.map((p) => html`<button type="button" class="segment" aria-pressed="false" data-filter="${p}">${PLATFORMS[p].label}</button>`)}
</div>
${groupApps(site, apps).map((group) => html`
<section class="app-group" id="${group.id}" data-group>
<h2 class="section-title">${group.title}</h2>
<ul class="app-grid">
  ${group.apps.map((app) => appCard(site, app))}
</ul>
</section>`)}
<p class="empty" data-empty hidden>${t('No apps for this system yet.')}</p>
`;
  return layout(site, {
    title: site.title,
    share: site.title,
    description: site.tagline,
    path: '/',
    image: '/og-image.png',
    body: String(body),
  });
}

function downloadRow(site, app, asset) {
  const t = texts(site.lang);
  const label = fileLabel(asset.label, site.lang);
  const size = keep(site, formatSize(asset.size));
  return html`
<li class="row" data-platform="${asset.platform}" data-arch="${asset.arch ?? ''}" data-kind="${asset.kind}" data-label="${label}" data-size="${size}">
  <div class="row-text">
    <span class="row-title">${label}</span>
    <span class="row-sub"><bdi>${asset.name}</bdi>${asset.size ? html`<span class="dot" aria-hidden="true">·</span>${size}` : ''}</span>
  </div>
  <div class="row-links">
    <a class="row-github" href="${safeUrl(asset.url)}" rel="noopener" title="${t('The same file from GitHub')}" aria-label="${t('The same file from GitHub')}: ${asset.name}">${glyph('external')}<span>GitHub</span></a>
    <a class="button" href="${downloadPath(app, asset)}" rel="nofollow">${glyph('download')}<span>${t('Download')}</span></a>
  </div>
</li>`;
}

export function appPage(site, app) {
  const t = texts(site.lang);
  const name = keep(site, app.name);
  const day = (iso) => formatDate(iso, site.lang);
  const r = app.release;
  const groups = groupByPlatform(r.assets).filter((g) => app.platforms[g.platform]);
  const checksums = r.assets.find((a) => a.platform === 'checksums');
  const platforms = appPlatforms(app);
  const notes = renderMarkdown(r.notes);
  const releasesUrl = `https://github.com/${app.releases.repo}/releases`;
  const installs = platforms.filter((p) => app.platforms[p].install?.length);

  const body = html`
<a class="back" href="${at(site, '/')}">${glyph('back')}<span>${t('All apps')}</span></a>
<section class="app-head">
  <img class="app-icon app-icon-large" src="/assets/icons/${app.id}-256.png" alt="${t('{name} icon', { name })}" width="112" height="112">
  <div class="app-head-text">
    <h1>${name}</h1>
    <p class="lead">${app.tagline}</p>
    <p class="app-meta">${t('Version {version}', { version: r.version })}<span class="dot" aria-hidden="true">·</span>${t('Released {date}', { date: day(r.publishedAt) })}${earlierVersions(app)}</p>
    ${platformChips(platforms, t)}
    <div class="primary" data-primary>
      <a class="button prominent" href="#download">${glyph('download')}<span>${texts(site.lang)('Download')}</span></a>
    </div>
  </div>
</section>

${app.demo
    ? html`<picture class="demo"><source media="(prefers-reduced-motion: reduce)" srcset="/assets/screens/${app.demo.still}"><img src="/assets/screens/${app.demo.file}" alt="${app.demo.alt}"></picture>`
    : ''}
<section class="card prose">
  ${app.description.map((p) => html`<p>${p}</p>`)}
  ${app.hebrew ? html`<div class="hebrew" lang="he" dir="rtl">${app.hebrew.map((p) => html`<p>${p}</p>`)}</div>` : ''}
  <h2 class="section-title">${t('Features')}</h2>
  <ul class="features">${app.features.map((f) => html`<li>${glyph('check', 'glyph check')}<span>${f}</span></li>`)}</ul>
</section>

${app.screenshots?.length
    ? html`<section class="shots" aria-label="${t('Screenshots')}">${app.screenshots.map(
        (s) => html`<figure class="shot"><img src="/assets/screens/${s.file}" alt="${s.alt}" loading="lazy"></figure>`,
      )}</section>`
    : ''}

${app.howItWorks
    ? html`
<section id="how" class="section">
  <h2 class="section-title">${t('How it works')}</h2>
  <div class="card prose">
  <ul>${app.howItWorks.map((line) => html`<li>${raw(renderInline(line))}</li>`)}</ul>
  </div>
</section>`
    : ''}

<section id="download" class="section">
  <h2 class="section-title">${t('Download')}</h2>
  ${groups.map(
    (g) => html`
  <div class="group">
    <div class="group-head"><h3>${g.label}</h3><span class="secondary">${app.platforms[g.platform].requirements}${r.earlier?.[g.platform]
      ? html`<span class="dot" aria-hidden="true">·</span>${t('Version {version}', { version: r.earlier[g.platform].version })}, ${day(r.earlier[g.platform].publishedAt)}`
      : ''}</span></div>
    <ul class="card list">${g.assets.map((a) => downloadRow(site, app, a))}</ul>
  </div>`,
  )}
  ${platforms.filter((p) => app.platforms[p].testflight).map(
    (p) => html`
  <div class="group">
    <div class="group-head"><h3>${PLATFORMS[p].label}</h3><span class="secondary">${app.platforms[p].requirements}</span></div>
    <div class="card list"><div class="row testflight">
      <div class="row-text">
        <span class="row-title">${t('In testing on TestFlight')}</span>
        <span class="row-sub">${t('To try {name} on your iPhone or iPad,', { name })} <a href="${feedbackLink(site, app, 'testflight')}">${t('ask the author for a TestFlight invitation')}</a>.</span>
      </div>
    </div></div>
  </div>`,
  )}
  <p class="secondary small links-line">
    ${checksums ? html`<a href="${safeUrl(checksums.url)}" rel="noopener">${glyph('shield')}<span>${t('SHA-256 checksums')}</span></a>` : ''}
    ${platforms.filter((p) => r.earlier?.[p]?.checksums).map(
      (p) => html`<a href="${safeUrl(r.earlier[p].checksums.url)}" rel="noopener">${glyph('shield')}<span>${t('SHA-256 checksums')}, ${PLATFORMS[p].label}</span></a>`,
    )}
    <a href="${safeUrl(releasesUrl)}" rel="noopener">${glyph('external')}<span>${t('All versions on GitHub')}</span></a>
    <a href="${feedbackLink(site, app, 'install')}">${glyph('message')}<span>${t('Problem installing?')}</span></a>
    ${(app.links ?? []).map((l) => html`<a href="${safeUrl(l.url)}" rel="noopener">${glyph('external')}<span>${l.label}</span></a>`)}
  </p>
</section>

${installs.length
    ? html`
<section id="install" class="section">
  <h2 class="section-title">${t('Installing')}</h2>
  <div class="card prose">
  ${installs.map(
    (p) => html`<h3>${PLATFORMS[p].label}</h3><ul>${app.platforms[p].install.map((line) => html`<li>${raw(renderInline(line))}</li>`)}</ul>`,
  )}
  </div>
</section>`
    : ''}

${app.securityTest
    ? html`
<section id="security" class="section">
  <h2 class="section-title">${t('Security')}</h2>
  <div class="card prose">
  <p>${securityText(app.securityTest, site.lang)}</p>
  </div>
</section>`
    : ''}

${notes
    ? html`
<section id="whats-new" class="section">
  <h2 class="section-title">${t("What's new in {version}", { version: r.version })}</h2>
  <div class="card prose notes" lang="en" dir="ltr">${raw(notes)}</div>
</section>`
    : ''}
${jsonLd({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name,
    description: app.tagline,
    softwareVersion: r.version,
    operatingSystem: platforms.map((p) => PLATFORMS[p].label).join(', '),
    applicationCategory: app.category ?? 'UtilitiesApplication',
    url: absolute(site, at(site, `/${app.id}/`)),
    image: absolute(site, `/assets/icons/${app.id}-512.png`),
    downloadUrl: absolute(site, at(site, `/${app.id}/#download`)),
    author: { '@type': 'Person', name: site.owner },
  })}
`;
  return layout(site, {
    title: `${name}: ${app.tagline}`,
    share: app.name,
    description: app.description[0],
    path: `/${app.id}/`,
    image: `/assets/icons/${app.id}-512.png`,
    body: String(body),
  });
}

// Install lines may use **bold** and `code`; render them with the same safe inline Markdown.
function renderInline(line) {
  return renderMarkdown(line, { dropSections: [], skipHeadings: [], dropLabels: [] }).replace(/^<p>|<\/p>$/g, '');
}

function feedbackLink(site, app, topic) {
  return `${at(site, '/feedback/')}?${new URLSearchParams({ app: app.name, topic })}`;
}

export function feedbackPage(site, apps) {
  const t = texts(site.lang);
  const body = html`
<a class="back" href="${at(site, '/')}">${glyph('back')}<span>${t('All apps')}</span></a>
<section class="page-head">
  <h1>${t('Send feedback')}</h1>
  <p class="lead">${t('Trouble installing, a problem, an idea, or a TestFlight invitation: write to the author here.')}</p>
</section>
<form class="card form" method="post" action="/api/feedback${site.lang === 'he' ? '?lang=he' : ''}" data-feedback>
  <div class="field">
    <label for="app">${t('App')}</label>
    <select id="app" name="app">
      <option value="">${t('The site, or no app in particular')}</option>
      ${apps.map((a) => html`<option value="${a.name}">${keep(site, a.name)}</option>`)}
    </select>
  </div>
  <div class="field">
    <label for="topic">${t('About')}</label>
    <select id="topic" name="topic">
      ${Object.entries(TOPICS).map(([value, label]) => html`<option value="${value}">${t(label)}</option>`)}
    </select>
  </div>
  <div class="field">
    <label for="message">${t('Message')}</label>
    <textarea id="message" name="message" rows="7" maxlength="${MAX_MESSAGE}" required></textarea>
  </div>
  <fieldset class="field impact">
    <legend>${t('How bad is it?')} <span class="secondary">${t('(optional)')}</span></legend>
    <div class="choices">
      ${Object.entries(IMPACTS).map(([value, label]) => html`<label class="choice"><input type="radio" name="impact" value="${value}"><span>${t(label)}</span></label>`)}
    </div>
  </fieldset>
  <div class="field">
    <label for="email">${t('Your email')} <span class="secondary">${t('(optional, only for a reply; needed for TestFlight)')}</span></label>
    <input id="email" name="email" type="email" dir="ltr" maxlength="100" autocomplete="email">
  </div>
  <div class="trap" aria-hidden="true">
    <label for="website">${t('Leave this empty')}</label>
    <input id="website" name="website" type="text" tabindex="-1" autocomplete="off">
  </div>
  <button class="button prominent" type="submit">${t('Send')}</button>
  <p class="form-status" role="status" data-status></p>
  <p class="secondary small">${t("Only the author reads this. It holds what you write here and your browser's name and system, and is deleted after 12 months at the latest. Please don't include passwords. A message that can't be sent is saved in this browser, with your email if you gave it, and tried again while this page is open. After 14 days it is no longer sent, and it is deleted the next time you open this page.")}</p>
</form>
<section class="card outbox" data-outbox hidden>
  <h2>${t('Not sent yet')}</h2>
  <ul data-rows></ul>
</section>`;
  return layout(site, { title: `${t('Send feedback')} · ${site.title}`, description: t('Write to the author of {site}.', { site: site.title }), path: '/feedback/', image: '/og-image.png', body: String(body),
    extraHead: `<script src="/assets/feedback.js?v=${escape(site.buildId)}" type="module"></script>` });
}

const NOINDEX = '<meta name="robots" content="noindex">';

export function feedbackSentPage(site) {
  const t = texts(site.lang);
  const body = html`
<section class="empty-state">
  ${glyph('check', 'glyph empty-glyph')}
  <h1>${t('Thank you, it was sent')}</h1>
  <p class="secondary">${t('If you left your email, you may get a reply there.')}</p>
  <a class="button prominent" href="${at(site, '/')}">${t('See all apps')}</a>
</section>`;
  return layout(site, { title: `${t('Feedback sent')} · ${site.title}`, description: site.tagline, path: '/feedback/sent/', image: '/og-image.png', body: String(body), extraHead: NOINDEX });
}

export function feedbackFailedPage(site) {
  const t = texts(site.lang);
  const body = html`
<section class="empty-state">
  ${glyph('info', 'glyph empty-glyph')}
  <h1>${t('Your feedback was not sent')}</h1>
  <p class="secondary">${t('Go back in your browser: your text should still be there. Check the message and the email address, and try again. If it fails again, too many messages may have come in; try later.')}</p>
  <a class="button" href="${at(site, '/feedback/')}">${t('Open the form again')}</a>
</section>`;
  return layout(site, { title: `${t('Feedback not sent')} · ${site.title}`, description: site.tagline, path: '/feedback/failed/', image: '/og-image.png', body: String(body), extraHead: NOINDEX });
}

export function notFoundPage(site) {
  const t = texts(site.lang);
  const body = html`
<section class="empty-state">
  ${glyph('grid', 'glyph empty-glyph')}
  <h1>${t('Page not found')}</h1>
  <p class="secondary">${t('The address may be old, or the app may have moved.')}</p>
  <a class="button prominent" href="${at(site, '/')}">${t('See all apps')}</a>
</section>`;
  return layout(site, { title: `${t('Not found')} · ${site.title}`, description: site.tagline, path: '/404.html', other: '/', image: '/og-image.png', body: String(body) });
}

export function sitemap(site, apps) {
  const pages = ['/', ...apps.map((a) => `/${a.id}/`), '/feedback/'];
  const urls = [...pages, ...pages.map((p) => `/he${p}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escape(absolute(site, u))}</loc></url>`).join('\n')}
</urlset>
`;
}
