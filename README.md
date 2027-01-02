# Apps by Shmilovitz

Source of **https://apps.shmilovitz.com**: one page per app, with the right installer for the visitor's system,
install notes and the latest release notes. Share `https://apps.shmilovitz.com/<app>/` to send someone an app.

## How it works

- `catalog/<id>.json` describes each app (name, tagline, description, features, platforms, install notes, screenshots)
  and names the GitHub repo whose **releases** hold its installers.
- `node src/build.mjs` reads every app's latest release from the GitHub API, sorts the files by system and processor,
  and writes a static site to `dist/`. Visitors never call GitHub's API; downloads are
  passed through from GitHub Releases (`functions/get/`), with a direct GitHub link next to each one.
- GitHub Actions (`.github/workflows/deploy.yml`) tests, builds and deploys to Cloudflare Pages on every push, every
  6 hours, and on demand. A build that can't read a release, or finds a platform with no file, fails and deploys
  nothing, so the live site stays as it was.

- `/feedback/` is a form; a small Cloudflare Pages Function (`functions/api/feedback.mjs`) passes it to the feedback service.

No dependencies: Node 20+ only.

## Commands

```bash
npm test                                  # unit tests
GITHUB_TOKEN=$(gh auth token) npm run dev # build, then preview at http://127.0.0.1:4321
gh workflow run deploy.yml                # rebuild the live site now (e.g. right after an app release)
```

## Add an app

1. Publish its installers as a GitHub release in a **public** repo (file names as in `src/lib/assets.mjs`).
2. Add `catalog/<id>.json` (copy an existing one) and `assets/icons/<id>-256.png` + `<id>-512.png`
   (`sips -s format png -Z 512 <icon-1024.png> --out assets/icons/<id>-512.png`).
3. Optional screenshots in `assets/screens/`, listed in the entry with alt text. Check every picture for work
   systems, real customer data and personal details before adding it.
4. `npm test && npm run dev`, look at the page, commit, push.

## Domain

`apps.shmilovitz.com` is a CNAME to `shmilovitz-apps.pages.dev` at the domain's DNS host (GoDaddy). The
apex `shmilovitz.com` and its email are separate and untouched.
