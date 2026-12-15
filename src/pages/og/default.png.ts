import type { APIRoute } from 'astro';
import { renderOg } from '../../utils/render-og';

export const GET: APIRoute = () => renderOg({
  title: 'Splunk Engineer 기술 블로그',
  category: 'Technical notes',
  tags: ['Splunk', 'Linux', 'Network', 'SIEM'],
});
