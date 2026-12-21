// Turns a release asset's file name into what a visitor needs: which system it is for, which processor,
// and a human label. The rules follow the file names the apps' release scripts produce
// (e.g. RDPilot-0.3.14-Setup-arm64.exe, Strata-0.2.8-linux-x64.rpm, ClaudeCode.VisualStudio-vs2022-2026.vsix).

export const PLATFORMS = {
  macos: { label: 'macOS', order: 1 },
  windows: { label: 'Windows', order: 2 },
  linux: { label: 'Linux', order: 3 },
  android: { label: 'Android', order: 4 },
  ios: { label: 'iOS', order: 5 }, // no downloads: TestFlight invitations only (catalog "testflight": true)
  visualstudio: { label: 'Visual Studio', order: 6 },
};

const ARCH_LABEL = { x64: 'x64 (Intel/AMD)', arm64: 'ARM64', universal: 'Apple silicon and Intel' };

export function archOf(name) {
  const n = name.toLowerCase();
  if (/(^|[-_.])(arm64|aarch64)([-_.]|$)/.test(n)) return 'arm64';
  if (/(^|[-_.])(x64|amd64|x86_64)([-_.]|$)/.test(n)) return 'x64';
  return null;
}

/**
 * @param {string} name asset file name
 * @param {{macosArch?: string}} [options] per-app overrides (a .pkg with no arch in its name is universal unless set)
 * @returns {{platform: string, kind: string, arch: string|null, label: string, order: number}}
 */
export function classify(name, options = {}) {
  const n = String(name).toLowerCase();
  const arch = archOf(n);
  const archLabel = (a) => (a ? ARCH_LABEL[a] : '');

  // SHA256SUMS, SHA256SUMS.txt, App-1.2.9-SHA256SUMS.txt, file.sha256
  if (/(^|[-_.])sha256sums(\.txt)?$/.test(n) || n.endsWith('.sha256')) {
    return { platform: 'checksums', kind: 'checksums', arch: null, label: 'SHA-256 checksums', order: 99 };
  }
  if (n.endsWith('.pkg') || n.endsWith('.dmg')) {
    const a = arch ?? options.macosArch ?? 'universal';
    const kind = n.endsWith('.pkg') ? 'pkg' : 'dmg';
    const label = a === 'arm64' ? 'Apple silicon' : archLabel(a);
    return { platform: 'macos', kind, arch: a, label: `Installer (.${kind}), ${label}`, order: 1 };
  }
  if (n.endsWith('.exe') || n.endsWith('.msi')) {
    const a = arch ?? 'x64';
    const kind = n.endsWith('.msi') ? 'msi' : 'exe';
    return { platform: 'windows', kind, arch: a, label: `Installer, ${archLabel(a)}`, order: a === 'x64' ? 1 : 2 };
  }
  if (n.endsWith('.deb')) {
    return { platform: 'linux', kind: 'deb', arch, label: `.deb (Ubuntu, Debian), ${archLabel(arch)}`, order: 1 };
  }
  if (n.endsWith('.rpm')) {
    return { platform: 'linux', kind: 'rpm', arch, label: `.rpm (Fedora, RHEL, openSUSE), ${archLabel(arch)}`, order: 2 };
  }
  if (n.endsWith('.appimage')) {
    return { platform: 'linux', kind: 'appimage', arch, label: `AppImage (any distribution), ${archLabel(arch)}`, order: 3 };
  }
  if (n.endsWith('.tar.gz') || n.endsWith('.tgz')) {
    return { platform: 'linux', kind: 'tar', arch, label: `.tar.gz (any distribution), ${archLabel(arch)}`, order: 4 };
  }
  if (n.endsWith('.apk')) {
    return { platform: 'android', kind: 'apk', arch: null, label: 'Android app (.apk)', order: 1 };
  }
  if (n.endsWith('.vsix')) {
    const m = n.match(/vs(\d{4})(?:-(\d{4}))?/);
    const label = m ? `Visual Studio ${m[1]}${m[2] ? `–${m[2]}` : ''}` : 'Visual Studio extension';
    // Newest Visual Studio first.
    return { platform: 'visualstudio', kind: 'vsix', arch: null, label, order: m ? 3000 - Number(m[1]) : 9999 };
  }
  // A Windows build that runs without installing (Wend-1.2.9-windows-x64-portable.zip). Zips for other systems
  // aren't offered: macOS and Linux have installers.
  if (n.endsWith('.zip') && /(^|[-_.])(windows|win|win64)([-_.]|$)/.test(n)) {
    const a = arch ?? 'x64';
    return { platform: 'windows', kind: 'zip', arch: a, label: `Portable (.zip, nothing to install), ${archLabel(a)}`, order: 3 };
  }
  return { platform: 'other', kind: 'other', arch, label: name, order: 999 };
}

const archRank = (a) => ({ universal: 0, x64: 1, arm64: 2 })[a] ?? 3;

/** Groups classified assets by platform, in platform order, each group sorted for display. */
export function groupByPlatform(assets) {
  const groups = new Map();
  for (const a of assets) {
    if (!PLATFORMS[a.platform]) continue;
    if (!groups.has(a.platform)) groups.set(a.platform, []);
    groups.get(a.platform).push(a);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => PLATFORMS[a].order - PLATFORMS[b].order)
    .map(([platform, list]) => ({
      platform,
      label: PLATFORMS[platform].label,
      // x64 before ARM64 within one kind: most visitors are on x64.
      assets: list.sort((x, y) => x.order - y.order || archRank(x.arch) - archRank(y.arch) || x.name.localeCompare(y.name)),
    }));
}

export function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = bytes;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}
