/**
 * How the studio renders an UNSAVED entry, per collection.
 *
 * Input is what Keystatic would write to disk: { [path]: text }. Each renderer
 * returns the component + props the real page uses, so the draft looks exactly
 * like the published page. Add a collection here when it gets a preview route.
 */
import Markdoc from '@markdoc/markdoc';
import yaml from 'js-yaml';
import PostView from '../components/PostView.astro';
import { markdocHeadings, renderMarkdoc } from '../lib/markdoc-render';
import { readPublication } from '../lib/publishing';

export type Files = Record<string, string>;
export type View = { Component: any; props: Record<string, unknown> };
type Renderer = (slug: string, files: Files) => View | null;

/** Split a Markdoc file into frontmatter (YAML) and a renderable body. */
function readMarkdocFile(text: string) {
  const ast = Markdoc.parse(text);
  let frontmatter: Record<string, unknown> = {};
  try {
    frontmatter = (yaml.load(ast.attributes.frontmatter ?? '') as Record<string, unknown>) ?? {};
  } catch {
    // half-typed YAML: render the body anyway
  }
  return { frontmatter, Content: renderMarkdoc(ast), headings: markdocHeadings(ast) };
}

export const renderers: Record<string, Renderer> = {
  posts(slug, files) {
    const file = Object.entries(files).find(([path]) => path.endsWith('.mdoc'));
    if (!file) return null;
    const { frontmatter, Content, headings } = readMarkdocFile(file[1]);
    const title = typeof frontmatter.title === 'string' ? frontmatter.title : '';
    const summary = typeof frontmatter.summary === 'string' && frontmatter.summary ? frontmatter.summary : undefined;
    return { Component: PostView, props: { post: { slug, title, summary, ...readPublication(frontmatter), Content, headings } } };
  },
};
