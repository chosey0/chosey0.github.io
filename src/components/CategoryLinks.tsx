import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { categories } from '../constants/categories';
import { chapterId, chapterUrl, learningCategory, learningChapters } from '../constants/learning';

type Counts = { counts: Record<string, number>; chapterCounts: Record<number, number> };
export type CategoryLinksProps = { pathname: string; navigation: Counts; learningChapter?: number; navigationId: string; onNavigate?: () => void };

// The disclosure column stays reserved for every category, even when chapters are hidden.
const categoryLayout = 'grid min-h-[38px] grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 rounded-[5px] px-2.5 py-[7px] text-[.875rem] focus-visible:-outline-offset-2 drawer-nav:min-h-11';
const chapterLayout = 'grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-[7px] rounded-r-[5px] py-2 pr-2 pl-2.5 text-[.81rem] leading-[1.5] focus-visible:-outline-offset-2 drawer-nav:min-h-11 drawer-nav:py-[11px]';
const selectedLink = 'bg-active font-[650] text-accent';
const idleLink = 'text-muted hover:bg-hover hover:text-ink';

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
    <ul className="category-list my-3">{categories.map(category => {
      const href = '/category/' + category.slug + '/';
      const active = pathname === href || pathname.startsWith('/posts/' + category.slug + '/');
      const linkClass = `category-link ${active ? 'active ' + selectedLink : idleLink} ${categoryLayout}`;
      const count = <small className="category-count justify-self-end text-[.72rem] whitespace-nowrap tabular-nums opacity-85" data-category-count={category.slug}>{counts[category.slug] ?? 0}</small>;
      if (category.slug === learningCategory) {
        return <li key={category.slug} className="learning-sidebar-item">
          <div className={`learning-sidebar-row grid grid-cols-[minmax(0,1fr)_44px] items-stretch rounded-md ${active ? 'bg-active text-accent' : ''}`}>
            <a className={linkClass + ' learning-sidebar-category min-w-0'} href={href} aria-current={active ? 'location' : undefined} onClick={onNavigate}>
              <span className="min-w-0 wrap-anywhere">{category.title}</span>{count}
            </a>
            <button type="button" className={`learning-sidebar-toggle group flex min-h-11 w-11 items-center justify-center rounded-[5px] hover:bg-hover hover:text-ink focus-visible:-outline-offset-2 ${active ? 'text-accent' : 'text-muted'}`} aria-label="Splunk 학습 목차" aria-expanded={expanded} aria-controls={chaptersId} title="챕터 펼치기 또는 접기" onClick={() => setExpanded(value => !value)}>
              <ChevronRight size={16} className="learning-sidebar-chevron flex-none transition-transform duration-150 ease-[ease] group-aria-expanded:rotate-90" aria-hidden="true"/>
            </button>
          </div>
          <ul className="learning-sidebar-chapters mt-1.5 mb-2.5 ml-2.5 border-s border-border" id={chaptersId} hidden={!expanded}>
            {learningChapters.map(chapter => <li key={chapter.number}>
              <a className={`learning-sidebar-chapter ${chapterLayout} ${selected === chapter.number ? selectedLink + ' shadow-[inset_3px_0_var(--accent)]' : idleLink}`} href={chapterUrl(chapter.number)}
                 aria-current={selected === chapter.number ? 'location' : undefined} onClick={onNavigate}>
                <span className="learning-sidebar-number font-mono text-[.72rem]">{'#' + String(chapter.number).padStart(2, '0')}</span>
                <span>{chapter.title}</span>
                <small className="text-[.7rem] whitespace-nowrap tabular-nums">{chapterCounts[chapter.number] ? chapterCounts[chapter.number] + '편' : '준비 중'}</small>
              </a>
            </li>)}
          </ul>
        </li>;
      }
      return <li key={category.slug}>
        <a className={linkClass + ' pe-[54px]'} href={href} aria-current={active ? 'location' : undefined} onClick={onNavigate}>
          <span className="min-w-0 wrap-anywhere">{category.title}</span>{count}
        </a>
      </li>;
    })}</ul>
    <a className={`category-link about-link flex items-baseline justify-between gap-2 border-t border-border px-2.5 pt-3.5 pb-[7px] text-[.875rem] focus-visible:-outline-offset-2 ${idleLink}`} href="/about/" onClick={onNavigate}>블로그 소개</a>
  </nav>;
}
