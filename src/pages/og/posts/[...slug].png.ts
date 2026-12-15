import type { APIRoute } from 'astro';
import { getPosts } from '../../../utils/posts';
import { categoryFor } from '../../../constants/categories';
import { renderOg } from '../../../utils/render-og';

export async function getStaticPaths() {
  return (await getPosts()).map(post => ({
    params: { slug: post.id },
    props: {
      title: post.data.title,
      category: categoryFor(post.data.category).title,
      tags: post.data.tags,
    },
  }));
}

export const GET: APIRoute = ({ props }) => renderOg({
  title: props.title,
  category: props.category,
  tags: props.tags,
});
