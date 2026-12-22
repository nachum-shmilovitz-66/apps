# Apps by Shmilovitz (apps.shmilovitz.com)

Static download site for all of the user's apps. Plain Node (20+, no npm dependencies) generates HTML from
`catalog/*.json` plus each app's latest GitHub release, and GitHub Actions deploys it to GitHub Pages.
Current version: **1.2.0** (in `package.json`). First web app of the user; its lessons are in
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
- `src/build.mjs` — the build; `src/lib/` — assets (file name → platform/arch), releases (GitHub API),
  markdown (safe subset), render (templates), html (escaping).
- `src/static/` — `style.css`, `site.js` (copied to `/assets/`). `public/` — copied to the site root.
- `assets/icons/`, `assets/screens/` — committed images. `design/` — source SVGs.

## Gotchas found so far
- RDPilot's and Inkpad++'s `.pkg` names carry no architecture, but both are Apple silicon only: their entries set
  `"macosArch": "arm64"`. RDPilot's own release notes wrongly say "Apple silicon and Intel" (fix in RDPilot's
  `scripts/release.sh`).
- Inkpad++'s .pkg is signed but not notarized; its install note says how to open it anyway.
- GitHub Pages ignores a `CNAME` file in an Actions-deployed artifact: the custom domain is set in the repo's
  Pages settings (`gh api -X PUT repos/nachum-shmilovitz-66/apps/pages -f cname=apps.shmilovitz.com`).
  `dist/CNAME` is written anyway, harmlessly.
- Release notes are hostile input: every regex in `markdown.mjs` must stay linear (no two adjacent quantifiers that
  can match the same characters), and notes are cut at `MAX_NOTES`. A backtracking regex once let a 7 KB heading stall
  the build past its timeout (#16); the timing test in `test/lib.test.mjs` guards it.
- iOS apps are TestFlight-only: a catalog `ios` platform must set `"testflight": true`; it needs no download and the page
  says to ask the author for an invitation. Never put an email or other contact details on the site.
- GitHub Pages can't send HTTP headers; the CSP is a `<meta>` tag, which can't express `frame-ancestors`.

## GitHub settings (security test, 2026-12-20, #19)
- Secret scanning and push protection are on: a push containing something that looks like a token is refused.
- Actions must pin every action by full commit SHA (`sha_pinning_required`); a `@v4` tag fails the run.
- Ruleset "Protect main": no force-push and no deletion of `main`. Normal pushes still deploy.
- Immutable releases are on for claude-code-visualstudio, conduit-releases, rdpilot-releases, sticker-search and
  strata-releases: a release must be published with all its files (one `gh release create` with every file, or
  `--draft`, upload, then publish). Not yet for vitals-releases and inkpad-plus-plus, whose releases add files after
  publishing (#20).
- Domain (#10, done 2026-12-21): GoDaddy DNS has `CNAME apps -> nachum-shmilovitz-66.github.io` and the TXT
  `_github-pages-challenge-nachum-shmilovitz-66`; shmilovitz.com is a verified Pages domain; HTTPS is enforced
  (Let's Encrypt, renewed by GitHub). If the certificate ever sticks at none, remove the custom domain and add it back.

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
- GitHub Pages is still deployed as the way back, until the user agrees to turn it off. Keep the GitHub verification
  TXT record either way.

## Repos
- Source + site: https://github.com/nachum-shmilovitz-66/apps (public: GitHub Pages on a free plan needs it).
- App release repos: see `releases.repo` in each `catalog/*.json`.
