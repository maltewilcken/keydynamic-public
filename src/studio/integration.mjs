/**
 * Astro integration for the studio — decides which editing parts exist where.
 *
 *                          astro dev   editor build   public build
 *  /_studio/render             ✓            ✓              –
 *  /api/head, /repo-asset      –            ✓              –
 *  no reload-all on save       ✓            –              –
 *  studio files (public/)      ✓            ✓          removed
 *
 * - POST /_studio/render { collection, slug, files } → HTML of the unsaved entry,
 *   rendered with the real templates (./renderers.ts). Nothing is written anywhere.
 * - GET /api/head?ref= → { sha } of a branch; GET /repo-asset/<path>?ref= → a repo
 *   file (images) at that ref. Both read GitHub with GITHUB_TOKEN (editor only).
 * - `astro dev`: when a content file changes, Astro's dev server broadcasts
 *   `full-reload` to every open page (from the content data store and from
 *   @astrojs/vite-plugin-astro's hmr-reload), which would reload the editor and the
 *   preview after each save. For a short window after any write request (non-GET)
 *   carrying the studio cookie, those broadcasts are dropped; the studio refreshes
 *   the preview itself. Keystatic outside the studio and IDE edits behave as usual.
 * - Public build: /studio.html and /studio/*.js are deleted from the output, so the
 *   public site ships no editing code at all.
 */
import { rm } from 'node:fs/promises';

const COOKIE = 'keydynamic-studio=1'; // must match SITE.devCookie in public/studio.html
const GRACE_MS = 3000;               // content sync + broadcasts follow a write within ~1 s
const STUDIO_FILES = ['studio.html', 'studio'];

export default function studio({ dev = false, editor = false } = {}) {
  const route = (pattern, file) => ({ pattern, entrypoint: new URL(file, import.meta.url), prerender: false });
  return {
    name: 'studio',
    hooks: {
      'astro:config:setup': ({ injectRoute, updateConfig }) => {
        if (dev || editor) injectRoute(route('/_studio/render', './render-page.astro'));
        if (editor) {
          injectRoute(route('/api/head', './head.ts'));
          injectRoute(route('/repo-asset/[...path]', './repo-asset.ts'));
        }
        if (dev) updateConfig({ vite: { plugins: [noReloadAfterStudioWrites()] } });
      },
      'astro:build:done': async ({ dir, logger }) => {
        if (dev || editor) return;
        for (const name of STUDIO_FILES) await rm(new URL(name, dir), { recursive: true, force: true });
        logger.info('removed studio files from the public build');
      },
    },
  };
}

function noReloadAfterStudioWrites() {
  return {
    name: 'studio:no-reload-after-writes',
    apply: 'serve',
    configureServer(server) {
      let active = 0;
      let suppressUntil = 0;

      server.middlewares.use((req, res, next) => {
        const fromStudio = (req.headers.cookie ?? '').split(/;\s*/).includes(COOKIE);
        if (fromStudio && req.method !== 'GET' && req.method !== 'HEAD') {
          active++;
          res.on('close', () => {
            active--;
            suppressUntil = Date.now() + GRACE_MS;
          });
        }
        next();
      });

      const hot = server.environments?.client?.hot ?? server.hot;
      const send = hot.send.bind(hot);
      hot.send = (payload, ...rest) => {
        const suppress = active > 0 || Date.now() < suppressUntil;
        if (suppress && payload?.type === 'full-reload') {
          server.config.logger.info('[studio] skipped full-reload after studio write', { timestamp: true });
          return;
        }
        return send(payload, ...rest);
      };
    },
  };
}
