# chosey0 | Tech Blog

Astro static site for https://chosey0.github.io/.

## Development

Use Node.js 24 LTS. Run `npm install`, `npm run check`, and `npm run dev`. Run `npm run build` followed by `npm run preview` to test Pagefind with the generated site. Commit the generated `package-lock.json` for reproducible builds.

## Publishing

In GitHub Settings → Pages → Build and deployment, set Source to GitHub Actions. Push to main to deploy after the build succeeds. The workflow also checks pull requests without deploying them.

Write Markdown or MDX in `src/content/posts/<category>/`. Category must match the directory; set `draft: true` to omit a post from the generated site. Public repository drafts are still visible as source. Save public images in `public/images/` and reference them via `/images/...`.

The Jekyll guide and About page have been migrated; the original Jekyll files remain in the repository history. Do not commit company or customer information, actual private logs, internal addresses, tokens, or credentials.
