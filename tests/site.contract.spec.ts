import { test, expect } from '@playwright/test';
import { postPath, postSource, writePost, removePost, waitForPost, mainOf } from './helpers';

// Site side of the studio contract (no browser):
// POST /_studio/render must produce exactly what the real page renders.
// Fails when an Astro / @astrojs/markdoc upgrade changes runtime rendering.

const SLUG = 'contract-site-fixture';
const SOURCE = postSource(
  'Contract fixture',
  `## Heading one

Text with **bold** and a [link](/).

{% PullQuote quote="Good layout gives the reader room to breathe." cite="Someone" /%}

{% Callout tone="tip" %}
Tip body
{% /Callout %}

{% Columns %}
{% Column %}
### Column A
{% /Column %}

{% Column %}
### Column B
{% /Column %}
{% /Columns %}`,
);

test.beforeAll(async () => writePost(SLUG, SOURCE));
test.afterAll(async () => removePost(SLUG));

test('draft render matches the published page', async ({ request }) => {
  await waitForPost(request, SLUG, 'Column B');
  const page = await (await request.get(`/posts/${SLUG}`)).text();

  const res = await request.post('/_studio/render', {
    data: { collection: 'posts', slug: SLUG, files: { [postPath(SLUG)]: SOURCE } },
  });
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toBe('no-store');

  const rendered = mainOf(await res.text());
  expect(rendered).toContain('cc-pullquote');
  expect(rendered).toBe(mainOf(page));
});

test('render route rejects bad input', async ({ request }) => {
  expect((await request.get('/_studio/render')).status()).toBe(405);
  expect((await request.post('/_studio/render', { data: { slug: 'x' } })).status()).toBe(400);
  const unknown = await request.post('/_studio/render', { data: { collection: 'nope', slug: 'x', files: {} } });
  expect(unknown.status()).toBe(422);
});

test('draft render shows the editorial status banner', async ({ request }) => {
  const source = '---\ntitle: Status check\nstatus: draft\n---\nBody.\n';
  const res = await request.post('/_studio/render', {
    data: { collection: 'posts', slug: 'status-check', files: { [postPath('status-check')]: source } },
  });
  expect(mainOf(await res.text())).toContain('Draft — not published');

  const scheduled = '---\ntitle: Later\nstatus: published\npublishAt: 2999-01-01\n---\nBody.\n';
  const res2 = await request.post('/_studio/render', {
    data: { collection: 'posts', slug: 'later', files: { [postPath('later')]: scheduled } },
  });
  expect(mainOf(await res2.text())).toContain('Scheduled — goes live on 2999-01-01');
});
