import type { APIRoute } from 'astro';
import { getNavigationCounts } from '../utils/posts';

export const prerender = true;
export const GET: APIRoute = async () => new Response(
  JSON.stringify({ ...await getNavigationCounts(), revision: process.env.GITHUB_SHA ?? null }),
  { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
);
