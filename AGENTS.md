# AGENTS.md

## 1. Purpose and scope

This file is the primary instruction document for AI agents developing, maintaining, and publishing content for the chosey0 technical blog.

- Repository: `chosey0/chosey0.github.io`
- Production site: https://chosey0.github.io/
- Production branch: `main`
- Audience: junior Splunk engineers and readers learning practical IT and Splunk skills.
- Author perspective: a junior Splunk engineer documenting technical study, hands-on training, field experience, mistakes, lessons, and professional growth.

Apply these instructions throughout the repository. Follow the user's explicit task requirements and applicable higher-priority instructions. Read the relevant source files before making changes; the current implementation and configuration define the actual technical contracts.

Use `README.md` for development and deployment details, the technical blog writing guide for author-facing guidance, and the About page for the public description of the blog. Keep these documents consistent when changing an established policy.

## 2. Technology stack and repository layout

The site is a static Astro application hosted on GitHub Pages. Use Node.js 24 LTS, Astro, TypeScript, React, Markdown/MDX, Tailwind CSS v4, Shiki for syntax highlighting, Pagefind for full-text search, and GitHub Actions for CI and deployment. Open Graph images are generated at build time with `@napi-rs/canvas`.

Consult `package.json`, `astro.config.mjs`, and the workflow for actual versions and commands. Prefer existing dependencies and components. Do not introduce a new framework, server runtime, database, or external service without a task-related reason.

| Path | Responsibility |
| --- | --- |
| `src/content/posts/<category>/` | Markdown and MDX articles |
| `src/content.config.ts` | Content schema and metadata validation |
| `src/constants/categories.ts` | Category names, slugs, and descriptions |
| `src/constants/category-migration.json` | Legacy category and article URL mappings |
| `src/utils/posts.ts`, `src/utils/tags.ts` | Published content selection and tag grouping |
| `src/pages/` | Static routes, article listings, tag results, sitemap, and OG endpoints |
| `src/layouts/`, `src/components/` | Shared layouts and UI components |
| `src/styles/global.css` | Tailwind entry point, theme tokens, shared patterns, Markdown, and Shiki |
| [`docs/design-system.md`](docs/design-system.md) | Design tokens, responsive behavior, component ownership, and browser checks |
| `src/utils/render-og.ts` | Generated OG card design |
| `src/constants/seo.ts` | Public SEO and analytics configuration |
| `scripts/` | Font preparation and build/deployment verification |
| `.github/workflows/deploy.yml` | Build, validate, deploy, and verify the production site |
| `public/` | Static public assets, favicon, and robots.txt |

## 3. Agent workflow and scope control

- Determine the intended deliverable from the request, conversation context, and repository state. Inspect existing implementations and relevant documents before editing.
- Treat clear implementation requests as authorization to perform the requested reversible work. Complete the authorized task, including appropriate verification, rather than stopping at a plan or capability statement.
- For a review or proposal request, report findings and recommendations; do not implement unrelated changes or rewrite content without authorization.
- Resolve uncertainty through repository inspection first. Make reasonable, reversible decisions when the request is sufficiently clear. Ask only when a material ambiguity cannot be resolved or an action requires approval.
- Preserve existing user changes and established behavior outside the task scope. Avoid unnecessary refactoring, formatting churn, new dependencies, and speculative features.
- Use parallel investigation or delegated work when available and useful. Coordinate edits to avoid conflicting changes.
- Respect required approval boundaries and applicable safety and security requirements. Do not perform destructive changes, history rewrites, or external actions beyond the authorized scope. If a constraint blocks work, state the specific limitation and complete the safe, authorized portion.
- Report results in the user's language, identify files or commits when useful, and distinguish confirmed outcomes from assumptions, unverified behavior, and remaining blockers.

## 4. Editorial mission and category policy

The blog shares knowledge acquired through study and training and records the author's development as a Splunk engineer. Technical articles should help readers understand and apply concepts. Experience articles should communicate what actually happened, what was learned, and how the author intends to improve.

Choose exactly one category according to the article's primary purpose. Use tags for additional technical subjects and work types. Preserve the following category taxonomy unless the user requests a change.

