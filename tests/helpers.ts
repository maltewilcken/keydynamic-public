import { writeFile, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';

/** Path Keystatic uses for a post — also the key in the files sent to /_studio/render. */
export const postPath = (slug: string) => `src/content/posts/${slug}.mdoc`;
const abs = (slug: string) => fileURLToPath(new URL(`../${postPath(slug)}`, import.meta.url));

export const postSource = (title: string, body = 'Fixture body.') => `---\ntitle: ${title}\n---\n${body}\n`;

export async function writePost(slug: string, source: string) { await writeFile(abs(slug), source); }
export async function readPost(slug: string) { return readFile(abs(slug), 'utf8'); }
export async function removePost(slug: string) { await rm(abs(slug), { force: true }); }

/** Wait until the dev server's content layer serves the post. */
export async function waitForPost(request: APIRequestContext, slug: string, contains: string) {
  for (let i = 0; i < 50; i++) {
    const res = await request.get(`/posts/${slug}`);
    if (res.ok() && (await res.text()).includes(contains)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`post ${slug} never served "${contains}"`);
}

/** <main> of a page, without dev-only source attributes. */
export function mainOf(html: string) {
  const main = html.match(/<main[\s\S]*<\/main>/)?.[0] ?? '';
  return main.replace(/\sdata-astro-source-(?:file|loc)="[^"]*"/g, '');
}
