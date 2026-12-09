import { config, fields, collection } from '@keystatic/core';
import { block, wrapper, repeating } from '@keystatic/core/content-components';

// Images used inside content components are stored in /public so they can be
// referenced by plain URL from the rendered Astro components.
const ccImage = (label = 'Image') =>
  fields.image({
    label,
    directory: 'public/images/posts',
    publicPath: '/images/posts/',
  });

const sizeOptions = [
  { label: 'Text width', value: 'text' },
  { label: 'Wide', value: 'wide' },
  { label: 'Full bleed (edge to edge)', value: 'full' },
] as const;

// GitHub repository that holds the content in production ("owner/repo"), from
// the build-time env var PUBLIC_GITHUB_REPO (see .env.example). Also used by the
// preview deployment's GitHub reader (src/lib/content-github.ts) and /api/head.
export const GITHUB_REPO = (import.meta.env.PUBLIC_GITHUB_REPO || 'OWNER/REPO') as `${string}/${string}`;

export default config({
  storage: import.meta.env.DEV
    ? { kind: 'local' }
    : { kind: 'github', repo: GITHUB_REPO },
  collections: {
    posts: collection({
      label: 'Posts',
      slugField: 'title',
      path: 'src/content/posts/*',
      // Keystatic's own preview link (next to Save). {branch} is the branch being edited
      // (empty in local mode): the editor then shows that branch, live from GitHub.
      previewUrl: '/posts/{slug}?ref={branch}',
      format: { contentField: 'content' },
      schema: {
        title: fields.slug({ name: { label: 'Title' } }),
        summary: fields.text({
          label: 'Summary',
          multiline: true,
          description: 'Shown under the title and used as the page description (search results, link previews).',
        }),
        // Editorial status — rules in src/lib/publishing.ts
        status: fields.select({
          label: 'Status',
          description: 'Only "Published" posts appear on the public site.',
          options: [
            { label: 'Draft', value: 'draft' },
            { label: 'In review', value: 'review' },
            { label: 'Published', value: 'published' },
          ],
          defaultValue: 'draft',
        }),
        publishAt: fields.date({
          label: 'Publish on',
          description: 'Optional. A published post stays hidden until this day (goes live with that day\'s rebuild).',
        }),
        content: fields.markdoc({
          label: 'Content',
          options: {
            image: {
              directory: 'src/assets/images/posts',
              publicPath: '../../assets/images/posts/',
            },
          },
          components: {
            ImageFull: block({
              label: 'Image (big)',
              description: 'A single image, text width, wide or edge to edge',
              schema: {
                src: ccImage(),
                alt: fields.text({ label: 'Alt text' }),
                caption: fields.text({ label: 'Caption' }),
                size: fields.select({ label: 'Size', options: sizeOptions, defaultValue: 'wide' }),
              },
            }),

            ImageText: wrapper({
              label: 'Image + text',
              description: 'Image on one half, rich text on the other',
              schema: {
                src: ccImage(),
                alt: fields.text({ label: 'Alt text' }),
                side: fields.select({
                  label: 'Image side',
                  options: [
                    { label: 'Left', value: 'left' },
                    { label: 'Right', value: 'right' },
                  ],
                  defaultValue: 'left',
                }),
              },
            }),

            Columns: repeating({
              label: 'Columns',
              description: '2–3 columns of rich text',
              children: ['Column'],
              validation: { children: { min: 2, max: 3 } },
              schema: {},
            }),
            Column: wrapper({
              label: 'Column',
              forSpecificLocations: true,
              schema: {},
            }),

            Gallery: block({
              label: 'Gallery',
              description: 'Several images in a layout preset',
              schema: {
                layout: fields.select({
                  label: 'Layout',
                  options: [
                    { label: '2 side by side', value: 'two' },
                    { label: '2 on top + 1 full below', value: 'two-one' },
                    { label: '1 full on top + 2 below', value: 'one-two' },
                    { label: '3 in a row', value: 'three' },
                    { label: 'Masonry', value: 'masonry' },
                  ],
                  defaultValue: 'two-one',
                }),
                size: fields.select({ label: 'Size', options: sizeOptions, defaultValue: 'wide' }),
                images: fields.array(
                  fields.object({
                    src: ccImage(),
                    alt: fields.text({ label: 'Alt text' }),
                  }),
                  {
                    label: 'Images',
                    itemLabel: (props) => props.fields.alt.value || 'Image',
                  }
                ),
                caption: fields.text({ label: 'Caption' }),
              },
            }),

            PullQuote: block({
              label: 'Pull quote',
              schema: {
                quote: fields.text({ label: 'Quote', multiline: true }),
                cite: fields.text({ label: 'Attribution' }),
              },
            }),

            Callout: wrapper({
              label: 'Callout',
              description: 'Highlighted box for notes and tips',
              schema: {
                tone: fields.select({
                  label: 'Tone',
                  options: [
                    { label: 'Note', value: 'note' },
                    { label: 'Tip', value: 'tip' },
                    { label: 'Warning', value: 'warning' },
                  ],
                  defaultValue: 'note',
                }),
              },
            }),
          },
        }),
      },
    }),
  },
});
