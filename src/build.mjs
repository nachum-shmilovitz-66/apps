#!/usr/bin/env node
// Builds the static site into dist/: reads site.json and catalog/*.json, fetches each app's latest GitHub release,
// renders every page, copies the assets. Fails (and so deploys nothing) if any app's release can't be read or is
// missing installers for a platform its entry promises.
//
//   node src/build.mjs                 # GITHUB_TOKEN is used when set (CI); unauthenticated works for a local run
//   node src/build.mjs --out /tmp/x    # another output folder

import { downloadList } from './lib/downloads.mjs';
import { mkdir, rm, writeFile, cp, access } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadCatalog, loadSite, inHebrew, siteInHebrew } from './lib/catalog.mjs';
import { fetchLatestRelease, fetchRecentReleases } from './lib/releases.mjs';
import { homePage, appPage, notFoundPage, sitemap, feedbackPage, feedbackSentPage, feedbackFailedPage } from './lib/render.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function checkRelease(app, release = app.release) {
  const problems = [];
  for (const platform of Object.keys(app.platforms)) {
    if (app.platforms[platform].testflight) continue; // offered by invitation, no download
    if (!release.assets.some((a) => a.platform === platform)) {
      problems.push(`${app.id}: release ${release.tag} of ${app.releases.repo} has no ${platform} download`);
    }
  }
  return problems;
}

// The latest release, or, when it lacks a download a platform of the app promises (a release published before all
// its files were built), the newest earlier release that has them all. Fails only when none of the last thirty does.
export async function pickRelease(app, options) {
  const opts = { ...options, macosArch: app.macosArch, dates: app.releases.dates };
  const latest = await fetchLatestRelease(app.releases.repo, opts);
  if (!checkRelease(app, latest).length) return latest;
  const recent = await fetchRecentReleases(app.releases.repo, opts);
  const perSystem = app.releases.perSystem && fillFromEarlier(app, latest, recent);
  if (perSystem) return perSystem;
  const complete = recent.find((r) => !checkRelease(app, r).length);
  if (!complete) throw new Error(checkRelease(app, latest).join('\n'));
  console.warn(`${app.id}: ${latest.tag} is missing downloads (${checkRelease(app, latest).join('; ')}); showing ${complete.tag}`);
  return complete;
}

// For an app that is released for one system at a time ("perSystem"): the latest release, plus the downloads of the
// newest earlier release for each system it leaves out. `earlier` says which version each of those systems gets.
// Null when a system has no download in any of them, or the latest has none at all.
function fillFromEarlier(app, latest, recent) {
  const has = (r, platform) => r.assets.some((a) => a.platform === platform);
  const wanted = Object.keys(app.platforms).filter((p) => !app.platforms[p].testflight);
  if (!wanted.some((p) => has(latest, p))) return null;
  const release = { ...latest, assets: [...latest.assets], earlier: {} };
  for (const platform of wanted.filter((p) => !has(latest, p))) {
    const from = recent.find((r) => has(r, platform));
    if (!from) return null;
    release.assets.push(...from.assets.filter((a) => a.platform === platform));
    release.earlier[platform] = { version: from.version, publishedAt: from.publishedAt, checksums: from.assets.find((a) => a.platform === 'checksums') };
  }
  return release;
}

/** The build empties its output folder; refuse one that holds the repo, the home folder or the disk root. */
// The output folder is deleted before each build, so only a folder that is safe to lose is accepted: inside the
// repo only dist/; elsewhere one that doesn't exist yet, is empty, or holds an earlier build (has .nojekyll).
export function checkOutDir(out) {
  const abs = path.resolve(out);
  const refuse = (why) => {
    throw new Error(`Refusing to build into ${abs}: it would be emptied first (${why})`);
  };
  const rel = path.relative(root, abs);
  const insideRepo = !rel.startsWith('..') && !path.isAbsolute(rel);
  if (abs === path.parse(abs).root || abs === os.homedir()) refuse('system folder');
  if (!path.relative(abs, root).startsWith('..')) refuse('it holds the repo');
  if (insideRepo && rel !== 'dist') refuse('inside the repo only dist/ is allowed');
  if (!insideRepo && existsSync(abs)) {
    const entries = readdirSync(abs);
    if (entries.length && !entries.includes('.nojekyll')) refuse('not empty and not an earlier build');
  }
  return abs;
}

