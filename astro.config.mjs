import { defineConfig, envField } from 'astro/config';
import react from '@astrojs/react'; // required by Keystatic's admin UI (site code doesn't use React)
import markdoc from '@astrojs/markdoc';
import cloudflare from '@astrojs/cloudflare';
import node from '@astrojs/node';
import keystatic from '@keystatic/astro';
import studio from './src/studio/integration.mjs';

/*
 * One codebase, three ways to run it:
 *
 * - `astro dev`             local editing: Keystatic (local files), studio, preview.
 * - `npm run build`         PUBLIC SITE: pure static HTML + assets. No Keystatic, no
 *                           server code, no studio. Public.
 * - `npm run build:editor`  EDITOR (EDITOR_BUILD=true): Keystatic admin (GitHub mode), studio
 *                           and every page rendered live from GitHub at ?ref=<branch|sha>.
 *                           One Cloudflare Worker, entirely behind Cloudflare Access.
 */
// Not `EDITOR`: that's a standard environment variable (your text editor) and
// would leak into the build. The code reads the compile-time constant __EDITOR_BUILD__.
const EDITOR = process.env.EDITOR_BUILD === 'true';

// `astro dev` runs on Node, not workerd: Keystatic's local storage mode writes
// files with node:fs, which inside workerd would land in a virtual filesystem.
const isDev = process.argv.includes('dev');

/** Editor build: turn every prerendered page into an on-demand (live) route. */
const editorMode = {
  name: 'editor-mode',
  hooks: {
    'astro:route:setup': ({ route }) => {
      if (EDITOR) route.prerender = false;
    },
  },
};

const withEditing = isDev || EDITOR;

export default defineConfig({
  output: 'static',
  // Public site: no adapter at all — the build is plain static files.
  adapter: isDev
    ? node({ mode: 'standalone' })
    : EDITOR
      ? cloudflare({
          configPath: 'wrangler.editor.jsonc',
          // Prerender in Node (also keeps builds working where workerd can't run, e.g. macOS 12).
          prerenderEnvironment: 'node',
        })
      : undefined,
  integrations: [
    markdoc(),
    // Keystatic's admin UI (and React, which it needs): dev and editor only.
    ...(withEditing ? [react(), keystatic()] : []),
    editorMode,
    studio({ dev: isDev, editor: EDITOR }),
  ],
  // Secrets exist only where something runs on a server.
  env: withEditing
    ? {
        schema: {
          // Optional fallback token for reading the repo (editor). Normally the logged-in
          // editor's own Keystatic token is used (src/lib/github.ts).
          GITHUB_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
        },
      }
    : undefined,
  vite: {
    define: {
      __EDITOR_BUILD__: JSON.stringify(EDITOR),
    },
  },
});
