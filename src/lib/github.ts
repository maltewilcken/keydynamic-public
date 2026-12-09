/**
 * Editor only: which token to read the repo with.
 *
 * Prefers the logged-in editor's own token — Keystatic's GitHub login sets it as
 * a cookie on this origin (same idea as Keystatic's "real-time previews" recipe).
 * The preview then sees exactly what that editor may see, and no separate token
 * is needed. Falls back to the GITHUB_TOKEN secret (optional), e.g. when the
 * cookie has expired and Keystatic hasn't refreshed it yet.
 */
import { getSecret } from 'astro:env/server';

/** Cookie set by Keystatic's GitHub-mode login (a Keystatic internal, like the draft storage). */
const KEYSTATIC_TOKEN_COOKIE = 'keystatic-gh-access-token';

export function githubToken(request?: Request): string | undefined {
  const header = request?.headers.get('cookie') ?? '';
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq) === KEYSTATIC_TOKEN_COOKIE) {
      const value = decodeURIComponent(part.slice(eq + 1));
      if (value) return value;
    }
  }
  return getSecret('GITHUB_TOKEN') || undefined;
}
