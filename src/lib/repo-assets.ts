/**
 * Files from the repo that the site serves as URLs (Astro's public/ folder).
 *
 * The editor can't rely on its own deployed copy of public/: a newly uploaded
 * image exists only in GitHub (often only on a branch). So in the editor build,
 * URLs under these prefixes are rewritten to /repo-asset, which streams the file
 * from GitHub at the previewed ref (see src/middleware.ts and src/studio/repo-asset.ts).
 *
 * Keep in sync with the `directory` / `publicPath` of image fields in
 * keystatic.config.ts.
 */
export const REPO_ASSETS: { url: string; repoPath: string }[] = [
  { url: '/images/', repoPath: 'public/images/' },
];

/** Is this repo path one we may serve? (only the folders above, no traversal) */
export function isServableRepoPath(path: string): boolean {
  return !path.includes('..') && REPO_ASSETS.some((a) => path.startsWith(a.repoPath));
}

/** Rewrite src/href/poster attributes that point into REPO_ASSETS to the repo-asset endpoint. */
export function rewriteRepoAssetUrls(html: string, base: string, ref: string): string {
  const endpoint = `${base.replace(/\/$/, '')}/repo-asset/`;
  let out = html;
  for (const { url, repoPath } of REPO_ASSETS) {
    const attr = new RegExp(`((?:src|href|poster)=["'])${escapeRe(url)}`, 'g');
    out = out.replace(attr, `$1${endpoint}${repoPath}`);
  }
  // Pass the ref along (the assets' query strings stay intact otherwise).
  return out.replace(
    new RegExp(`(${escapeRe(endpoint)}[^"'?\\s]+)`, 'g'),
    `$1?ref=${encodeURIComponent(ref)}`,
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
