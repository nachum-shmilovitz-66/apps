// Reads each app's latest release from GitHub at build time, so visitors never call the GitHub API themselves
// (no rate limit, no tracking, page works with JavaScript off).

import { classify } from './assets.mjs';

const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

/** True only for a download from this repo's own releases, with no path tricks ("..", "%2e", "\\"). */
export function isReleaseDownload(url, repo) {
  const u = String(url ?? '');
  const prefix = `https://github.com/${repo}/releases/download/`.toLowerCase();
  return u.toLowerCase().startsWith(prefix) && !/\.\.|%2e|%2f|%5c|\\|\s/i.test(u.slice(prefix.length));
}

/** @param {{repo: string, macosArch?: string, dates?: Record<string, string>}} options repo is the one the release was read from;
 *   dates: version → its real release date, for releases that were moved to another repo later */
export function normalizeRelease(release, options) {
  if (!release || typeof release !== 'object') throw new Error('Empty release');
  if (!REPO.test(options?.repo ?? '')) throw new Error('normalizeRelease needs the repo the release came from');
  const tag = String(release.tag_name ?? '');
  const assets = (release.assets ?? [])
    .filter((a) => isReleaseDownload(a.browser_download_url, options.repo))
    .map((a) => ({
      name: String(a.name),
      size: Number(a.size) || 0,
      url: a.browser_download_url,
      ...classify(a.name, options),
    }));
  return {
    tag,
    version: tag.replace(/^v/i, ''),
    title: String(release.name ?? tag),
    publishedAt: options.dates?.[tag.replace(/^v/i, '')] ?? release.published_at ?? null,
    notes: String(release.body ?? ''),
    url: String(release.html_url ?? ''),
    assets,
  };
}

/**
 * @param {string} repo "owner/name" of the repo whose releases hold the installers
 * @param {{token?: string, fetchImpl?: typeof fetch, macosArch?: string}} [options]
 */
async function getJson(repo, what, options) {
  if (!REPO.test(repo)) throw new Error(`Not a GitHub repo name: ${repo}`);
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'apps-site-build',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetchImpl(`https://api.github.com/repos/${repo}/${what}`, {
    headers,
    signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
  });
  if (!res.ok) throw new Error(`${repo}: GitHub answered ${res.status} for ${what}`);
  return res.json();
}

export async function fetchLatestRelease(repo, options = {}) {
  return normalizeRelease(await getJson(repo, 'releases/latest', options), { ...options, repo });
}

/** The newest published releases, newest first (drafts and pre-releases left out). */
export async function fetchRecentReleases(repo, options = {}) {
  const list = await getJson(repo, 'releases?per_page=30', options);
  if (!Array.isArray(list)) throw new Error(`${repo}: GitHub's release list is not a list`);
  return list
    .filter((r) => r && !r.draft && !r.prerelease)
    .map((r) => normalizeRelease(r, { ...options, repo }))
    .sort((a, b) => String(b.publishedAt ?? "").localeCompare(String(a.publishedAt ?? "")));
}
