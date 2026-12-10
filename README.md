# chosey0 | Tech Blog

GitHub Pages용 Jekyll 기술 블로그입니다.

- 주소: https://chosey0.github.io/
- 배포: Settings → Pages → Build and deployment → Deploy from a branch → main → /(root) → Save
- 글 검색: 홈에서 제목, 설명, 카테고리, 태그 검색
- 카테고리: `_data/topics.yml`
- 글 작성: `_posts/YYYY-MM-DD-title.md`
- 초안: `_drafts/` (일반 배포에서는 공개되지 않음)
- 이미지: `assets/images/`에 저장하고 글에서 상대 URL로 참조

## 새 글

`_drafts/post-template.md`를 복사해서 `_posts/`에 날짜가 포함된 파일명으로 저장합니다. Front matter의 categories와 tags는 YAML 배열로 작성합니다. 시간대는 Asia/Seoul입니다.

## 로컬 실행

Ruby와 Bundler가 설치된 환경에서:

```sh
bundle install
bundle exec jekyll serve
```

http://localhost:4000 에서 미리보기할 수 있습니다. 초안을 포함하려면 `bundle exec jekyll serve --drafts`를 실행합니다.

## 공개 전 점검

회사 또는 고객의 비공개 정보, 실제 로그 원본, 인증정보, IP 및 내부 주소, 비공개 코드와 문서는 커밋하지 않습니다. 예제 데이터는 가상 데이터로 대체하고 공식 문서 및 출처를 기록합니다. 공개 저장소의 초안도 소스 자체는 공개되므로 기밀 자료를 넣지 않습니다.