| Category and slug | Scope | Recommended article structure |
| --- | --- | --- |
| 00. Splunk Learning (`00-splunk-learning`) | Structured public Splunk learning series across seven chapters | Overview; technical principle; examples; validation; caveats; references |
| 01. IT Fundamentals (`01-it-fundamentals`) | Linux, vi, networking, regular expressions, log formats, Syslog, SIEM, and related IT foundations | Overview; concept; explanation; practical examples; common mistakes; references |
| 02. Splunk (`02-splunk`) | Architecture, data flow, SPL, configuration files, deployment, administration, clustering, troubleshooting, and optimization | Overview; technical principle; configuration or usage; examples; validation; caveats; references |
| 03. Hands-on Labs (`03-hands-on-labs`) | Reproducible exercises, lab environments, technical experiments, practice questions, and certification preparation | Objective; prerequisites; setup and sample data; tasks; collapsed solutions and verification; lessons; references |
| 04. Engineering Journal (`04-engineering-journal`) | Deployment projects, maintenance, resident support, field technical support, and actual work experiences | Background; objective; work performed; problem and resolution; validation; knowledge gained; next learning tasks |
| 05. Retrospective (`05-retrospective`) | Work reflections, mistakes, lessons, personal opinions, learning methods, and career development | Context; experience; personal interpretation; strengths and shortcomings; lessons; improvement plan |


Use the recommended structures flexibly. Omit sections that do not serve the article. a standalone technical explanation of `props.conf` belongs in Splunk; a reproducible timestamp extraction exercise belongs in Hands-on Labs; an anonymized field support incident belongs in Engineering Journal; a personal reflection on mistakes during that incident belongs in Retrospective.

## 5. Post writing rules

### Titles and prefixes

- Write concise, descriptive titles that identify the central technical subject or experience. Aim for approximately 20–35 Korean characters where natural; clarity takes priority over a rigid limit.
- Splunk Learning titles use the plain subject title without a bracketed `[Splunk x.x]` prefix. Chapter and section numbers are rendered from metadata; chapter labels use `#01` through `#07`.
- For other categories, use one meaningful bracketed prefix, such as `[Linux]`, `[Network]`, `[Regex]`, `[Log]`, `[SIEM]`, `[Splunk]`, `[SPL]`, `[OJT]`, `[Project]`, `[Support]`, `[Troubleshooting]`, or `[Retrospective]`.
- For Hands-on Labs, use the actual subject prefix (for example, `[Linux]`, `[Regex]`, or `[SPL]`) and identify the article as a practical exercise in its title. Do not use the generic `[Lab]` prefix.
- Avoid redundant wording, inflated claims, clickbait, and long inventories of commands or configuration files in titles. General site documentation may use a straightforward unprefixed title.
- Preserve the article slug and URL when changing its title. Update references and link labels where appropriate.

### Metadata and files

Create articles under `src/content/posts/<category>/<slug>.md` or `.mdx`. Use stable, descriptive lowercase ASCII slugs with hyphens. The parent directory must match the category metadata.

```yaml
---
title: "[Splunk] Configuration File Precedence and btool"
description: "Learn how Splunk merges configuration files and how to verify effective settings with btool."
category: 02-splunk
publishedAt: "2026-12-15T16:00:00+09:00"
tags: [Splunk, conf, btool]
draft: false
---
```

This example uses English for illustration; write actual posts in the language requested by the user, with Korean as the default for this blog.

- Required fields: `title`, `description`, `category`, and `publishedAt`.
- Descriptions must contain 1–300 characters and accurately summarize the article.
- Use the actual original publication timestamp in ISO 8601 format with an explicit time zone, so posts published on the same day appear in chronological order. Do not reset it on edits. When migrating date-only metadata, preserve the original date and use verified first-publication history as the best available timestamp; do not invent an order within the same commit. The shared listing order is descending publication time, with post ID ascending for exact ties. Use `updatedAt` for substantive revisions when appropriate; it must be on or after `publishedAt`.
- `tags` defaults to an empty array; `draft` defaults to false. Drafts are excluded from the generated public site but remain visible in the public repository.
- Follow the schema in `src/content.config.ts`. Do not manually maintain duplicate metadata in generated output.
- Splunk Learning series posts must use `category: 00-splunk-learning` and numeric `chapter` (1–7) and `section` (positive integer) fields. Each published chapter/section pair must be unique. The learning category page orders posts by chapter and section; the homepage, other categories, and tags retain their existing chronological order. The canonical chapter definitions live in `src/constants/learning.ts`.

### Tags

Use a recommended 3–7 relevant tags per article. Reuse consistent labels for the same concept, such as `Linux`, `vi`, `Regex`, `PCRE`, `Splunk`, `SPL`, `Forwarder`, `btool`, `OJT`, `Project`, or `Technical Support`. Avoid near-duplicate or irrelevant tags.

Tag labels power exact tag matching across categories, with case and Unicode normalization handled by the shared utilities. A tag's display name and destination must remain consistent wherever it appears.

