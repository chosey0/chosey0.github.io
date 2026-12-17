# chosey0 | Tech Blog

Astro static site for https://chosey0.github.io/.

## Development

Use Node.js 24 LTS. Run `npm install`, `npm run check`, and `npm run dev`. Run `npm run build` followed by `npm run preview` to test Pagefind with the generated site. Commit the generated `package-lock.json` for reproducible builds.

## 디자인 시스템과 화면 검증

Astro와 React 컴포넌트에 Tailwind CSS v4 유틸리티를 사용합니다. [global.css](src/styles/global.css)는 공통 스타일 진입점입니다. 색상과 글꼴은 `@theme inline`에 연결하고, 여러 화면에서 공유하는 패턴이나 Markdown과 Shiki가 생성한 요소는 `@layer`에서 관리합니다. 새 컴포넌트 경로를 추가하면 `@source` 범위도 확인합니다.

- [디자인 시스템 유지보수 가이드](docs/design-system.md)에서 색상 변수, 글자 크기, 반응형 레이아웃, 화면별 담당 파일과 검증 절차를 확인할 수 있습니다.
- [기술 블로그 작성 가이드](src/content/posts/04-engineering-journal/blog-guide.md)는 목차, 표, 태그, 실습 정답을 작성하는 방법을 설명합니다. 학습 글의 이전·다음 편은 글의 챕터와 절 번호로 자동 연결합니다.
- 화면을 수정하면 `npm run check`, `npm run build`, `node scripts/check-seo.mjs`를 실행하고 `npm run preview`에서 변경한 경로를 확인합니다. 메뉴를 연 채 화면을 넓히는 동작과 키보드 이동은 브라우저에서 검사합니다. 방문 분석 팝업은 운영 주소에서만 자동으로 열립니다.

## Publishing

In GitHub Settings → Pages → Build and deployment, set Source to GitHub Actions. Push to main to deploy after the build succeeds. The workflow also checks pull requests without deploying them.

Write Markdown or MDX in `src/content/posts/<category>/`. Category must match the directory; set `draft: true` to omit a post from the generated site. Public repository drafts are still visible as source. Save public images in `public/images/` and reference them via `/images/...`.

The Jekyll guide and About page have been migrated; the original Jekyll files remain in the repository history. Do not commit company or customer information, actual private logs, internal addresses, tokens, or credentials.

## 카테고리와 작성 원칙

| 카테고리 | 작성 목적 |
| --- | --- |
| 00. Splunk Learning (`00-splunk-learning`) | Splunk의 7개 챕터를 순서대로 학습하는 연재 글을 정리합니다. |
| 01. IT Fundamentals (`01-it-fundamentals`) | Linux, 네트워크, 정규표현식, 로그 및 SIEM의 기초 지식을 정리합니다. |
| 02. Splunk (`02-splunk`) | Splunk 아키텍처, SPL, 설정 파일, 구축, 운영 및 장애 해결 방법을 정리합니다. |
| 03. Hands-on Labs (`03-hands-on-labs`) | 실습 환경, 재현 절차, 기술 검증, 실행 결과 및 자격증 준비를 기록합니다. |
| 04. Engineering Journal (`04-engineering-journal`) | 구축 프로젝트, 상주 업무 지원, 기술지원 및 실무 경험을 기록합니다. |
| 05. Retrospective (`05-retrospective`) | 업무 후기, 실수와 교훈, 개인적인 생각 및 엔지니어로서의 성장 과정을 기록합니다. |


글의 주된 목적에 따라 카테고리를 하나 선택하고, Linux, SPL, OJT, Project, Technical Support, Troubleshooting 등의 세부 주제는 태그로 관리한다.

게시글 목록은 최초 발행 시각을 기준으로 최신순으로 표시한다. 발행 시각이 같으면 게시글 ID 오름차순으로 정렬한다. `00. Splunk Learning` 카테고리 페이지는 예외로 챕터 번호(1~7)와 절 번호 순서로 표시한다. 연재 글은 `src/content/posts/00-splunk-learning/`에 작성하고 front matter에 `category: 00-splunk-learning`, `chapter: 1`, `section: 1`처럼 숫자 메타데이터를 지정한다. 챕터 이름과 순서는 `src/constants/learning.ts`에서 관리한다. 연재 제목에는 `[Splunk x.x]` 접두어를 붙이지 않으며, 챕터는 `#01`~`#07` 형식으로 표시한다.

태그는 게시물 목록과 본문에서 클릭할 수 있는 배지로 표시한다. 마우스 오버 및 키보드 포커스 시 기술별 색상이 강조되며, `/tags/<slug>/`에는 해당 태그가 지정된 모든 공개 글을 최신순으로 표시한다. 대소문자와 유니코드 정규화만 통일하여 완전 일치로 검색하며, 새로운 태그 페이지는 빌드 시 자동 생성된다. 태그 결과 페이지는 중복 목록 색인을 줄이기 위해 noindex로 처리하고 사이트맵에서 제외한다.

## 제한 공개 교육 자료

