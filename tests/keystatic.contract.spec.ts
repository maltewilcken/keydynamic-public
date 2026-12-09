import { test, expect, type Page } from '@playwright/test';
import { postSource, writePost, removePost } from './helpers';

// Keystatic side of the studio contract: does public/studio/keystatic-adapter.js
// still get every signal from this Keystatic version? Run after each upgrade.
// Uses a bare harness page (no studio, no preview) on the dev server's origin.

const SLUG = 'contract-keystatic-fixture';
const TITLE = 'Keystatic contract fixture';

const HARNESS = `<!doctype html><meta charset="utf-8">
<iframe id="editor" style="width:1200px;height:800px;border:0"></iframe>
<script type="module">
  import { attachKeystatic } from '/studio/keystatic-adapter.js';
  window.events = [];
  const log = (e) => window.events.push(e);
  const iframe = document.getElementById('editor');
  window.kit = attachKeystatic(iframe, {
    onEntry: (entry) => log({ type: 'entry', entry }),
    onSave: (s) => log({ type: 'save', ...s }),
    onDraft: (entry, files, info) => log({ type: 'draft', slug: entry.slug, files, reason: info.reason }),
    onStatus: (s) => log({ type: 'status', ...s }),
  });
  iframe.src = decodeURIComponent(location.hash.slice(1));
</script>`;

test.beforeAll(async () => writePost(SLUG, postSource(TITLE)));
test.afterAll(async () => removePost(SLUG));

const events = (page: Page, type: string) =>
  page.evaluate((t) => (window as any).events.filter((e: any) => e.type === t), type);

test('adapter reports entry, draft, save and discard', async ({ page, baseURL }) => {
  await page.route(`${baseURL}/__adapter-harness`, (route) =>
    route.fulfill({ contentType: 'text/html', body: HARNESS }),
  );
  await page.goto(`/__adapter-harness#/keystatic/collection/posts/item/${SLUG}`);
  const title = page.frameLocator('#editor').getByLabel('Title').first();
  await expect(title).toHaveValue(TITLE, { timeout: 30_000 });

  // entry
  await expect.poll(() => events(page, 'entry')).toContainEqual({
    type: 'entry', entry: { collection: 'posts', slug: SLUG, branch: null },
  });
  await expect.poll(async () => (await events(page, 'status')).at(-1)).toMatchObject({ saves: true, drafts: true });

  // draft while typing: the serialized entry file with the new value
  await title.fill('Typed title');
  await expect.poll(async () => {
    const d = (await events(page, 'draft')).at(-1);
    return d && d.reason === 'changed' && Object.entries(d.files).some(([p, t]: any) => p.endsWith(`${SLUG}.mdoc`) && t.includes('title: Typed title'));
  }).toBe(true);

  // undo → draft gone without a save
  await title.fill(TITLE);
  await expect.poll(async () => (await events(page, 'draft')).at(-1)).toMatchObject({ files: null, reason: 'discarded' });

  // save → confirmed save, then the draft disappears as "saved"
  await title.fill('Saved title');
  await expect.poll(async () => (await events(page, 'draft')).at(-1)?.reason).toBe('changed');
  await page.frameLocator('#editor').locator('button[type="submit"][form="item-edit-form"]').click();
  await expect.poll(() => events(page, 'save')).toContainEqual({ type: 'save', confirmed: true });
  await expect.poll(async () => (await events(page, 'draft')).at(-1)).toMatchObject({ files: null, reason: 'saved' });
});
