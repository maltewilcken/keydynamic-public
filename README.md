# KeyDynamic

**Live preview for [Keystatic](https://keystatic.com): your site stays static, editing becomes dynamic.**

![Typing in the Keystatic editor on the left updates the rendered Astro page on the right](public/images/posts/live-preview-for-keystatic/studio-typing.gif)

Keystatic edits content for static sites, but you only see the result after
saving and reloading the page (or, in production, after a rebuild). KeyDynamic puts
the Keystatic editor and your real site side by side (`/studio.html`) and updates
the preview **while you type** and **after every save**, rendered by your site's own
templates, without reloading anything. It observes Keystatic from the outside;
Keystatic itself is not modified.

This repo is an **Astro** proof of concept. The browser parts (Keystatic adapter
and `<preview-pane>`) are framework-independent; only the small draft-rendering
route is Astro-specific.

> **Status: proof of concept.** It exists to show that live preview for Keystatic
> works and which events Keystatic would need to expose to support it officially
> (see [keystatic#1448](https://github.com/Thinkmill/keystatic/issues/1448)). If
> Keystatic adopts the idea, this repo has done its job.
>
> Community project — not affiliated with or endorsed by Thinkmill or Keystatic.

**Read more:** the write-up [Live preview for Keystatic, without forking it](https://keydynamic-public.maltewilcken.workers.dev/posts/live-preview-for-keystatic)
(live demo site, built from this repo; also the sample post in `src/content/posts/`) · Keystatic's
[real-time previews recipe](https://keystatic.com/docs/recipes/real-time-previews) for
Next.js, which this builds on · related:
[#1447](https://github.com/Thinkmill/keystatic/issues/1447),
[#1448](https://github.com/Thinkmill/keystatic/issues/1448),
[#1459](https://github.com/Thinkmill/keystatic/issues/1459).

## Try it locally (2 minutes)

No Cloudflare, GitHub App or tokens needed: locally, Keystatic edits files on disk.
All versions are pinned exactly in `package.json` (this repo ships no lockfile).

```bash
npm install
npm run dev
```

Then open **http://127.0.0.1:4321/studio.html**, open the sample post in the editor on
the left, and type: the page on the right follows. Save, and it switches to the
saved version. Try uploading an image in an "Image (big)" block, or switching
Keystatic to dark mode.

| Package | Version (pinned) |
|---|---|
| astro | 7.4.14 |
| @keystatic/core | 0.6.10 |
| @keystatic/astro | 6.0.0 |
| @astrojs/cloudflare | 14.4.10 |
| @astrojs/markdoc | 2.1.6 |

## Local development

- Site: `/` · Admin: `/keystatic` · Studio: `/studio.html`
- Keystatic uses `local` storage in dev (writes `src/content/posts/*.mdoc`) and
  `github` storage in the editor deployment (repo from `PUBLIC_GITHUB_REPO`).
- **`astro dev` runs on the Node adapter; the editor build targets Cloudflare** (the
  reference deployment, see below). Keystatic's local mode writes files with
  `node:fs`, which in the Cloudflare adapter's workerd dev runtime would hit a
  virtual filesystem. Builds use `prerenderEnvironment: 'node'`.

## Editorial status

In Keystatic's post editor, under the title:

- **Status:** Draft / In review / Published. New posts start as Draft.
- **Publish on** (optional date): a *Published* post stays hidden until that day.

| Where | Shows |
|---|---|
| public site (production build) | only live posts: *Published* and date reached |
| `astro dev`, studio, editor deployment | everything; non-live posts get a banner and an index badge |

All the rules are in `src/lib/publishing.ts`; `src/lib/content.ts` applies them.
Posts without a status count as published.

**Scheduled posts** go live with the first build on or after their date. Trigger a
daily build: a scheduled GitHub Action, or a cron calling a Cloudflare deploy hook.

## Studio (`/studio.html`)

Keystatic on the left, the real page on the right. The preview updates **while you
type** and **after every save**, locally and in production, without reloading the
studio, the editor or the preview page. It is not linked from the site.

### Three parts, three interfaces

```
public/studio.html            wiring + toolbar, and SITE: the site's routes/endpoints
public/studio/
  keystatic-adapter.js        the ONLY file that knows Keystatic
  preview-pane.js             <preview-pane>: shows a page, updates <main> in place
src/studio/                   server side: integration, draft render route, renderers
```

**Keystatic adapter** (`attachKeystatic(iframe, handlers, { drafts })`) observes
the editor iframe from the outside and reports:

| Callback | When | How it knows |
|---|---|---|
| `onEntry(entry, path)` | entry opened (`{ collection, slug, branch }` or `null`) | polls the iframe URL |
| `onSave({ confirmed })` | a save happened (`confirmed: false` = maybe, GitHub mode) | `PerformanceObserver` on the iframe: `/api/keystatic/update`, `api.github.com/graphql` |
| `onDraft(entry, files, { reason })` | unsaved changes: `files = { path: string \| Blob }` (text files, plus binaries such as uploaded images); `null` when gone (`'saved'` / `'discarded'`) | Keystatic's draft in IndexedDB |
| `onStatus({ saves, drafts })` | which signals work right now | |
| `onTheme(scheme)` | Keystatic's light / dark / system choice | Keystatic's `localStorage` key |

**`<preview-pane>`** knows only HTML and a `main` element: `load(url)`,
`refresh()`, `refreshUntilChanged()` (after a save it retries while the server
still serves the old render or a 404), `showHtml(html)` (draft), event
`draftchange`. Cross-origin pages fall back to reloading the iframe, keeping the
scroll position.

**Site contract** (`SITE` in `studio.html`, served by Astro):

| | |
|---|---|
| `routes` | collection → preview URL, e.g. `posts: '/posts/{slug}'` |
| `previewBase` | where preview pages live on this origin (`''`: same server as Keystatic, in dev and in the editor) |
| `POST /_studio/render` | `{ collection, slug, files }` → HTML of the unsaved entry (dev server and editor; per-collection renderers in `src/studio/renderers.ts`) |
| `GET /api/head?ref=` | `{ sha }` of the branch (editor, GitHub mode) |

**Images:**
- *Unsaved:* a new image exists only in the browser. Files whose repo path the site
  serves (`SITE.publicUrl`: `public/…` → `/…`) become object URLs and are swapped
  into the draft render, whatever form the site gave the URL (dev or preview).
- *Saved:* in dev, served from `public/`. In the editor, image URLs are
  rewritten to `/repo-asset/…?ref=<branch|sha>`, which streams the file
  from GitHub at that ref, so branch-only images show (folders in `src/lib/repo-assets.ts`).
- After every refresh the pane re-requests any images that failed to load.

GitHub mode: GraphQL also serves reads, so after a possible save the studio asks
`/api/head` and refreshes only if HEAD moved. It then pins the preview to `?ref=<sha>`.

**Keystatic's own preview link** (the icon next to Save) is configured as
`previewUrl: '/posts/{slug}?ref={branch}'`, so it opens the editor's live render of
the branch being edited in a new tab — the same page the studio shows.


### Upgrading

- **Keystatic:** run `npm run test:e2e`. `tests/keystatic.contract.spec.ts` checks
  every adapter signal against the real editor. If it fails, fix
  `keystatic-adapter.js` (everything Keystatic-specific is in its `KEYSTATIC` object).
  The draft signal depends on Keystatic internals (IndexedDB format). If it breaks,
  typing preview turns itself off (its toolbar pill is struck through) and refresh
  on save keeps working.
- **Astro / Markdoc:** `tests/site.contract.spec.ts` checks that `/_studio/render`
  produces exactly the published page's `<main>`. Runtime Markdoc rendering (used
  by drafts and the editor) lives only in `src/lib/markdoc-render.ts`.

### Dev server: no reload on save

When a content file changes, Astro's dev server sends `full-reload` to every open
page, which would reload the editor and the preview after each save. The dev-only
integration `src/studio/integration.mjs` drops those for about 3 s after any write
request (non-GET) carrying the `keydynamic-studio` cookie. `/studio.html` keeps that
cookie alive (15 s max-age) while it is open. The integration knows nothing about
Keystatic. Keystatic used outside the studio, and edits in your IDE, still reload
as usual.

### Timing

Entry and draft checks run every 150 ms. A detected save is reported after 100 ms.
After a save, the preview retries at 0.1 / 0.2 / 0.4 / 0.8 / 1.5 s until the server
has the new content: typically about 0.3 s for an edit and about 1 s for a new post.

## Deployment: public site + editor

One repo, two Cloudflare deployments that never talk to each other:

| | **Public site** (`keydynamic-public`) | **Editor** (`keydynamic-editor`) |
|---|---|---|
| Build | `npm run build` | `npm run build:editor` (`EDITOR_BUILD=true`) |
| Output | plain static files (`dist/`): no Keystatic, no server code, no studio | one Worker: Keystatic admin (GitHub mode), `/studio`, every page rendered live from GitHub |
| Content | from the repo at build time (content collections) | from GitHub at `?ref=<branch\|sha>` (Keystatic's GitHub reader) |
| Shows | only live posts (published, date reached) | everything, with status banners |
| Access | public | **whole hostname behind Cloudflare Access** |
| Rebuilds | on every commit to `main` (that's publishing) | only for code changes (it reads GitHub live) |

Keystatic commits to the repo; the public site rebuilds; the editor always shows the
current state of any branch. Studio, Keystatic and preview share the editor's origin,
so the typing preview works in production exactly as in dev.

The editor additionally serves:
- `POST /_studio/render`: the draft renderer (renders what is posted, writes nothing)
- `GET /repo-asset/<path>?ref=`: repo images at that ref (read-only, folders listed in
  `src/lib/repo-assets.ts`, strict CSP; cached long when `ref` is a commit). Image URLs
  in editor pages are rewritten to it, so images that exist only on a branch show.
- `GET /api/head?ref=<branch>` → `{ "sha": "…" }`, cached about 2 s per isolate

```bash
npm run deploy           # public site → wrangler.jsonc        (assets-only Worker "keydynamic-public")
npm run deploy:editor    # editor      → wrangler.editor.jsonc (Worker "keydynamic-editor")
```

With Cloudflare's Git integration (Workers Builds), create two Workers from the repo:

| Worker | Build command | Deploy command |
|---|---|---|
| `keydynamic-public` | `npm run build` | `npx wrangler deploy --config wrangler.jsonc` |
| `keydynamic-editor` | `npm run build:editor` | `npx wrangler deploy` |

Turn "Preview builds" off for both. Templates read content only through
`src/lib/content.ts` (`getPost`, `getPosts`), which returns the same shape from either
source, so templates are identical for both deployments.

### Secrets and env vars

Never commit them. Set them in the Worker's settings (runtime: *Variables and Secrets*;
build-time: *Build → Variables and secrets*). `.env.example` lists all of them.

| Name | Worker | Kind | Purpose |
|---|---|---|---|
| `NODE_VERSION` | both | build-time | `24` (Astro 7 needs ≥ 22.23) |
| `PUBLIC_GITHUB_REPO` | editor | build-time | content repo, `owner/repo` |
| `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG` | editor | build-time | inlined into the admin UI |
| `KEYSTATIC_GITHUB_CLIENT_ID` | editor | runtime secret | Keystatic GitHub App OAuth |
| `KEYSTATIC_GITHUB_CLIENT_SECRET` | editor | runtime secret | Keystatic GitHub App OAuth |
| `KEYSTATIC_SECRET` | editor | runtime secret | Keystatic session signing, ≥ 32 characters |
| `GITHUB_TOKEN` | editor | runtime secret, **optional** | fallback for reading the repo; normally the logged-in editor's own Keystatic token is used (`src/lib/github.ts`). Fine-grained, read-only *Contents* on the repo |

The public site needs none.

**Keystatic GitHub App** (Settings → Developer settings → GitHub Apps): callback URL
`https://<editor host>/api/keystatic/github/oauth/callback`, OAuth during installation
on, webhook off, permissions *Contents: read & write*, *Metadata: read*, *Pull
requests: read*; install it on the content repo.

### Access control

Protect the **whole editor hostname** with Cloudflare Access (with any identity
provider it supports; on `workers.dev`: the Worker's *Domains & Routes → workers.dev →
Cloudflare Access*). It shows every draft on every branch. The public site needs no
protection: it contains no editing code at all.

### Known limitations

- Inline Markdoc images (`src/assets/images/posts`) are Astro assets, which the
  GitHub reader path does not process. Use image fields stored in `public/`.
- Clicking links inside the editor's preview drops `?ref=` (shows `main`); the preview
  is meant to follow the editor.
- Repo reads go through the GitHub API as the logged-in editor (Keystatic's login
  cookie, a Keystatic internal), else with `GITHUB_TOKEN`: 5,000 requests/h per token.
- Cloudflare Workers' `fetch` sends no `User-Agent`, which GitHub's API requires;
  `src/lib/content-github.ts` adds one for Keystatic's reader.

## Tests

```bash
npm run test:e2e
```

Playwright, local mode. Each test writes its own fixture post and deletes it afterwards.

| File | Checks |
|---|---|
| `keystatic.contract.spec.ts` | the adapter gets entry, draft (typing), discard, save signals from the real Keystatic editor |
| `site.contract.spec.ts` | `/_studio/render` output equals the published page; bad input is rejected |
| `studio.spec.ts` | end to end: save updates the preview in place; typing shows a draft, undo restores it; an uploaded image shows before and after saving; nothing reloads |

It runs on the installed **Google Chrome** (`channel: 'chrome'`), because
Playwright's bundled browsers don't support every OS (for example macOS 12). Override
with `PW_CHANNEL=msedge`, or remove `channel` in `playwright.config.ts`. A dev
server already running on port 4400 is reused; `STUDIO_PORT=4321` targets the
normal dev server.

## Stack notes

- **Vite 8 with Rolldown** comes with Astro 7 (vite 8.4.1, rolldown 1.3.4).
- **React** is installed only because Keystatic's admin UI is built with it
  (`@keystatic/astro` requires `@astrojs/react`). Site code doesn't use React. Add
  `@astrojs/vue` for your own interactive components.

## License

MIT — see [LICENSE](LICENSE). Parts of the project scaffold come from Keystatic's
Astro template (MIT, © Thinkmill Labs Pty Ltd); that notice is kept in LICENSE.
