import type { APIRoute } from 'astro';
import { getCategoryCounts } from '../utils/posts';

export const prerender = true;
export const GET: APIRoute = async () => new Response(
  JSON.stringify({ counts: await getCategoryCounts(), revision: process.env.GITHUB_SHA ?? null }),
  { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
);
