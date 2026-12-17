# OJT private repository migration

**Status:** staged code only. This public repository no longer deploys the restricted Worker. Its current deployed version remains available at the existing authenticated origin. Do not commit restricted Markdown, SVGs, generated HTML, tokens, or credentials here.

## Target

Create a new personal repository `chosey0/splunk-ojt` with **Private** visibility and an initial README on `main`. Confirm the repository is accessible to the connected GitHub integration before transferring content. Do not fork or change the visibility of the existing public blog.

Transfer the following to the **root of the private repository**, not to the public repository:

- `private-ojt/{package.json,worker.mjs,worker.test.mjs,ui.mjs,ui.test.mjs,prepare.mjs,deploy.mjs,wrangler.jsonc}` → same filenames at root.
- `private-ojt/private-workflow.yml` → `.github/workflows/deploy-private-ojt.yml`.
- `private-ojt/private-gitignore.txt` → `.gitignore`.
- Recover the 11 original Markdown files from `src/content/posts/06-ojt/` and 19 SVGs from `public/images/ojt/` at commit `5ed80ce76a953a3fb8abb2d1f40e24a1ce16d1ce`, preserving their bytes and names. Store them in `content/posts/` and `content/images/` respectively.
- Add the reviewed revised Markdown separately as `content/posts/revised-01.md`, preserving the 11 originals. Record the actual publication date/time when publishing.
- Add a private README describing source management and deployment.

The new repository stores content under version control. No article-specific secret or historical public Git dependency is required. The prepared workflow only runs for a private repository on main, builds the assets from committed private sources, and does not upload any artifacts. Keep the existing Worker name, HTTPS origin, assets binding, token hash, and authentication behavior.

## One-time secrets

In the new repository's Settings → Secrets and variables → Actions, register the existing `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `OJT_ACCESS_TOKEN`. GitHub repository secrets do not transfer automatically; never write their values into Git or chat. Using the same owner token preserves the existing sharing URL. If the original API token is unavailable, issue a replacement with the same restricted Worker permissions.

## Cutover verification

Verify that the private repository remains private, the 11 original articles and 19 diagrams match the migration snapshot, the revised article builds, unit tests pass, Cloudflare deploy succeeds, and all protected routes return 401 without a session and 200 with a valid session. The public Astro blog remains on its separate Pages workflow. Do not re-enable its old private Worker deployment after cutover.

The original public Git history is still accessible; cleaning it requires separate review and approval. Valid link holders can copy content.

## Previous workflow

The last public deployment definition and source transport remain in the Git history at `e2f181fb5d634ca1468a79a91b35a0c8550d6abd` for reversible recovery. That workflow required an article-specific secret which was not registered; its last attempt stopped before deploying. It has been removed from active workflows to prevent conflicting deployments during migration.
