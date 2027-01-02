// The downloads behind /get/ (functions/get/[[path]].mjs).

import { groupByPlatform } from './assets.mjs';

/** The site's own address of a file. */
export function downloadPath(app, asset) {
  return `/get/${app.id}/${encodeURIComponent(asset.name)}`;
}

/** downloads.json: for each app its files (name → GitHub address) and the first file of each system. */
export function downloadList(apps) {
  return Object.fromEntries(apps.map((app) => {
    const groups = groupByPlatform(app.release.assets).filter((g) => app.platforms[g.platform]);
    const files = groups.flatMap((g) => g.assets);
    const names = new Set(files.map((f) => f.name));
    if (names.size !== files.length) throw new Error(`${app.id}: two downloads have the same file name`);
    return [app.id, {
      files: Object.fromEntries(files.map((f) => [f.name, f.url])),
      newest: Object.fromEntries(groups.map((g) => [g.platform, g.assets[0].name])),
    }];
  }));
}
