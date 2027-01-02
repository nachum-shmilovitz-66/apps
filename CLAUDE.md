# Apps by Shmilovitz (apps.shmilovitz.com)

Static download site for all of the user's apps. Plain Node (20+, no npm dependencies) generates HTML from
`catalog/*.json` plus each app's latest GitHub release, and GitHub Actions deploys it to Cloudflare Pages.
Current version: **1.13.0** (in `package.json`). First web app of the user; its lessons are in
`~/claude/wisdom/web-app-handover.md`.

## Rules
- **Every feature, fix and step gets a GitHub issue** in `nachum-shmilovitz-66/apps`, closed by its commit.
- **Design: RDPilot's** (warm grays, system blue, stroked 24px icons, 8px cards), as CSS tokens in
  `src/static/style.css`. Never a hex color outside the token blocks at its top. Light and dark both.
- **Public repo, public site.** Nothing from work may appear here: no employer names, internal hosts, Jira IDs,
  real customer data, screenshots of work systems. Check every screenshot before adding it.
- **All text from catalog entries and release notes is escaped** (`src/lib/html.mjs`, `src/lib/markdown.mjs`).
  Never build HTML by string concatenation outside those, and never add a `raw()` around outside text.
- Links: https only (`safeUrl`). Downloads only from `https://github.com/<owner>/<repo>/releases/download/`.
- No inline scripts or styles: the page CSP (`render.mjs`) is `script-src 'self'; style-src 'self'`.
- No analytics, cookies or third-party requests (so no consent banner is needed).
- The site must work with JavaScript off; `site.js` only enhances (picks the download for the visitor's system,
  home filter).
- Version: patch for fixes, minor for features, as in `~/.claude/CLAUDE.md`. Tag `vX.Y.Z` on release.

## Commands
- `npm test` — unit tests (node:test). Coverage: `node --test --experimental-test-coverage test/*.test.mjs` (pass files: Node 22 rejects a folder).
- `GITHUB_TOKEN=$(gh auth token) npm run dev` — build and preview at http://127.0.0.1:4321.
- `gh workflow run deploy.yml -R nachum-shmilovitz-66/apps` — redeploy now (pulls the newest releases).
- Icons: `sips -s format png -Z 512 <src> --out assets/icons/<id>-512.png` (and `-Z 256` for `-256.png`).
  SVG to PNG on macOS without extra tools: `qlmanage -t -s 512 -o <dir> file.svg`.

## Layout
- `site.json` — title, tagline, domain, owner, footer links.
- `catalog/<id>.json` — one app each; validated by `src/lib/catalog.mjs` (the build fails on mistakes).
- `sections` in `site.json` are the home page's sections, in order; `section` in a catalog entry picks one (none: the first).
- `howItWorks` in a catalog entry: lines for a How it works section above Download, with the same **bold** and `code` as install lines.
- `securityTest` in a catalog entry (#35): date and version of the last **full** security and penetration test, copied from
  `~/.claude/security/full-tests.json`. Change it only after such a test. The page must never say that a newer version passed one.
- `releases.perSystem: true` in a catalog entry: for an app released for one system at a time (Wend). Each system gets the
  newest release that has its files, and the page names the older version. Without it, a latest release that lacks a
  system's files is passed over for the newest one that has them all.
- `releases.dates` in a catalog entry: version → real release date, for releases moved to another repo later (GitHub shows
  the day of the move). Wend's were moved on 2027-01-02, when its code became private; new versions need no entry.
- `demo` (an animated WebP and a still one for visitors who reduce motion) and `hebrew` (paragraphs shown right to left) in a
  catalog entry: shown above and inside the description. Wend's demo is drawn by `design/wend-demo/make.py`.
- Share button (top bar, home and app pages; `share` in `layout`): sends the canonical address through the system's share window
  on touch devices and copies it elsewhere. Hidden without JavaScript.
- Two languages: English at `/`, Hebrew (right to left) at `/he/`, the same pages and templates. The pages' own texts are in
  `src/lib/texts.mjs`, each app's in `catalog/he/<id>.json`, the scripts' in `site.js` and `feedback.js`. **Change the Hebrew
  together with the English:** a missing text fails the build, a changed one doesn't. Visitors are never redirected by language.
- Light and dark: `src/static/theme.js` (in the head, before the styles). No choice means the system's; the choice is kept in the
  browser only. The dark tokens are in `style.css` twice; a test keeps them equal.
- Downloads: the buttons use `/get/<app>/<file>` (`functions/get/[[path]].mjs`), which passes the file through from GitHub; the
  link next to each button goes to GitHub itself. `/get/<app>/mac`, `/windows`, `/linux`, `/android`, `/vs` lead to the newest
  file. Only what the build lists in `downloads.json` is served. Checksums stay direct GitHub links, so they come from another
  place than the file. Each download counts as one or two of the 100,000 free function requests a day; GitHub links don't.
- `src/build.mjs` — the build; `src/lib/` — assets (file name → platform/arch), releases (GitHub API),
  markdown (safe subset), render (templates), html (escaping).
- `functions/api/feedback.mjs` — the one server function; `wrangler.toml` — its bindings; `migrations/` — its database.
- `src/static/` — `style.css`, `site.js` (copied to `/assets/`). `public/` — copied to the site root.
- `assets/icons/`, `assets/screens/` — committed images. `design/` — source SVGs.

## Gotchas found so far
- RDPilot's and Inkpad++'s `.pkg` names carry no architecture, but both are Apple silicon only: their entries set
  `"macosArch": "arm64"`. RDPilot's own release notes wrongly say "Apple silicon and Intel" (fix in RDPilot's
  `scripts/release.sh`).
