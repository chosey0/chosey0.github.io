---
title: "기술 블로그 작성 가이드"
description: "Markdown으로 기술 글을 작성하고 재현 가능한 실습 기록을 남기는 방법"
category: 12-project-retrospective
publishedAt: 2026-12-10
tags: [Astro, Markdown, GitHub Pages]
---

## 글 작성 방법

`src/content/posts/<category>/<title>.md` 또는 `.mdx` 파일을 생성합니다. 각 파일의 상단에는 제목, 설명, 카테고리, 발행일, 태그를 지정합니다.

```yaml
---
title: "SPL stats 명령어 실습"
description: "이벤트를 그룹별로 집계하는 방법"
category: 05-spl
publishedAt: 2026-12-10
tags: [SPL, stats]
---
```

## 기술 문서 작성 원칙

1. 실습에 사용한 제품과 버전을 명시합니다.
2. 명령어와 실행 결과를 함께 기록합니다.
3. 오류가 발생한 조건과 해결 과정, 검증 방법을 정리합니다.
4. 공식 문서 등 참고 자료의 링크를 남깁니다.

예제 데이터는 가상 데이터를 사용하고, 고객 정보나 내부 시스템 주소, 토큰, 인증정보는 공개 저장소에 포함하지 않습니다.

## 참고 자료

- [Astro Content Collections](https://docs.astro.build/en/guides/content-collections/)
- [GitHub Pages와 Jekyll](https://docs.github.com/en/pages/setting-up-a-github-pages-site-with-jekyll/about-github-pages-and-jekyll) (이전 구성 참고)
