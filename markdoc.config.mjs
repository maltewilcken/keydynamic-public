import { defineMarkdocConfig, component } from '@astrojs/markdoc/config';

const dir = './src/components/content/';

export default defineMarkdocConfig({
  tags: {
    ImageFull: {
      render: component(dir + 'ImageFull.astro'),
      selfClosing: true,
      attributes: {
        src: { type: String },
        alt: { type: String },
        caption: { type: String },
        size: { type: String },
      },
    },
    ImageText: {
      render: component(dir + 'ImageText.astro'),
      attributes: {
        src: { type: String },
        alt: { type: String },
        side: { type: String },
      },
    },
    Columns: {
      render: component(dir + 'Columns.astro'),
    },
    Column: {
      render: component(dir + 'Column.astro'),
    },
    Gallery: {
      render: component(dir + 'Gallery.astro'),
      selfClosing: true,
      attributes: {
        layout: { type: String },
        size: { type: String },
        images: { type: Array },
        caption: { type: String },
      },
    },
    PullQuote: {
      render: component(dir + 'PullQuote.astro'),
      selfClosing: true,
      attributes: {
        quote: { type: String },
        cite: { type: String },
      },
    },
    Callout: {
      render: component(dir + 'Callout.astro'),
      attributes: {
        tone: { type: String },
      },
    },
  },
});
