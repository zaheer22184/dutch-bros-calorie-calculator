# Dutch Bros Calorie Calculator

Static site + expert admin dashboard, with GitHub as the source of truth and
Cloudflare Pages auto-deploying on every push.

**Live site:** https://dutchbroscaloriecalculators.com
**Admin:** https://dutchbroscaloriecalculators.com/admin/

## How it works

- Content lives in `content/*.json` — one file per page (SEO, headings,
  sections, tables, FAQ, and the homepage calculator drink data).
- `node build.js` (zero dependencies) generates the public site into `dist/`:
  the 7 HTML pages, `sitemap.xml`, `robots.txt`, plus the static
  `og-image.jpg` and `404.html`, and copies the admin app to `dist/admin/`.
- The admin dashboard (`admin/`) is a static app served at `/admin/`. It
  talks to Cloudflare Pages Functions under `/api/*`, which read and commit
  the content JSONs in GitHub. Every save commits to GitHub, and Pages
  rebuilds + deploys automatically — usually under a minute.
- Public pages get **zero extra JavaScript or CSS** from the admin. The admin
  code lives only under `/admin/` and is never linked from a public page.

## Setup (exact steps)

### 1. Create the GitHub repo
1. On GitHub, create a new **private** repository (any name, e.g.
   `dutch-bros-calorie-calculator`).
2. Push this folder to it:
   ```sh
   git init
   git add .
   git commit -m "Dutch Bros calorie calculator: site + admin dashboard"
   git branch -M main
   git remote add origin https://github.com/<owner>/<repo>.git
   git push -u origin main
   ```
   (If you push from a machine where `gh` is signed in, `gh repo create`
   does steps 1–2 in one go.)

### 2. Create a GitHub token
1. GitHub → Settings → Developer settings → Personal access tokens →
   **Fine-grained tokens** → Generate new token.
2. Repository access: **Only select repositories** → pick the repo above.
3. Permissions → Repository permissions → **Contents: Read and write**.
4. Copy the token — it is shown only once. It goes into Cloudflare, never
   into the repo.

### 3. Connect Cloudflare Pages to GitHub
1. Cloudflare dashboard → Workers & Pages → **Create** → Pages →
   **Connect to Git**.
2. Pick the GitHub repo. Framework preset: **None**. Build command:
   `node build.js`. Build output directory: `dist`. Root directory: `/`
   (the repo root).
3. Deploy. The existing Pages project is `dutch-bros-calorie-calculator`;
   connecting the repo to that same project keeps the custom domain
   `dutchbroscaloriecalculators.com` attached. Do **not** create a second
   project for the same domain.
4. The first deploy builds from the repo — the 7 pages, sitemap and admin
   all go live together.

### 4. Set the environment variables
Cloudflare dashboard → Pages → `dutch-bros-calorie-calculator` → Settings →
Environment variables. Set each for **Production and Preview**:

| Variable | Value |
|---|---|
| `GITHUB_TOKEN` | The token from step 2 |
| `GITHUB_REPO` | `owner/repo` (exactly as on GitHub) |
| `GITHUB_BRANCH` | `main` |
| `ADMIN_PASSWORD` | A long unique password for the admin login |
| `ADMIN_SECRET` | Any long random string (e.g. `openssl rand -hex 32`). Changing it signs everyone out. |

Redeploy after setting them (Pages → Deployments → Retry deployment, or
push any small change).

### 5. Sign in to the admin
Open https://dutchbroscaloriecalculators.com/admin/ and sign in with the
`ADMIN_PASSWORD` (leave the username blank). Then:
- **Pages** — edit any page: SEO title/description, OG/Twitter fields,
  headings, sections, tables, callouts, FAQ (visible + Google schema),
  and the homepage drink table.
- **+ New page** — create a guide page from the template; it is added to
  the navigation and the sitemap automatically.
- **Settings** — site name, base URL, “Updated” text, AdSense snippet
  (injected into every public page's `<head>` when set), navigation links.
- **Users** — add/remove named users (editor or admin). Editors can edit
  pages and settings; only admins can manage users. User passwords are
  stored only as a hash, never in plain text.
- **Deploy status** — the last commit on the deploy branch.

## Verifying the public HTML stays identical

The homepage is already indexed on Google exactly as built. The build must
never change its output for unchanged content. After any change to the
build, verify before pushing:

```sh
node build.js
diff -r ../files/dutch-bros dist --exclude=admin
```

(`../files/dutch-bros` is the original source folder this repo was built
from.) The diff must be **empty**. If it is not, fix the content JSON or
the template — never hand-edit `dist/`.

Rules that keep the output identical:
- Content JSON holds the exact strings as they appear in the HTML
  (`&amp;` in `<title>`, raw `&` in `og:title`, etc.). The build emits
  them verbatim and never escapes or re-encodes anything.
- The callout stylesheet variant (`guide` vs `guide-callout`) follows the
  content: a page with a callout group uses `guide-callout.css`.
- The sitemap is generated from `content/*.json` in navigation order
  (home first, then the nav links), with each page's `lastmod`,
  `changefreq` and `priority`.

## Local development

```sh
node build.js          # build into dist/
npx wrangler pages dev dist --compatibility-date=2026-11-29
```

`wrangler pages dev` serves the site **and** the Functions locally, so the
admin works end to end. For the Functions to reach GitHub locally, create
a `.dev.vars` file (git-ignored) with the same five variables as above.

## Files

| Path | What it is |
|---|---|
| `content/*.json` | One JSON file per page (the editable content) |
| `content/site.json` | Site-wide settings (name, URL, nav, AdSense) |
| `users.json` | Named admin users (name, role, password hash) |
| `templates/layout.html` | The page skeleton the build fills in |
| `templates/*.css` | The three stylesheets (home, guide, guide-callout) |
| `templates/calculator.js` | The homepage calculator script (`__MENU__` is replaced at build) |
| `templates/calculator-card.html` | The fixed calculator widget markup |
| `templates/robots.txt` | Copied verbatim to `dist/` |
| `static/` | `og-image.jpg`, `404.html` (copied verbatim to `dist/`) |
| `admin/` | The dashboard app (HTML/CSS/JS, served at `/admin/`) |
| `functions/api/` | Login, pages, site, users, deploy endpoints |
| `functions/lib/` | Session HMAC + GitHub API helpers (internal modules) |
| `build.js` | The zero-dependency build script |
| `wrangler.toml` | Pages project config (build command + output dir) |

## Security notes

- Secrets (`GITHUB_TOKEN`, `ADMIN_PASSWORD`, `ADMIN_SECRET`) live only in
  Cloudflare environment variables. They are never in the repo, never in
  the admin app, and never logged by the Functions.
- Admin sessions are HMAC-SHA256 signed tokens (WebCrypto), 12-hour
  expiry, carried in an `httpOnly; Secure; SameSite=Lax` cookie.
- `/admin/` sends `noindex, nofollow` and is not linked from any public
  page or listed in the sitemap.
- The Functions validate every save (slug, URL, required SEO fields,
  size limit) before committing.
