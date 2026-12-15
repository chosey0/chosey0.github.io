# chosey0 | Tech Blog

Astro static site for https://chosey0.github.io/.

## Development

Use Node.js 24 LTS. Run `npm install`, `npm run check`, and `npm run dev`. Run `npm run build` followed by `npm run preview` to test Pagefind with the generated site. Commit the generated `package-lock.json` for reproducible builds.

## Publishing

In GitHub Settings → Pages → Build and deployment, set Source to GitHub Actions. Push to main to deploy after the build succeeds. The workflow also checks pull requests without deploying them.

Write Markdown or MDX in `src/content/posts/<category>/`. Category must match the directory; set `draft: true` to omit a post from the generated site. Public repository drafts are still visible as source. Save public images in `public/images/` and reference them via `/images/...`.

The Jekyll guide and About page have been migrated; the original Jekyll files remain in the repository history. Do not commit company or customer information, actual private logs, internal addresses, tokens, or credentials.

## SEO and visitor analytics

- Sitemap: https://chosey0.github.io/sitemap.xml (generated from published posts and non-empty categories).
- Robots: https://chosey0.github.io/robots.txt
- Every page has a canonical URL and descriptive metadata; posts have BlogPosting JSON-LD. Empty categories, privacy and 404 pages use noindex. Old redirect URLs and drafts are excluded from the sitemap.
- The CI build checks generated sitemap URLs and post metadata with `node scripts/check-seo.mjs`.

### Service setup (site owner)

1. [Google Search Console](https://search.google.com/search-console/): add the URL-prefix property `https://chosey0.github.io/`. Choose HTML tag verification and copy only its content value.
2. [Naver Search Advisor](https://searchadvisor.naver.com/): register the same site URL, choose HTML tag verification and copy only its content value.
3. [Google Analytics](https://analytics.google.com/): create a GA4 property and a Web data stream for the site. Set the reporting timezone to Asia/Seoul and copy its G- measurement ID. Review/disable enhanced measurement options that are unnecessary (especially site search, form interactions and outbound links if their parameters may contain personal information). Keep advertising integrations and Google Signals disabled unless intentionally configured with appropriate notices and consent.
4. In [repository Actions variables](https://github.com/chosey0/chosey0.github.io/settings/variables/actions), create the following repository variables (not secrets):

| Name | Value |
| --- | --- |
| `PUBLIC_GOOGLE_SITE_VERIFICATION` | Google HTML meta tag content |
| `PUBLIC_NAVER_SITE_VERIFICATION` | Naver HTML meta tag content |
| `PUBLIC_GA4_MEASUREMENT_ID` | GA4 web stream measurement ID (G-...) |

5. Run the Build and deploy Astro workflow on main (workflow_dispatch) after changing variables. A variable change alone does not rebuild the site.
6. Verify ownership in both search consoles and submit `https://chosey0.github.io/sitemap.xml` (Google may accept just sitemap.xml). Use URL inspection to check representative articles.
7. Open the published site, grant analytics in the footer, then confirm page_view in GA4 Realtime. Test rejection and withdrawal in a fresh browser and confirm the Google tag is not loaded without opt-in. GA4 is disabled when the measurement ID is missing or the page is not on the production origin. Consent choice is stored in the browser.

These identifiers are public and embedded in the built site. Never supply service-account keys, client secrets or API tokens in these variables. Review the privacy notice and actual GA4 retention, sharing and processing settings before enabling collection.
