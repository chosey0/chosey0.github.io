export const categories = [
  {
    "slug": "00-splunk-learning",
    "title": "00. Splunk Learning",
    "description": "Splunk의 개요부터 아키텍처, 수집, 저장소, 설정, SPL 및 Dashboard까지 챕터 순서대로 학습합니다."
  },
  {
    "slug": "01-it-fundamentals",
    "title": "01. IT Fundamentals",
    "description": "Linux, 네트워크, 정규표현식, 로그 및 SIEM의 기초 지식을 정리합니다."
  },
  {
    "slug": "02-splunk",
    "title": "02. Splunk",
    "description": "Splunk 아키텍처, SPL, 설정 파일, 구축, 운영 및 장애 해결 방법을 정리합니다."
  },
  {
    "slug": "03-hands-on-labs",
    "title": "03. Hands-on Labs",
    "description": "실습 환경, 재현 절차, 기술 검증, 실행 결과 및 자격증 준비를 기록합니다."
  },
  {
    "slug": "04-engineering-journal",
    "title": "04. Engineering Journal",
    "description": "구축 프로젝트, 상주 업무 지원, 기술지원 및 실무 경험을 기록합니다."
  },
  {
    "slug": "05-retrospective",
    "title": "05. Retrospective",
    "description": "업무 후기, 실수와 교훈, 개인적인 생각 및 엔지니어로서의 성장 과정을 기록합니다."
  }
] as const;

export type Category = (typeof categories)[number];
export type CategorySlug = Category['slug'];
export const categorySlugs = categories.map(category => category.slug) as [CategorySlug, ...CategorySlug[]];
export const categoryFor = (slug: CategorySlug): Category => {
  const category = categories.find(item => item.slug === slug);
  if (!category) throw new Error('Unknown category: ' + slug);
  return category;
};
