import type { APIRoute } from 'astro';
import { getPosts } from '../../../utils/posts';
import { categoryFor } from '../../../constants/categories';
import { renderOg } from '../../../utils/render-og';
import migration from '../../../constants/category-migration.json';

export async function getStaticPaths() {
  return (await getPosts()).flatMap(post => {
    const props = {
      title: post.data.title,
      category: categoryFor(post.data.category).title,
      tags: post.data.tags,
    };
    const aliases = Object.entries(migration.posts).filter(([, target]) => target === post.id).map(([alias]) => alias);
    return [post.id, ...aliases].map(slug => ({ params: { slug }, props }));
  });
}

export const GET: APIRoute = ({ props }) => renderOg({
  title: props.title,
  category: props.category,
  tags: props.tags,
});
