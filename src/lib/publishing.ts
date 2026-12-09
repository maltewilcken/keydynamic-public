/**
 * Editorial status of a post — the single place that decides what is public.
 *
 * Set in Keystatic (post editor → "Status" and "Publish on"). Posts without a
 * status (created before this field existed) count as published.
 */
export const STATUSES = ['draft', 'review', 'published'] as const;
export type Status = (typeof STATUSES)[number];

export interface Publication {
  status: Status;
  /** YYYY-MM-DD; the post goes live on that day (needs a rebuild that day). */
  publishAt: string | null;
}

/**
 * Show unpublished posts? Yes in `astro dev` and the editor; never in the
 * public site's build.
 */
export const showUnpublished = import.meta.env.DEV || __EDITOR_BUILD__;

/** Frontmatter / reader values → Publication. */
export function readPublication(raw: { status?: unknown; publishAt?: unknown }): Publication {
  const status = STATUSES.includes(raw.status as Status) ? (raw.status as Status) : 'published';
  const at = raw.publishAt;
  const publishAt =
    at instanceof Date ? at.toISOString().slice(0, 10) : typeof at === 'string' && at ? at.slice(0, 10) : null;
  return { status, publishAt };
}

/** Is the post visible on the public site right now? */
export function isLive(p: Publication, now = new Date()): boolean {
  return p.status === 'published' && (!p.publishAt || p.publishAt <= now.toISOString().slice(0, 10));
}

/** Banner text for previews of non-live posts, or null when live. */
export function statusNote(p: Publication, now = new Date()): string | null {
  if (p.status === 'draft') return 'Draft — not published';
  if (p.status === 'review') return 'In review — not published';
  if (!isLive(p, now)) return `Scheduled — goes live on ${p.publishAt}`;
  return null;
}