export async function build({ out = path.join(root, 'dist'), token = process.env.GITHUB_TOKEN, fetchImpl } = {}) {
  out = checkOutDir(out);
  const site = await loadSite(path.join(root, 'site.json'));
  site.buildId = (process.env.GITHUB_SHA ?? Date.now().toString(36)).slice(0, 10);
  const apps = await loadCatalog(path.join(root, 'catalog'));

  for (const app of apps) {
    for (const size of [256, 512]) {
      const icon = path.join(root, 'assets', 'icons', `${app.id}-${size}.png`);
      await access(icon).catch(() => {
        throw new Error(`${app.id}: missing ${path.relative(root, icon)}`);
      });
    }
    const pictures = [...(app.screenshots ?? []).map((s) => s.file), ...(app.demo ? [app.demo.file, app.demo.still] : [])];
    for (const file of pictures) {
      await access(path.join(root, 'assets', 'screens', file)).catch(() => {
        throw new Error(`${app.id}: missing assets/screens/${file}`);
      });
    }
  }

  const picked = await Promise.allSettled(apps.map((app) => pickRelease(app, { token, fetchImpl })));
  const problems = picked.filter((p) => p.status === 'rejected').map((p) => p.reason?.message ?? String(p.reason));
  if (problems.length) throw new Error(problems.join('\n'));
  apps.forEach((app, i) => (app.release = picked[i].value));

  await rm(out, { recursive: true, force: true });
  await mkdir(path.join(out, 'assets'), { recursive: true });
  await cp(path.join(root, 'public'), out, { recursive: true });
  await cp(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });
  await cp(path.join(root, 'src', 'static'), path.join(out, 'assets'), { recursive: true });

  const writePage = async (file, page) => {
    await mkdir(path.dirname(path.join(out, file)), { recursive: true });
    await writeFile(path.join(out, file), page);
  };
  for (const [dir, s, list] of [['', site, apps], ['he/', siteInHebrew(site), apps.map(inHebrew)]]) {
    await writePage(`${dir}index.html`, homePage(s, list));
    await writePage(`${dir}404.html`, notFoundPage(s));
    for (const app of list) await writePage(`${dir}${app.id}/index.html`, appPage(s, app));
    await writePage(`${dir}feedback/index.html`, feedbackPage(s, list));
    await writePage(`${dir}feedback/sent/index.html`, feedbackSentPage(s));
    await writePage(`${dir}feedback/failed/index.html`, feedbackFailedPage(s));
  }
  await writeFile(path.join(out, 'downloads.json'), JSON.stringify(downloadList(apps)));
  // Only these paths run a function; every page and file stays a free static request.
  await writeFile(path.join(out, '_routes.json'), '{"version":1,"include":["/api/feedback","/get/*"],"exclude":[]}\n');
  await writeFile(path.join(out, 'sitemap.xml'), sitemap(site, apps));
  await writeFile(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /get/\nSitemap: https://${site.domain}/sitemap.xml\n`);
  await writeFile(path.join(out, 'CNAME'), `${site.domain}\n`);
  await writeFile(path.join(out, '.nojekyll'), '');

  return { site, apps };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outFlag = process.argv.indexOf('--out');
  const out = outFlag > 0 ? path.resolve(process.argv[outFlag + 1]) : undefined;
  build({ out })
    .then(({ apps }) => {
      for (const a of apps) {
        const earlier = Object.entries(a.release.earlier ?? {}).map(([p, e]) => `, ${p} ${e.version}`).join('');
        console.log(`${a.name.padEnd(22)} ${a.release.version.padEnd(10)} ${a.release.assets.length} files${earlier}`);
      };
      console.log(`Built ${apps.length} apps into ${out ?? 'dist/'}`);
    })
    .catch((err) => {
      console.error(`Build failed:\n${err.message}`);
      process.exit(1);
    });
}
