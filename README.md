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
| `PUBLIC_GTM_CONTAINER_ID` | Optional override of the registered GTM container ID (GTM-PHZJ4D5X) |
| `PUBLIC_GA4_MEASUREMENT_ID` | Optional override of the registered GA4 measurement ID (G-WWH4NSHRBT); direct tag is suppressed when GTM is configured |

5. Run the Build and deploy Astro workflow on main (workflow_dispatch) after changing variables. A variable change alone does not rebuild the site.
6. Verify ownership in both search consoles and submit `https://chosey0.github.io/sitemap.xml` (Google may accept just sitemap.xml). Use URL inspection to check representative articles.
7. Open the published site, grant analytics in the first-visit modal or via the settings button on the privacy page, then confirm page_view in GA4 Realtime. Test rejection and withdrawal in a fresh browser and confirm the Google tag is not loaded without opt-in. The tag is disabled on non-production origins. With GTM, configure and publish a Google tag for the GA4 measurement ID in the container; the container ID alone does not enable GA4 data collection. Consent choice is stored in the browser.

These identifiers are public and embedded in the built site. Never supply service-account keys, client secrets or API tokens in these variables. Review the privacy notice and actual GA4 retention, sharing and processing settings before enabling collection.

### Google Tag Manager

The registered container is `GTM-PHZJ4D5X` and the GA4 measurement ID is `G-WWH4NSHRBT`. The common head initializes a single Google tag only after analytics opt-in; a modal opens on the first landing page for undecided visitors (including search traffic with a missing referrer). A denial is saved with its timestamp; after one hour, the next page navigation or reload can display the prompt again. Analytics remains disabled until explicit consent. A new denial restarts the one-hour interval. Legacy denials without timestamps receive a full hour from their first visit after this update. Escape does not dismiss the modal. The modal has no X button; visitors can close it by choosing Allow or Reject. Ordinary pages do not display a separate settings button; the footer privacy link leads to the privacy page where visitors can reopen settings at any time. The privacy page never opens the modal automatically. Do not paste a second Google tag into posts or layouts. The GTM loader takes precedence over direct GA4 loading to avoid duplicate page views.

In [Tag Manager](https://tagmanager.google.com/), add a Google tag using `G-WWH4NSHRBT` (or check that the existing tag already uses this ID), select Initialization - All Pages, disable advertising features, preview the site after granting analytics consent, and publish the container. Use only analytics tags covered by the site's notice; arbitrary third-party or advertising tags require separate review and consent. Confirm in GA4 Realtime that a page view arrives once, and confirm no GTM request before consent or after withdrawal. Do not enable a noscript iframe, which would bypass the site's opt-in.

### Open Graph images

Each published post generates a 1200 × 630 PNG at `/og/posts/<post-id>.png` during Astro build, using the title, category and up to four tags. Other pages use `/og/default.png`. Draft posts do not generate images. The design uses the blog's dark palette and emerald accent, with measured text wrapping and size adjustment for long Korean titles. The final line is shortened if it cannot fit.

`npm run build` and `npm run dev` automatically download the Korean Noto Sans CJK regular and bold OTF faces from the pinned official Sans2.004 release commit into `.og-fonts/`, verify the Git blob hashes, and register the files directly with the canvas renderer. The first build needs internet access; verified local copies are reused. System font discovery is not required. The renderer uses `@napi-rs/canvas` at build time; no image rendering service or browser-side JavaScript is required. The SEO check validates generated PNG headers, dimensions, paths, and per-post metadata. Social platforms may cache previously shared cards.
