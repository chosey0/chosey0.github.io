import { getCollection, type CollectionEntry } from 'astro:content';
import { groupBy, orderBy } from 'es-toolkit';
import { categories, type CategorySlug } from '../constants/categories';
import { learningCategory, learningChapters } from '../constants/learning';
import { tagKey, tagSlug, uniqueTags } from './tags';

export type Post = CollectionEntry<'posts'>;
export function postUrl(post: Post): string {
  return '/posts/' + post.id + '/';
}
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('posts');
  const learningSections = new Set<string>();
  for (const post of posts) {
    if (post.id.split('/')[0] !== post.data.category) {
      throw new Error('Post directory must match category: ' + post.id);
    }
    if (post.data.category === learningCategory && !post.data.draft) {
      const section = `${post.data.chapter}.${post.data.section}`;
      if (learningSections.has(section)) throw new Error('Duplicate Splunk Learning section: ' + section);
      learningSections.add(section);
    }
  }
  return orderBy(posts.filter(post => !post.data.draft), [post => post.data.publishedAt.getTime(), post => post.id], ['desc', 'asc']);
}
export async function groupPosts() {
  const grouped = groupBy(await getPosts(), post => post.data.category);
  return categories.map(category => ({ ...category, posts: grouped[category.slug] ?? [] }));
}
// Count the same published collection for every page, regardless of its active category.
export async function getNavigationCounts() {
  const counts: Record<string, number> = Object.fromEntries(categories.map(category => [category.slug, 0]));
  const chapterCounts: Record<number, number> = Object.fromEntries(learningChapters.map(chapter => [chapter.number, 0]));
  for (const { data } of await getPosts()) {
    counts[data.category] = (counts[data.category] ?? 0) + 1;
    if (data.category === learningCategory && data.chapter) {
      chapterCounts[data.chapter] = (chapterCounts[data.chapter] ?? 0) + 1;
    }
  }
  return { counts, chapterCounts };
}
export async function getPostsByCategory(slug: CategorySlug): Promise<Post[]> {
  return (await getPosts()).filter(post => post.data.category === slug);
}

export interface TagGroup {
  tag: string;
  slug: string;
  posts: Post[];
}

export async function groupPostsByTag(): Promise<TagGroup[]> {
  const groups = new Map<string, TagGroup>();
  for (const post of await getPosts()) {
    for (const tag of uniqueTags(post.data.tags)) {
      const key = tagKey(tag);
      const group = groups.get(key) ?? { tag, slug: tagSlug(tag), posts: [] };
      group.posts.push(post);
      groups.set(key, group);
    }
  }
  return Array.from(groups.values());
}