### Technical accuracy and reproducibility

- Prefer official documentation, version-specific product specifications, and reproducible experiments. Cite relevant sources with working links.
- State the product version, environment, prerequisites, and assumptions when they affect the result. Do not invent version information, command output, incident details, or test results.
- Distinguish actual observations, expected results, reconstructed examples, and unverified assumptions. Never claim that the author or agent ran an exercise or encountered an incident without supporting evidence.
- Explain the purpose and behavior of commands and configuration keys. Identify applicable paths, stanzas, execution context, required privileges, and verification methods when relevant.
- For Splunk, distinguish collection, forwarding, parsing, indexing, and search-time behavior. Identify the node and configuration scope involved. Do not imply that btool confirms runtime application when it only verifies merged settings on disk.
- For troubleshooting, describe symptoms, conditions, confirmed or suspected causes, the correction, and the validation result. Label unresolved causes explicitly.
- Use isolated, disposable lab environments. Avoid commands that overwrite or remove existing user data. Explain the scope of destructive commands and require appropriate safeguards in practical instructions.
- Verify sample logs, regex matches, SPL logic, code, configuration syntax, expected outputs, and command behavior as appropriate. Match the stated number of exercises and expected results. Treat a check in a different regex engine or environment as limited evidence.

### Hands-on Labs: tasks and answers

Keep the setup, prerequisites, sample data, and problem requirements visible. State what the learner needs to achieve without revealing the solution in the question text. Provide enough information to attempt each task independently or identify its dependency on earlier tasks.

Hide answer commands, key sequences, regex patterns, SPL solutions, correction notes, explanations, output, and final verification results inside closed native disclosure blocks. Use per-question or per-task disclosures where practical, or a logical group for an integrated configuration-file exercise. Place solution-specific learning notes inside a disclosure if they reveal answers.

Use the existing markup and CSS contract:

```html
<details class="lab-answer">
<summary>Answer and explanation</summary>

The solution, explanation, and verification belong here.

</details>
```

Use Korean summary labels in Korean articles. Keep blank lines around Markdown inside the disclosure. Do not add the `open` attribute. Preserve normal keyboard interaction, code highlighting, and copy controls within expanded answers.

### Experience and reflection

Preserve the author's perspective and voice. Write first-person work experiences only when supplied by the author. Separate confirmed events and technical findings from subjective interpretations. Avoid making hypothetical experience appear to be actual customer work. Do not speak on behalf of the employer, customers, or partners.

## 6. Language, structure, and readability

- Use the user's requested language; default to clear Korean for blog articles. Keep technical terms and literal syntax accurate. This instruction file is maintained in English.
- State the main point early. Use direct, precise language, active voice where natural, and coherent paragraphs. Explain unfamiliar terms at a level suitable for a junior engineer.
- Use headings in logical order, lists for genuinely parallel or sequential material, and tables for comparisons. Avoid unnecessary nesting, repetitive summaries, canned transitions, exaggerated wording, and decorative formatting.
- Use inline code for commands, paths, configuration keys, field names, expressions, and literal values. Use fenced code blocks with suitable language labels for multi-line examples.
- Highlight important concepts selectively with bold text. Preserve syntax, indentation, whitespace, and escaping in examples.
- Check Markdown and MDX rendering, especially tables containing pipes, regex backslashes, angle brackets, HTML, and range notation. Avoid unintended strikethrough from paired tildes by using explicit range wording or escaping.
- Link to relevant existing articles and authoritative references. Verify that link text describes the destination. Do not add fabricated sources.

## 7. Confidentiality and publication safety

These requirements apply to every article, draft, attachment, screenshot, code example, diagram, metadata field, filename, and commit.

| Information | Required treatment |
| --- | --- |
| Customers, employer, partners, contacts, project names, and work locations | Replace identifying details with fictional labels and remove unnecessary identifying context. |
| Real IP addresses, hostnames, domains, accounts, index names, and internal paths | Replace actual values with fictional examples. Prefer documentation IPv4 ranges `192.0.2.0/24`, `198.51.100.0/24`, and `203.0.113.0/24`, and domains such as `example.com`. |
| Internal system and network architecture | Recreate a simplified generic lab topology that does not reveal the original environment. |
| Raw work logs, customer configuration files, incident reports, tickets, and internal training materials | Do not reproduce originals. Extract only permitted technical concepts and create synthetic logs, example configurations, and original diagrams. Label synthetic examples. |
| Passwords, tokens, API keys, private keys, personal identifiers, and other credentials | Never publish actual values. Use clearly fictional placeholders when needed. |
| Screenshots and attachments | Inspect visible text, background, address bars, terminal prompts, file names, embedded metadata, and other identifying information. Recreate examples when necessary. |

