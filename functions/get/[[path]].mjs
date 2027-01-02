// GET /get/<app>/<file>: an app's installer, from this site's own address. The file stays on GitHub Releases and is passed
// through as it arrives; nothing is stored here. /get/<app>/<system> leads to the newest file for that system.
// Only the files in downloads.json can be asked for. The build writes it from the same releases as the pages, so an address
// never decides where the request goes. If GitHub doesn't answer well, the visitor is sent to GitHub's own link.

const PASS_ON = ['Content-Length', 'Content-Range', 'Accept-Ranges', 'ETag', 'Last-Modified'];
const ASK_WITH = ['Range', 'If-Range', 'If-None-Match', 'If-Modified-Since'];
const GOOD = [200, 206, 304, 416];
const SYSTEMS = { mac: 'macos', win: 'windows', vs: 'visualstudio' };
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' };

const go = (location) => new Response(null, { status: 302, headers: { ...HEADERS, 'Cache-Control': 'no-store', Location: location } });

export async function onRequest({ request, env }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET, HEAD' } });
  }
  const url = new URL(request.url);
  const list = await (await env.ASSETS.fetch(new URL('/downloads.json', url))).json();
  let parts;
  try {
    parts = url.pathname.split('/').slice(2).filter(Boolean).map(decodeURIComponent);
  } catch { parts = []; } // a broken %-code
  const [id, wanted = ''] = parts;
  const app = parts.length <= 2 && Object.hasOwn(list, id ?? '') ? list[id] : null;
  if (!app) return env.ASSETS.fetch(new URL('/404', url)).then((page) => new Response(page.body, { status: 404, headers: page.headers }));

  const system = SYSTEMS[wanted.toLowerCase()] ?? wanted.toLowerCase();
  if (Object.hasOwn(app.newest, system)) return go(`/get/${id}/${encodeURIComponent(app.newest[system])}`);
  // An older version's file, or a mistyped name: the app's page has the current ones.
  if (!Object.hasOwn(app.files, wanted)) return go(`/${id}/#download`);

  const source = app.files[wanted];
  let answer;
  try {
    const headers = new Headers({ 'Accept-Encoding': 'identity' });
    for (const name of ASK_WITH) if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    answer = await fetch(source, { method: request.method, headers, redirect: 'follow' });
  } catch { /* no connection */ }
  if (!answer || !GOOD.includes(answer.status)) {
    await answer?.body?.cancel();
    return go(source);
  }
  const headers = new Headers({
    ...HEADERS,
    'Content-Type': wanted.endsWith('.apk') ? 'application/vnd.android.package-archive' : 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${wanted.replace(/[^\w.+ -]/g, '_')}"`,
    'Cache-Control': 'no-cache',
  });
  for (const name of PASS_ON) if (answer.headers.has(name)) headers.set(name, answer.headers.get(name));
  return new Response(answer.body, { status: answer.status, headers });
}
