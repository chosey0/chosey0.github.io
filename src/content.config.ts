import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { categorySlugs } from './constants/categories';
import { learningCategory, learningChapters } from './constants/learning';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/posts' }),
  schema: z.object({
    title: z.string().trim().min(1),
    description: z.string().trim().min(1).max(300),
    category: z.enum(categorySlugs),
    publishedAt: z.coerce.date(),
    updatedAt: z.coerce.date().optional(),
    tags: z.array(z.string().trim().min(1)).default([]),
    draft: z.boolean().default(false),
    chapter: z.number().int().min(1).max(learningChapters.length).optional(),
    section: z.number().int().positive().optional(),
  }).refine(data => !data.updatedAt || data.updatedAt >= data.publishedAt, {
    message: 'updatedAt must be on or after publishedAt',
    path: ['updatedAt'],
  }).refine(data => data.category === learningCategory
    ? data.chapter !== undefined && data.section !== undefined
    : data.chapter === undefined && data.section === undefined, {
    message: 'Splunk Learning posts require chapter and section; other categories omit them',
    path: ['chapter'],
  }),
});
export const collections = { posts };
