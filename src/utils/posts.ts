import { getCollection, type CollectionEntry } from 'astro:content';
import { groupBy, orderBy } from 'es-toolkit';
import { categories, type CategorySlug } from '../constants/categories';
import { tagKey, tagSlug, uniqueTags } from './tags';

export type Post = CollectionEntry<'posts'>;
export function postUrl(post: Post): string {
  return '/posts/' + post.id + '/';
}
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('posts');
  for (const post of posts) {
    if (post.id.split('/')[0] !== post.data.category) {
      throw new Error('Post directory must match category: ' + post.id);
    }
  }
  // Batch-published OJT chapters share a real publication timestamp.
  // Use chapter number as the tie-breaker, without altering publication metadata.
  return orderBy(posts.filter(post => !post.data.draft), [
    post => post.data.publishedAt.getTime(),
    post => post.data.category,
    post => Number(post.id.match(/^06-ojt\/(\d+)-/)?.[1] ?? 0),
    post => post.id,
  ], ['desc', 'asc', 'desc', 'asc']);
}
export async function groupPosts() {
  const grouped = groupBy(await getPosts(), post => post.data.category);
  return categories.map(category => ({ ...category, posts: grouped[category.slug] ?? [] }));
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
