/**
 * GET /repo-asset/<repo path>?ref=<branch|sha> → the file from GitHub at that ref.
 *
 * Editor only (injected by ./integration.mjs). Read-only and limited to the folders
 * listed in src/lib/repo-assets.ts. Lets the preview show images that exist only
 * in the repo — e.g. uploaded on a branch and not deployed anywhere yet.
 */
import type { APIRoute } from 'astro';
import { GITHUB_REPO } from '../../keystatic.config';
import { refFromUrl } from '../lib/content';
import { githubToken } from '../lib/github';
import { isServableRepoPath } from '../lib/repo-assets';

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf',
};

export const GET: APIRoute = async ({ params, url, request }) => {
  const path = params.path ?? '';
  if (!isServableRepoPath(path)) return new Response('Not found', { status: 404 });

  const ref = refFromUrl(url);
  const token = githubToken(request);
  const res = await fetch(
    `https://api.github.com/repos/${GITHUB_REPO}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`,
    {
      headers: {
        Accept: 'application/vnd.github.raw',
        'User-Agent': 'keydynamic-editor',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    },
  );
  if (!res.ok) return new Response('Not found', { status: res.status === 404 ? 404 : 502 });

  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const isCommit = /^[0-9a-f]{40}$/.test(ref); // a commit never changes → cache hard
  return new Response(res.body, {
    headers: {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control': isCommit ? 'private, max-age=31536000, immutable' : 'private, max-age=10',
      'X-Content-Type-Options': 'nosniff',
      // Same origin as Keystatic: an SVG opened directly must not run scripts here.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
};
