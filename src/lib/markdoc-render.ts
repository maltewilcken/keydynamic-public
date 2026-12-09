/**
 * Runtime Markdoc rendering with the site's content components — produces the
 * same `<Content />` component as `render()` on a content-collection entry.
 * Used by the editor build (GitHub reader) and the studio's draft renderer.
 */
import { Renderer } from '@astrojs/markdoc/components';
import { createContentComponent, createGetHeadings } from '@astrojs/markdoc/runtime';
import markdocConfig from '../../markdoc.config.mjs';

// Tag name → Astro component, resolved from the paths in markdoc.config.mjs
// so the two never drift apart.
const componentFiles = import.meta.glob<{ default: any }>('../components/content/*.astro', { eager: true });
const byFileName = new Map(
  Object.entries(componentFiles).map(([file, mod]) => [file.split('/').pop()!, mod.default]),
);
const tagComponents: Record<string, any> = {};
for (const [tag, def] of Object.entries(markdocConfig.tags ?? {})) {
  const path = (def as any)?.render?.path as string | undefined;
  const component = path && byFileName.get(path.split('/').pop()!);
  if (component) tagComponents[tag] = component;
}

/** Markdoc AST node (e.g. from Markdoc.parse or Keystatic's reader) → Astro component. */
export function renderMarkdoc(node: unknown) {
  return createContentComponent(Renderer, JSON.stringify(node), markdocConfig, {}, tagComponents, {});
}

/** Headings of a Markdoc AST, with the same slugs Astro gives the rendered heading ids. */
export function markdocHeadings(node: unknown): { depth: number; slug: string; text: string }[] {
  return createGetHeadings(JSON.stringify(node), markdocConfig, {})();
}
