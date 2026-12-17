import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { categories } from '../constants/categories';
import { chapterId, chapterUrl, learningCategory, learningChapters } from '../constants/learning';

type Counts = { counts: Record<string, number>; chapterCounts: Record<number, number> };
export type CategoryLinksProps = { pathname: string; navigation: Counts; learningChapter?: number; navigationId: string; onNavigate?: () => void };

// Share an in-flight request between the desktop and mobile React roots.
let pendingCounts: Promise<Counts | null> | undefined;
function fetchCategoryCounts() {
  if (!pendingCounts) {
    pendingCounts = fetch('/category-counts.json?v=' + Date.now(), { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) return null;
        const data = await response.json();
        if (!data?.counts || !data?.chapterCounts || !learningChapters.every(({ number }) =>
          Number.isSafeInteger(data.chapterCounts[number]) && data.chapterCounts[number] >= 0) ||
          !categories.every(({ slug }) =>
            Number.isSafeInteger(data.counts[slug]) && data.counts[slug] >= 0)) return null;
        return data as Counts;
      })
      .catch(() => null)
      .finally(() => { pendingCounts = undefined; });
  }
  return pendingCounts;
}

export default function CategoryLinks({ pathname, navigation, learningChapter, navigationId, onNavigate }: CategoryLinksProps) {
  const learningHref = '/category/' + learningCategory + '/';
  const learningActive = pathname === learningHref || pathname.startsWith('/posts/' + learningCategory + '/');
  const [expanded, setExpanded] = useState(learningActive);
  const [{ counts, chapterCounts }, setCurrentCounts] = useState(navigation);
  const [selected, setSelected] = useState(learningChapter);
  useEffect(() => {
    if (pathname !== learningHref) return;
    function syncChapter() {
      const current = learningChapters.find(chapter => '#' + chapterId(chapter.number) === location.hash);
      setSelected(current?.number);
    }
    syncChapter();
    window.addEventListener('hashchange', syncChapter);
    window.addEventListener('pageshow', syncChapter);
    return () => {
      window.removeEventListener('hashchange', syncChapter);
      window.removeEventListener('pageshow', syncChapter);
    };
  }, [pathname, learningHref]);
  const chaptersId = navigationId + '-learning-chapters';

  useEffect(() => {
    let mounted = true;
    function refresh() {
      void fetchCategoryCounts().then(latest => {
        if (mounted && latest) setCurrentCounts(latest);
      });
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) refresh();
    }
    refresh();
    window.addEventListener('pageshow', onPageShow);
    return () => { mounted = false; window.removeEventListener('pageshow', onPageShow); };
  }, []);

  return <nav aria-label="글 카테고리" data-category-navigation={navigationId}>
    <p className="nav-label">Splunk Engineer</p>
    <ul className="category-list">{categories.map(category => {
      const href = '/category/' + category.slug + '/';
      const active = pathname === href || pathname.startsWith('/posts/' + category.slug + '/');
      const linkClass = active ? 'category-link active' : 'category-link';
      const count = <small className="category-count" data-category-count={category.slug}>{counts[category.slug] ?? 0}</small>;
      if (category.slug === learningCategory) {
        return <li key={category.slug} className="learning-sidebar-item">
          <div className="learning-sidebar-row">
            <a className={linkClass + ' learning-sidebar-category'} href={href} aria-current={active ? 'location' : undefined} onClick={onNavigate}>
              <span>{category.title}</span>{count}
            </a>
            <button type="button" className="learning-sidebar-toggle" aria-label="Splunk 학습 목차" aria-expanded={expanded} aria-controls={chaptersId} title="챕터 펼치기 또는 접기" onClick={() => setExpanded(value => !value)}>
              <ChevronRight size={16} className="learning-sidebar-chevron" aria-hidden="true"/>
            </button>
          </div>
          <ul className="learning-sidebar-chapters" id={chaptersId} hidden={!expanded}>
            {learningChapters.map(chapter => <li key={chapter.number}>
              <a className="learning-sidebar-chapter" href={chapterUrl(chapter.number)}
                 aria-current={selected === chapter.number ? 'location' : undefined} onClick={onNavigate}>
                <span className="learning-sidebar-number">{'#' + String(chapter.number).padStart(2, '0')}</span>
                <span>{chapter.title}</span>
                <small>{chapterCounts[chapter.number] ? chapterCounts[chapter.number] + '편' : '준비 중'}</small>
              </a>
            </li>)}
          </ul>
        </li>;
      }
      return <li key={category.slug}><a className={linkClass} href={href} aria-current={active ? 'location' : undefined} onClick={onNavigate}><span>{category.title}</span>{count}</a></li>;
    })}</ul>
    <a className="category-link about-link" href="/about/" onClick={onNavigate}>블로그 소개</a>
  </nav>;
}
