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