- Inkpad++'s .pkg is signed but not notarized; its install note says how to open it anyway.
- Release notes are hostile input: every regex in `markdown.mjs` must stay linear (no two adjacent quantifiers that
  can match the same characters), and notes are cut at `MAX_NOTES`. A backtracking regex once let a 7 KB heading stall
  the build past its timeout (#16); the timing test in `test/lib.test.mjs` guards it.
- iOS apps are TestFlight-only: a catalog `ios` platform must set `"testflight": true`; it needs no download and the page
  says to ask the author for an invitation (a link to `/feedback/`). Never put an email or other contact details on the site.
- The CSP is sent twice: as a header (`public/_headers`) and as a `<meta>` tag. Change both together.

## GitHub settings (security test, 2026-12-20, #19)
- Secret scanning and push protection are on: a push containing something that looks like a token is refused.
- Actions must pin every action by full commit SHA (`sha_pinning_required`); a `@v4` tag fails the run.
- Ruleset "Protect main": no force-push and no deletion of `main`. Normal pushes still deploy.
- Immutable releases are on for claude-code-visualstudio, conduit-releases, rdpilot-releases, sticker-search and
  strata-releases: a release must be published with all its files (one `gh release create` with every file, or
  `--draft`, upload, then publish). Not yet for vitals-releases and inkpad-plus-plus, whose releases add files after
  publishing (#20).

## Feedback (#30)
- `/feedback/` posts to the Pages Function `/api/feedback`, which passes the report to the Worker `app-feedback` (Beacon repo,
  `docs/cloud.md`) over the service binding `FEEDBACK`. Beacon shows it as the app "Apps site". No JavaScript needed: the
  function answers with a redirect to `/feedback/sent/` or `/feedback/failed/`.
- It must send the visitor's `CF-Connecting-IP` (the service's limit of 10 an hour is per address) and no `Origin` (refused).
- Limits here: same origin only, 64 KB, 5000 characters, a trap field, and 100 reports a day for the whole site, counted in
  D1 `apps-site` (a number per day, no visitor data), so spam can't use up the service's daily limit for every app.
- With JavaScript, `src/static/feedback.js` sends the form and gets JSON (`Accept: application/json`). A report that can't be
  sent is kept in `localStorage` and tried again while `/feedback/` is open, by the rules in Beacon's `docs/cloud.md`,
  "Sending later" (#32). The report's `id` stays the same on every try. `ok: false` without `retry` is final: a new refusal
  that passes must say `retry: true`.
- "How bad is it?" is sent as `impact`, only for the topics in `WITH_IMPACT`; `style.css` hides it for the others: change both.
- Every test send lands in the user's real list in Beacon: use the unit tests, and send live only when it can't be avoided.
- The secret `FEEDBACK_KEY` is set in the Pages project (production and preview), not in the repo.
- `_routes.json` (written by the build) runs the functions for `/api/feedback` and `/get/*` only. `npm run dev` doesn't run it: test on a
  preview with `wrangler pages deploy dist --branch feedback-test`. A send there is a real report in Beacon, and the function
  needs some seconds after a deploy before it answers.
- A new migration: `CI=1 wrangler d1 migrations apply apps-site --remote`.

## Cloudflare Pages (hosting, #29)
- Project `shmilovitz-apps` (https://shmilovitz-apps.pages.dev), on the account wrangler is signed in to on this Mac.
  Deploy from the Mac: `GITHUB_TOKEN=$(gh auth token) npm run deploy:cloudflare` (tests, build, `wrangler pages deploy`).
- `public/_headers` sends the real headers (CSP with frame-ancestors, HSTS, nosniff, X-Frame-Options, Referrer-Policy,
  Permissions-Policy, COOP/CORP) and noindex on *.pages.dev; a test keeps its CSP equal to `render.mjs`'s `CSP`.
- Cloudflare redirects `/404.html` to `/404` (308) and serves that page, with status 404, for missing paths.
- Live since 2026-12-22: the GoDaddy CNAME `apps` points to `shmilovitz-apps.pages.dev`; Let's Encrypt certificate via
  Cloudflare. The workflow's `cloudflare` job deploys on every run (push, 6-hourly, by hand).
- Repo secrets: `CLOUDFLARE_API_TOKEN` (only "Cloudflare Pages: Edit", **expires 2027-12-22**; the user replaces it
  with `gh secret set`) and `CLOUDFLARE_ACCOUNT_ID`.
- GitHub Pages hosted the site until 2026-12-22 and is off. Keep the TXT `_github-pages-challenge-nachum-shmilovitz-66` at
  GoDaddy: it stops other GitHub users from claiming names under shmilovitz.com.

## Repos
- Source + site: https://github.com/nachum-shmilovitz-66/apps (public; hosting no longer needs it to be).
- App release repos: see `releases.repo` in each `catalog/*.json`.
