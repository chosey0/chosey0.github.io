import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';

const spl = JSON.parse(readFileSync(new URL('./src/syntax/spl.json', import.meta.url), 'utf8'));

export default defineConfig({
  site: 'https://chosey0.github.io',
  output: 'static',
  trailingSlash: 'always',
  redirects: {
    '/category/01-linux': '/category/01-infrastructure/',
    '/category/02-network': '/category/01-infrastructure/',
    '/category/03-log-siem': '/category/02-log-siem/',
    '/category/04-splunk-fundamentals': '/category/03-splunk-fundamentals/',
    '/category/06-splunk-architecture': '/category/03-splunk-fundamentals/',
    '/category/05-spl': '/category/04-spl/',
    '/category/07-splunk-deployment': '/category/05-splunk-administration/',
    '/category/08-splunk-administration': '/category/05-splunk-administration/',
    '/category/09-splunk-troubleshooting': '/category/06-splunk-troubleshooting/',
    '/category/10-splunk-certification': '/category/07-splunk-certification/',
    '/category/11-work-log': '/category/08-work-log/',
    '/category/12-project-retrospective': '/category/08-work-log/',
    '/posts/05-spl/sample-spl-pipeline': '/posts/04-spl/sample-spl-pipeline/',
    '/posts/12-project-retrospective/blog-guide': '/posts/08-work-log/blog-guide/',
  },
  integrations: [react(), mdx()],
  vite: { plugins: [tailwindcss()] },
  markdown: {
    syntaxHighlight: 'shiki',
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
      langs: [spl],
      langAlias: { conf: 'ini' },
      wrap: false,
    },
  },
});
