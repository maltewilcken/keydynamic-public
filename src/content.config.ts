import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdoc}', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    summary: z.string().optional(),
    // Editorial fields (see src/lib/publishing.ts); missing on older posts.
    status: z.enum(['draft', 'review', 'published']).optional(),
    publishAt: z.union([z.string(), z.date()]).nullish(),
  }),
});

export const collections = { posts };
