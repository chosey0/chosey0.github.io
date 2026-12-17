# Restricted OJT deployment (owner only)

The public Astro blog and this private publication are separate. This directory holds deployment code only. Do not commit private Markdown, SVGs, built HTML, access links, or credentials. Production deployment is performed by the separate GitHub Actions workflow.

## GitHub Actions deployment

Repository Actions secrets:
- `CLOUDFLARE_API_TOKEN` (account-scoped Worker deployment permissions)
- `CLOUDFLARE_ACCOUNT_ID`
- `OJT_ACCESS_TOKEN` (owner-generated 32 random bytes encoded as 43 base64url characters)
- `OJT_REVISED_POST_01` (complete UTF-8 Markdown including front matter; temporary private source delivery for the first revised article; do not commit it to this public repository)

The workflow runs on changes to this directory or its own workflow file on main, or on manual dispatch. The initial bootstrap used a disposable token. Subsequent deployments require the owner’s `OJT_ACCESS_TOKEN`; a missing or malformed secret aborts deployment before replacing the live Worker. Update the secret and run the workflow to rotate the sharing link.

The deploy script passes only the token hash to Cloudflare, using a temporary mode-0600 file that it deletes after use. Neither the token nor the session cookie is printed, stored in Git, or included in public build artifacts. The owner retains the original token privately; append it after `/#token=` on the Worker origin. Replacing the secret and redeploying revokes existing links and sessions.

The build recovers all eleven original articles and nineteen diagrams from the historical snapshot. The revised article is added separately from the required Actions secret. If the secret is absent, the workflow stops before replacing the live site. Register the full Markdown as the secret and rerun the deployment; the original articles are preserved. For a growing series, migrate to a dedicated private source repository rather than accumulating article secrets. No new restricted originals may be committed here. Before removing old Git history or adding new private material, transfer the sources to a private repository and update the build to use that private source. Do not publish recovered content as Actions artifacts or use public build logs to share tokens.

## 1. Recover and store private inputs

Use a trusted local checkout with Node.js 24 and Git. The owner should supply the exact pre-removal commit SHA. From the repository root:

```bash
cd private-ojt
npm install --ignore-scripts
npm test
node prepare.mjs --recover <PRE_REMOVAL_COMMIT_SHA>
```

Replace the placeholder with the actual commit SHA; do not type angle brackets. The tool copies the original articles and diagrams into ignored `content/` and renders a private `assets/` directory. Both directories contain readable material; keep them in private encrypted storage and do not upload them to GitHub Pages. For future edits, use the private source directory or a private repository; regenerate after moving the old generated assets directory outside the project. This recovery step does not remove historical GitHub exposure.

## 2. Provision Cloudflare Worker

Use a Cloudflare account authorized by the owner. Install a current supported Wrangler CLI from the official documentation, authenticate with `wrangler login`, and deploy from this directory using `wrangler deploy`. Review any plan or cost before activation. The Worker denies all content until its server secret is configured, and `run_worker_first: true` forces all static asset requests through the authentication handler. Preview URLs are disabled. Never use a separate public static assets deployment.

Generate a fresh random token locally and keep it in a password manager. The second output line is the SHA-256 hash; only the hash is configured as a Worker secret.

```bash
node --input-type=module -e 'import {randomBytes,createHash} from "node:crypto"; const t=randomBytes(32).toString("base64url"); console.log(t); console.log(createHash("sha256").update(t).digest("hex"));'
wrangler secret put OJT_TOKEN_SHA256
```

Paste the hash (second line) at the secret prompt. Do not place either value in source files, shell arguments, logs, or public messages. The sharing link uses the actual deployed HTTPS Worker origin followed by `/#token=<FIRST_LINE_TOKEN>`. The fragment is exchanged via a same-origin POST for a signed HttpOnly session cookie valid for 24 hours. The browser removes the fragment. All content and diagrams require a valid session. Rotating the token hash invalidates previous links and sessions. Share the link only through trusted channels.

## UI layout

The private UI uses a minimal, responsive single-column layout in `ui.mjs`. The overview lists chapters newest-first in plain rows separated by rules. A start link and previous/next links follow learning order. Article headings generate a collapsible table of contents, code blocks show language labels, and tables scroll on narrow screens. The neutral palette uses the public blog's green accent sparingly and follows the browser's light/dark preference. No external fonts, analytics, or authenticated-page JavaScript are needed. Unauthenticated browser documents use a minimal centered 401 error screen inspired by GitHub Pages' error layout, without article metadata or navigation to protected content. The root and category entry retain the nonce-protected token exchange. SVG and API errors return plain text. All error responses retain their original HTTP status and security headers.

## 3. Verify before sharing

Run the included local unit tests (`npm test`). After deployment, verify with a separate browser profile and with direct HTTP requests: anonymous article, category, SVG and HEAD requests return 401 (root and category may return only a generic login page); a valid link reveals the private category with all expected chapters and images; tampered tokens and cookies fail; responses include no-store and noindex headers; changing the hash invalidates the old session. Check the public GitHub Pages sitemap, old OJT pages, images, and OG URLs are absent. No public analytics or search index is used in the private site. Inspect the Cloudflare deployment configuration to ensure every route executes the Worker.

A bearer link can be forwarded or used by an automated client; it cannot prevent authorized recipients from copying content. The previously public Git history, caches, forks, and copies require separate remediation. Do not rewrite public Git history or change repository visibility without specific approval and a backup. See GitHub's sensitive data removal guidance.

## References

- https://developers.cloudflare.com/workers/static-assets/binding/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://developers.cloudflare.com/workers/wrangler/configuration/
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository
