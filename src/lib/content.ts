/**
 * Data access layer for posts. Every template reads content through here.
 *
 * - Normal build: Astro content collections (prerendered, static).
 * - Editor build (EDITOR_BUILD=true): Keystatic's GitHub reader, live from the repo
 *   at `?ref=<branch>` (default `main`), rendered on demand.
 *
 * Both sources are normalized to the same shape, so templates don't care
 * where the content came from. Unpublished posts are filtered here
 * (rules: ./publishing.ts).
 */
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { isLive, readPublication, showUnpublished, type Publication } from './publishing';

export interface PostSummary extends Publication {
  slug: string;
  title: string;
  /** Lead paragraph, also the page's meta description. */
  summary?: string;
}

export interface Post extends PostSummary {
  /** Rendered Markdoc body, used as `<Content />`. */
  Content: AstroComponentFactory;
  /** Headings in the body (for the "On this page" list); slugs match the rendered ids. */
  headings: { depth: number; slug: string; text: string }[];
}

export const DEFAULT_REF = 'main';

/** Branch/ref to read from: `?ref=` in the editor build, otherwise unused. */
export function refFromUrl(url: URL | undefined): string {
  const ref = url?.searchParams.get('ref') ?? '';
  return /^[\w.\-/]{1,200}$/.test(ref) && !ref.includes('..') ? ref : DEFAULT_REF;
}

const visible = (p: Publication) => showUnpublished || isLive(p);

/** `request`: the incoming request (editor only) — carries `?ref=` and the editor's login. */
export async function getPosts(request?: Request): Promise<PostSummary[]> {
  const all = __EDITOR_BUILD__
    ? await (await import('./content-github')).getPosts(request)
    : (await (await import('astro:content')).getCollection('posts')).map((p) => ({
        slug: p.id,
        title: p.data.title,
        summary: p.data.summary || undefined,
        ...readPublication(p.data),
      }));
  return all.filter(visible);
}

export async function getPost(slug: string, request?: Request): Promise<Post | null> {
  let post: Post | null;
  if (__EDITOR_BUILD__) {
    post = await (await import('./content-github')).getPost(slug, request);
  } else {
    const { getEntry, render } = await import('astro:content');
    const entry = await getEntry('posts', slug);
    if (entry) {
      const { Content, headings } = await render(entry);
      post = {
        slug: entry.id,
        title: entry.data.title,
        summary: entry.data.summary || undefined,
        ...readPublication(entry.data),
        Content,
        headings,
      };
    } else post = null;
  }
  return post && visible(post) ? post : null;
}
