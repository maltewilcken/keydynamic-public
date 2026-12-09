/**
 * GET /api/head?ref=<branch> → { sha } of the branch HEAD on GitHub.
 *
 * Editor only. Used by the studio in GitHub mode: after Keystatic commits, the
 * studio asks whether the branch HEAD moved, then pins the preview to that commit.
 */
import type { APIRoute } from 'astro';
import { GITHUB_REPO } from '../../keystatic.config';
import { refFromUrl } from '../lib/content';
import { githubToken } from '../lib/github';

const CACHE_MS = 2000;
// Per-isolate cache, keyed by ref AND token: each editor reads with their own
// GitHub login, so one person's answer must never be served to another.
const cache = new Map<string, { sha: string; at: number }>();

export const GET: APIRoute = async ({ url, request }) => {
  const headers = { 'Cache-Control': 'no-store' };
  const ref = refFromUrl(url);

  const token = githubToken(request);
  const key = `${ref}\u0000${token ?? ''}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return Response.json({ sha: hit.sha }, { headers });

  const res = await fetch(
    `https://api.github.com/repos/${GITHUB_REPO}/commits/${encodeURIComponent(ref)}`,
    {
      headers: {
        Accept: 'application/vnd.github.sha',
        'User-Agent': 'keydynamic-editor',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    },
  );
  if (!res.ok) {
    return Response.json({ error: `GitHub responded ${res.status}` }, { status: 502, headers });
  }
  const sha = (await res.text()).trim();
  if (cache.size > 100) cache.clear(); // tokens rotate; don't let old keys pile up
  cache.set(key, { sha, at: Date.now() });
  return Response.json({ sha }, { headers });
};