Check whether combinations of seemingly anonymous details (dates, scale, topology, error messages, locations, or project descriptions) can identify an organization or system. Omit material when re-identification remains possible or publication permission is unclear. Comply with applicable employer policies, customer agreements, confidentiality obligations, and publication restrictions; anonymization alone does not authorize disclosure.

Sanitize material before writing it into the repository or committing it. Public drafts, Git history, pull requests, and build artifacts may expose content. Never use the public repository as temporary storage for sensitive originals. If exposure is discovered, avoid repeating the information and report the issue so authorized remediation can be arranged.

### Restricted OJT material

OJT is a separate restricted publication, not a public category. Never commit its Markdown, SVGs, generated pages, access tokens, or session secrets to this public repository, including drafts. The `private-ojt/` directory contains retired migration code only. Maintain and deploy OJT exclusively from the dedicated private repository through the authenticated Worker. The public branch histories were filtered to remove historical OJT source and image blobs. Old Git objects, pull request references, caches, and external copies may still exist. Never merge or push pre-cleanup history back into this repository.

## 8. UI and design contracts

Use [the design system guide](docs/design-system.md) and the relevant source files when changing shared UI. Update the guide and its browser checks when a design decision changes. Keep author-facing examples in the [writing guide](src/content/posts/04-engineering-journal/blog-guide.md) consistent with the rendered result.

Maintain the existing visual language and shared component architecture. Support light and dark themes, desktop and mobile layouts, accessible contrast, keyboard navigation, visible focus, and reduced-motion preferences.

- **Layout** — Keep header offsets and responsive breakpoints consistent across CSS and component logic. Close the mobile dialog when switching to the desktop sidebar. Check focus, scrolling and link activation after resizing with the menu open.
- **Splunk Learning** — Keep the category link and chapter toggle independent. Preserve stable chapter anchors, published counts, upcoming labels and the selected chapter in both menus. Derive the first, previous and next lessons from published chapter and section order. Avoid duplicate links in article prose.
- **Tags** — Use the shared `TagList.astro` component in post cards and article headers. In compact lists, show the first two unique tags and an accessible disclosure for the rest. Keep the complete list in article headers. Tags are rounded badges with technology-specific hover and focus colors. Clicking or tapping a badge navigates to its exact tag result page. Generate new tag routes automatically and preserve full result sets without the full-text search limit.
- **Answer disclosures** — Use `details.lab-answer` and `summary`. The initial state is closed. Preserve the internal Chevron icon, right/down state change, blue summary text in both themes, and clickable summary area. Prevent the default disclosure marker from protruding outside the component.
- **Article navigation** — Preserve the responsive table of contents, current section marker, reading progress, breadcrumbs, category navigation, syntax highlighting and copy controls. Keep wide tables and code independently scrollable.
- **Search** — Preserve Pagefind full-text search, highlighted results, keyboard navigation, Korean input composition and independent tag browsing. Do not index list pages as duplicate article content.
- **OG cards** — Generate white-background, 1200 × 630 PNG cards with dark text and emerald accents. Preserve the category, article title, branding, and up to four tags. Maintain Korean font support, text wrapping, and truncation for long titles. Use existing font preparation and verification scripts; do not commit generated font caches.
- **Tailwind CSS** — Keep component layout, responsive rules, and states in Astro and React utility classes. Use complete class strings in conditional branches so Tailwind can detect them. Keep `src/styles/global.css` as the single stylesheet. Define tokens with `@theme inline`, register any new template directories with `@source`, and use `@layer` with `@apply` for shared patterns and generated Markdown or Shiki elements. Preserve runtime values for tag hues, zoom geometry, and reading progress.
- **UI checks** — Preserve class and data hooks used by scripts and tests. Compare the same pages and viewports before and after style changes, including dark mode, keyboard focus, reduced motion, long Korean labels, and layout boundaries. Check the built site because an undetected utility may produce no CSS.

## 9. SEO, URLs, and visitor analytics

### SEO and URLs