OJT는 별도 비공개 저장소에서 관리하고 인증된 Worker로 배포한다. 공개 사이트의 카테고리 및 검색 대상에서 제외하며, 원본과 인증 정보는 이 저장소에 커밋하지 않는다. 기존 브랜치 이력은 정리했으나 GitHub의 이전 객체 및 제3자 사본은 남을 수 있다.

## 공개 글 작성 및 정보 보호 원칙

- 고객사, 소속 조직, 담당자, 업무 장소 등 식별 가능한 정보는 공개하지 않는다. 고객사 A, 엔지니어 B 등 가상의 명칭으로 바꾸고 여러 단서를 조합해 실제 조직을 추정할 수 없는지 확인한다.
- 실제 IP 주소, 호스트명, 도메인, 계정명, 인덱스명, 파일 경로와 내부 시스템 구성은 가상의 값과 단순화한 실습 구성으로 대체한다. 문서용 IPv4 주소(192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) 및 example.com 같은 예시 도메인을 우선 사용한다.
- 원본 업무 로그, 고객사 설정 파일, 내부 교육 자료, 장애 보고서 및 화면 캡처를 그대로 공개하지 않는다. 기술 설명에 필요한 구조와 재현 조건만 추출하여 가상 로그, 예제 설정 및 새로 만든 도식으로 재구성한다. 가상 데이터임을 명시한다.
- 비밀번호, 토큰, API 키, 인증서 개인 키 및 개인 식별 정보는 예시에서도 원본을 사용하지 않는다. 화면 캡처의 배경, 주소창, 터미널 프롬프트, 파일 메타데이터, 첨부 파일도 확인한다.
- 고객사 또는 소속 조직의 공개 허용 범위, 계약 및 보안 정책을 준수한다. 익명화 후에도 공개할 수 없는 내용은 게시하지 않는다.
- 기술 지식은 공식 문서 및 재현 가능한 실습 결과를 근거로 작성하고, 업무 경험과 개인적인 의견은 사실 및 검증 결과와 구분한다.
- 공개 GitHub 저장소에서는 draft: true인 글과 Git 이력도 열람될 수 있다. 익명화와 검토는 게시 또는 커밋 전에 수행한다. 민감 정보가 포함된 원본은 저장소에 넣지 않는다.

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
7. Open the published site, grant analytics in the first-visit dialog or via the settings button on the privacy page, then confirm page_view in GA4 Realtime. Test rejection and withdrawal in a fresh browser and confirm the Google tag is not loaded without opt-in. The tag is disabled on non-production origins. With GTM, configure and publish a Google tag for the GA4 measurement ID in the container; the container ID alone does not enable GA4 data collection. Consent choice is stored in the browser.

These identifiers are public and embedded in the built site. Never supply service-account keys, client secrets or API tokens in these variables. Review the privacy notice and actual GA4 retention, sharing and processing settings before enabling collection.

### Google Tag Manager

The registered container is `GTM-PHZJ4D5X` and the GA4 measurement ID is `G-WWH4NSHRBT`. The common head initializes a single Google tag only after analytics opt-in; a consent dialog opens on the first landing page for undecided visitors (including search traffic with a missing referrer). A denial is saved with its timestamp; after one hour, the next page navigation or reload can display the prompt again. Analytics remains disabled until explicit consent. A new denial restarts the one-hour interval. Legacy denials without timestamps receive a full hour from their first visit after this update. Visitors choose Allow or Reject to continue reading. Neither Escape nor clicking the backdrop dismisses the dialog. The privacy notice remains accessible before a choice. Ordinary pages do not display a separate settings button; the footer privacy link leads to the privacy page where visitors can reopen settings at any time. The privacy page never opens the modal automatically. Do not paste a second Google tag into posts or layouts. The GTM loader takes precedence over direct GA4 loading to avoid duplicate page views.

In [Tag Manager](https://tagmanager.google.com/), add a Google tag using `G-WWH4NSHRBT` (or check that the existing tag already uses this ID), select Initialization - All Pages, disable advertising features, preview the site after granting analytics consent, and publish the container. Use only analytics tags covered by the site's notice; arbitrary third-party or advertising tags require separate review and consent. Confirm in GA4 Realtime that a page view arrives once, and confirm no GTM request before consent or after withdrawal. Do not enable a noscript iframe, which would bypass the site's opt-in.

### Open Graph images

Each published post generates a 1200 × 630 PNG at `/og/posts/<post-id>.png` during Astro build, using the title, category and up to four tags. Other pages use `/og/default.png`. Draft posts do not generate images. The design uses a white background, dark text and an emerald accent, with measured text wrapping and size adjustment for long Korean titles. The final line is shortened if it cannot fit.

`npm run build` and `npm run dev` automatically download the Korean Noto Sans CJK regular and bold OTF faces from the pinned official Sans2.004 release commit into `.og-fonts/`, verify the Git blob hashes, and register the files directly with the canvas renderer. The first build needs internet access; verified local copies are reused. System font discovery is not required. The renderer uses `@napi-rs/canvas` at build time; no image rendering service or browser-side JavaScript is required. The SEO check validates generated PNG headers, dimensions, paths, and per-post metadata. Social platforms may cache previously shared cards.
