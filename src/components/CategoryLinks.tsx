import { useEffect, useState } from 'react';
import { categories } from '../constants/categories';
import { chapterUrl, learningCategory, learningChapters } from '../constants/learning';

type Counts = Record<string, number>;
export type CategoryLinksProps = { pathname: string; counts: Counts; navigationId: string; onNavigate?: () => void };

// Share an in-flight request between the desktop and mobile React roots.
let pendingCounts: Promise<Counts | null> | undefined;
function fetchCategoryCounts() {
  if (!pendingCounts) {
    pendingCounts = fetch('/category-counts.json?v=' + Date.now(), { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) return null;
        const data = await response.json();
        if (!data?.counts || !categories.every(({ slug }) =>
          Number.isSafeInteger(data.counts[slug]) && data.counts[slug] >= 0)) return null;
        return data.counts as Counts;
      })
      .catch(() => null)
      .finally(() => { pendingCounts = undefined; });
  }
  return pendingCounts;
}

export default function CategoryLinks({ pathname, counts, navigationId, onNavigate }: CategoryLinksProps) {
  const learningHref = '/category/' + learningCategory + '/';
  const learningActive = pathname === learningHref || pathname.startsWith('/posts/' + learningCategory + '/');
  const [expanded, setExpanded] = useState(learningActive);
  const [currentCounts, setCurrentCounts] = useState(counts);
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

  return <nav aria-label="Splunk Engineer categories" data-category-navigation={navigationId}>
    <p className="nav-label">Splunk Engineer</p>
    <ul className="category-list">{categories.map(category => {
      const href = '/category/' + category.slug + '/';
      const active = pathname === href || pathname.startsWith('/posts/' + category.slug + '/');
      const linkClass = active ? 'category-link active' : 'category-link';
      const count = <small className="category-count" data-category-count={category.slug}>{currentCounts[category.slug] ?? 0}</small>;
      if (category.slug === learningCategory) {
        return <li key={category.slug} className="learning-sidebar-item">
          <div className="learning-sidebar-row">
            <a className={linkClass + ' learning-sidebar-category'} href={href} aria-current={active ? 'location' : undefined} onClick={onNavigate}>
              <span>{category.title}</span>{count}
            </a>
            <button type="button" className="learning-sidebar-toggle" aria-label="Splunk Learning chapters" aria-expanded={expanded} aria-controls={chaptersId} title="Expand or collapse chapters" onClick={() => setExpanded(value => !value)}>
              <span className="learning-sidebar-chevron" aria-hidden="true"/>
            </button>
          </div>
          <ul className="learning-sidebar-chapters" id={chaptersId} hidden={!expanded}>
            {learningChapters.map(chapter => <li key={chapter.number}>
              <a className="learning-sidebar-chapter" href={chapterUrl(chapter.number)} onClick={onNavigate}>
                <span className="learning-sidebar-number">{'#' + String(chapter.number).padStart(2, '0')}</span>
                <span>{chapter.title}</span>
              </a>
            </li>)}
          </ul>
        </li>;
      }
      return <li key={category.slug}><a className={linkClass} href={href} aria-current={active ? 'location' : undefined} onClick={onNavigate}><span>{category.title}</span>{count}</a></li>;
    })}</ul>
    <a className="category-link about-link" href="/about/" onClick={onNavigate}>About</a>
  </nav>;
}