- Preserve canonical URLs, meaningful titles and descriptions, Open Graph and Twitter metadata, article BlogPosting JSON-LD, and robots.txt.
- Generate sitemap entries from published articles, nonempty categories, and other established indexable pages. Keep drafts, legacy redirects, tag result pages, empty categories, privacy pages, and 404 pages out of the sitemap as applicable.
- Tag result pages remain `noindex` and contain all published articles carrying the normalized tag.
- When moving an article or category, update the directory, front matter, references, static routes, and relevant legacy mappings together. Preserve existing post URLs through direct redirects and maintain legacy OG image paths where needed. Avoid redirect chains.
- Generate post-specific OG images from current metadata. Use the default image for other pages. A successful deployment does not guarantee immediate refresh of external social preview caches.

### Visitor analytics and privacy

- Keep analytics opt-in and production-only. Do not load GTM, GA4, or associated tracking requests before explicit consent.
- Use the existing shared analytics implementation. GTM takes precedence when configured; avoid a duplicate GA4 loader or noscript iframe. Keep advertising consent denied and advertising personalization and Google Signals disabled as configured.
- Preserve the established consent flow unless the user requests a change: first-visit prompt, explicit Allow/Reject choices, stored decisions, re-prompt on a later navigation at least one hour after rejection, and manual consent changes from the privacy page. Rejection remains effective until explicit consent. Both the first-visit dialog and the manual privacy settings dialog require a choice and have no close icon or Escape dismissal. Keep the privacy notice accessible before a choice. Block backdrop dismissal and search shortcuts while consent is pending. Test withdrawal across tabs.
- Keep the privacy notice consistent with collection and withdrawal behavior. Do not introduce new trackers or collect raw search queries, customer information, credentials, or personal identifiers through analytics.
- Use existing public configuration variables for verification and measurement IDs. Do not store service-account keys, access tokens, or secrets in public variables or source code.
- Distinguish code integration from external account setup. Claim live measurement or search engine ownership verification only when actually confirmed.

## 10. Git, CI, and deployment

- Inspect the current branch, head commit, and relevant files before editing. Preserve concurrent work and use non-forced updates. Resolve conflicts carefully rather than overwriting newer changes.
- Use focused commits with descriptive English commit messages. Do not rewrite history, force-push, or include unrelated changes without explicit authorization.
- `main` is the production branch. An authorized publication or production change may be committed and pushed to main following the established workflow. Use isolated branches or pull requests when requested or when review is needed.
- GitHub Actions checks pull requests and deploys successful main builds to GitHub Pages. A source commit alone does not establish successful deployment.
- Keep source files as the source of truth. Do not manually edit `dist/`, generated search indexes, generated OG images, or cached fonts.
- When changing dependencies, follow the existing package management approach and preserve the lockfile if present. Review any newly generated lockfile and dependency changes before committing.
- Update operational documentation when a change materially alters the established workflow or public behavior.

## 11. Validation and completion criteria

Use checks proportionate to the change. Avoid tests that simply repeat the implementation or unrelated test churn.

For code, content, layout, search, or route changes, run the relevant existing commands or confirm them in the CI workflow:

```bash
# Install dependencies (use npm ci when a lockfile is present).
npm install
npm run check
npm run build
node scripts/check-seo.mjs

# Inspect the built site locally when a browser is available.
npm run preview
```

The build generates the static site and Pagefind index. Font preparation runs automatically before dev and build. Production deployment runs `node scripts/check-live-og.mjs` to verify live OG images, migrated paths, and tag results.

For affected features, inspect the following:

| Change | Verification |
| --- | --- |
| Article content | Valid front matter, correct category/path, readable Markdown/MDX, accurate examples, references, and anonymization |
| Labs | Visible tasks, closed solutions, readable code and expected results, working disclosure interaction |
| Tags | Article-header and list badges, hover/focus styles, exact tag destinations, complete published result sets |
| UI | Run the relevant [browser checks](docs/design-system.md) in both themes. Check the 1024px menu transition and 1280px article contents transition when layout changes. |
| SEO or routes | Canonical URLs, sitemap inclusion/exclusion, metadata, redirects, OG image availability |
| Analytics | No tracking before consent, granted/rejected/revoked behavior, production-origin guard, and no duplicate loader |
| Production release | Successful CI build, successful Pages deployment, and relevant live checks |

For documentation-only changes, verify the actual file content, intended scope, and committed state; a full local site rebuild is not necessary solely to validate prose. Check triggered CI status when available.

Do not claim that a test passed unless its result was observed. A passing static check is not proof of browser rendering or actual user interaction. If a browser, runtime, external account, or CI result is unavailable, state that limitation explicitly. Report the actual commit, build, deployment, and live verification status separately whenever relevant.

A task is complete when the authorized changes are applied, the appropriate available checks have passed, and any remaining limitations are accurately communicated.
