// Loads catalog/<id>.json (one file per app) and site.json, and checks them before anything is rendered,
// so a typo fails the build instead of publishing a broken page.

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { PLATFORMS } from './assets.mjs';

const ID = /^[a-z0-9][a-z0-9-]*$/;
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpg|jpeg|webp|svg)$/;

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isTextList = (v) => Array.isArray(v) && v.length > 0 && v.every(isText);
const isDay = (v) => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function validateApp(app, source = 'entry') {
  const errors = [];
  const need = (ok, msg) => ok || errors.push(`${source}: ${msg}`);

  need(app && typeof app === 'object', 'must be a JSON object');
  if (errors.length) throw new Error(errors.join('\n'));

  need(isText(app.id) && ID.test(app.id), '"id" must be lowercase letters, digits and dashes');
  need(isText(app.name), '"name" is required');
  need(isText(app.tagline) && app.tagline.length <= 120, '"tagline" is required, at most 120 characters');
  need(isTextList(app.description), '"description" must be a list of paragraphs');
  need(isTextList(app.features), '"features" must be a list of lines');
  need(isText(app.releases?.repo) && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(app.releases.repo), '"releases.repo" must be "owner/name"');
  if (app.releases?.perSystem !== undefined) need(app.releases.perSystem === true, '"releases.perSystem" must be true or left out');
  if (app.releases?.dates !== undefined) {
    const dates = Object.entries(app.releases.dates ?? {});
    need(dates.length && dates.every(([v, d]) => /^\d+(\.\d+)+$/.test(v) && isDay(d)), '"releases.dates" must map version numbers to YYYY-MM-DD');
  }
  if (app.hebrew !== undefined) need(isTextList(app.hebrew), '"hebrew" must be a list of paragraphs');
  if (app.demo !== undefined) {
    need(['file', 'still'].every((k) => isText(app.demo?.[k]) && FILE.test(app.demo[k])), 'demo.file and demo.still must be file names in assets/screens');
    need(isText(app.demo?.alt), 'demo.alt is required (describes the animation for screen readers)');
  }
  need(app.platforms && typeof app.platforms === 'object', '"platforms" is required');
  for (const key of Object.keys(app.platforms ?? {})) {
    need(Boolean(PLATFORMS[key]), `unknown platform "${key}" (known: ${Object.keys(PLATFORMS).join(', ')})`);
    need(isText(app.platforms[key]?.requirements), `platforms.${key}.requirements is required`);
    if (app.platforms[key]?.install !== undefined) need(isTextList(app.platforms[key].install), `platforms.${key}.install must be a list of lines`);
    if (app.platforms[key]?.testflight !== undefined) need(app.platforms[key].testflight === true, `platforms.${key}.testflight must be true or left out`);
    need(key !== 'ios' || app.platforms[key]?.testflight === true, 'platforms.ios needs "testflight": true (iOS apps are offered through TestFlight only)');
  }
  for (const [i, s] of (app.screenshots ?? []).entries()) {
    need(isText(s?.file) && FILE.test(s.file), `screenshots[${i}].file must be a file name in assets/screens`);
    need(isText(s?.alt), `screenshots[${i}].alt is required (describes the picture for screen readers)`);
  }
  for (const [i, l] of (app.links ?? []).entries()) {
    need(isText(l?.label) && /^https:\/\//.test(l?.url ?? ''), `links[${i}] needs a label and an https url`);
  }
  if (app.howItWorks !== undefined) need(isTextList(app.howItWorks), '"howItWorks" must be a list of lines');
  if (app.section !== undefined) need(isText(app.section) && ID.test(app.section), '"section" must be the id of a section in site.json');
  if (app.securityTest !== undefined) {
    const { date, version } = app.securityTest ?? {};
    need(isDay(date), 'securityTest.date must be YYYY-MM-DD');
    need(version === undefined || (isText(version) && /^\d+(\.\d+)+$/.test(version)), 'securityTest.version must be a version number or left out');
  }
  if (app.macosArch !== undefined) need(['universal', 'arm64', 'x64'].includes(app.macosArch), '"macosArch" must be universal, arm64 or x64');
  if (errors.length) throw new Error(errors.join('\n'));
  return app;
}

export async function loadCatalog(dir) {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  const apps = [];
  for (const f of files) {
    const app = validateApp(JSON.parse(await readFile(path.join(dir, f), 'utf8')), f);
    if (`${app.id}.json` !== f) throw new Error(`${f}: file name must be "${app.id}.json"`);
    if (!app.hidden) apps.push(app);
  }
  const ids = new Set();
  for (const a of apps) {
    if (ids.has(a.id)) throw new Error(`Two apps use the id "${a.id}"`);
    ids.add(a.id);
  }
  return apps.sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.name.localeCompare(b.name));
}

export async function loadSite(file) {
  const site = JSON.parse(await readFile(file, 'utf8'));
  for (const key of ['title', 'tagline', 'domain', 'owner']) {
    if (!isText(site[key])) throw new Error(`site.json: "${key}" is required`);
  }
  if (!/^[a-z0-9.-]+$/.test(site.domain)) throw new Error('site.json: "domain" must be a bare host name');
  if (!Array.isArray(site.sections) || !site.sections.length || !site.sections.every((s) => ID.test(s?.id ?? '') && isText(s?.title))) {
    throw new Error('site.json: "sections" must be a list of sections with an id and a title');
  }
  return site;
}

/** The home page's sections with their apps, empty ones left out. An app without a section is in the first. */
export function groupApps(site, apps) {
  const ids = site.sections.map((s) => s.id);
  for (const a of apps) if (a.section && !ids.includes(a.section)) throw new Error(`${a.id}: unknown section "${a.section}" (site.json has: ${ids.join(', ')})`);
  return site.sections
    .map((s) => ({ ...s, apps: apps.filter((a) => (a.section ?? ids[0]) === s.id) }))
    .filter((s) => s.apps.length);
}
