/**
 * Editor-only content source: reads posts straight from GitHub with
 * Keystatic's reader and renders Markdoc with the same components as the
 * content-collection build. Only loaded when __EDITOR_BUILD__ is true.
 */
import { createGitHubReader } from '@keystatic/core/reader/github';
import keystaticConfig, { GITHUB_REPO } from '../../keystatic.config';
import { markdocHeadings, renderMarkdoc } from './markdoc-render';
import { readPublication } from './publishing';
import { refFromUrl, type Post, type PostSummary } from './content';
import { githubToken } from './github';

/*
 * GitHub's API rejects requests without a User-Agent. Node's fetch sends one,
 * Cloudflare Workers' fetch does not, and Keystatic's GitHub reader doesn't set
 * one either. So in this (editor-only) module, requests to GitHub get one added.
 */
const GITHUB_HOSTS = new Set(['api.github.com', 'raw.githubusercontent.com']);
const USER_AGENT = 'keydynamic-editor';
const FETCH_PATCHED = Symbol.for('keydynamic.githubUserAgent');
if (!(globalThis as any)[FETCH_PATCHED]) {
  const originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!GITHUB_HOSTS.has(url.hostname)) return originalFetch(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has('user-agent')) headers.set('user-agent', USER_AGENT);
    return originalFetch(input, { ...init, headers });
  };
  (globalThis as any)[FETCH_PATCHED] = true;
}

/** Reader for the request's `?ref=`, authenticated as the logged-in editor (see ./github.ts). */
function reader(request?: Request) {
  return createGitHubReader(keystaticConfig, {
    repo: GITHUB_REPO,
    ref: refFromUrl(request ? new URL(request.url) : undefined),
    token: githubToken(request),
  });
}

/** fields.slug values come back as a string or { name, slug } depending on context. */
function titleOf(value: unknown): string {
  if (typeof value === 'string') return value;
  return (value as { name?: string })?.name ?? '';
}

export async function getPosts(request?: Request): Promise<PostSummary[]> {
  const posts = await reader(request).collections.posts.all();
  return posts.map((p) => ({
    slug: p.slug,
    title: titleOf(p.entry.title),
    summary: (p.entry as any).summary || undefined,
    ...readPublication(p.entry),
  }));
}

export async function getPost(slug: string, request?: Request): Promise<Post | null> {
  const entry = await reader(request).collections.posts.read(slug);
  if (!entry) return null;
  const { node } = await entry.content();
  return {
    slug,
    title: titleOf(entry.title),
    summary: (entry as any).summary || undefined,
    ...readPublication(entry),
    Content: renderMarkdoc(node),
    headings: markdocHeadings(node),
  };
}
