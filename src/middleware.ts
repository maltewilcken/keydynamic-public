/**
 * Editor only: point repo-served URLs (e.g. /images/…) at the
 * repo-asset endpoint, so images resolve at the previewed ref — including ones
 * that exist only on a branch. Does nothing in the public site or in dev.
 */
import { defineMiddleware } from 'astro:middleware';
import { refFromUrl } from './lib/content';
import { rewriteRepoAssetUrls } from './lib/repo-assets';

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  if (!__EDITOR_BUILD__) return response;
  if (!(response.headers.get('content-type') ?? '').includes('text/html')) return response;

  const html = rewriteRepoAssetUrls(await response.text(), import.meta.env.BASE_URL, refFromUrl(context.url));
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(html, { status: response.status, headers });
});
