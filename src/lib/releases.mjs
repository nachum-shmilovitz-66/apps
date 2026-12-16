// Reads each app's latest release from GitHub at build time, so visitors never call the GitHub API themselves
// (no rate limit, no tracking, page works with JavaScript off).

import { classify } from './assets.mjs';

const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const DOWNLOAD_HOST = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/releases\/download\//;

export function normalizeRelease(release, options = {}) {
  if (!release || typeof release !== 'object') throw new Error('Empty release');
  const tag = String(release.tag_name ?? '');
  const assets = (release.assets ?? [])
    .filter((a) => DOWNLOAD_HOST.test(a.browser_download_url ?? ''))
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
    publishedAt: release.published_at ?? null,
    notes: String(release.body ?? ''),
    url: String(release.html_url ?? ''),
    assets,
  };
}

/**
 * @param {string} repo "owner/name" of the repo whose releases hold the installers
 * @param {{token?: string, fetchImpl?: typeof fetch, macosArch?: string}} [options]
 */
export async function fetchLatestRelease(repo, options = {}) {
  if (!REPO.test(repo)) throw new Error(`Not a GitHub repo name: ${repo}`);
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'apps-site-build',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, { headers });
  if (!res.ok) throw new Error(`${repo}: GitHub answered ${res.status} for the latest release`);
  return normalizeRelease(await res.json(), options);
}
