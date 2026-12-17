import { categories } from '../constants/categories';
import { chapterUrl, learningCategory, learningChapters } from '../constants/learning';

export type CategoryLinksProps = { pathname: string; counts: Record<string, number>; onNavigate?: () => void };

export default function CategoryLinks({ pathname, counts, onNavigate }: CategoryLinksProps) {
  return <nav aria-label="Splunk Engineer categories">
    <p className="nav-label">Splunk Engineer</p>
    <ul className="category-list">{categories.map(category => {
      const href = '/category/' + category.slug + '/';
      const active = pathname === href || pathname.startsWith('/posts/' + category.slug + '/');
      const linkClass = active ? 'category-link active' : 'category-link';
      if (category.slug === learningCategory) {
        return <li key={category.slug} className="learning-sidebar-item">
          <a className={linkClass + ' learning-sidebar-category'} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={onNavigate}>
            <span>{category.title}</span><small>{counts[category.slug] ?? 0}</small>
          </a>
          <details className="learning-sidebar-dropdown" open={active}>
            <summary className="learning-sidebar-toggle" aria-label="Splunk Learning chapters" title="Expand or collapse chapters">
              <span className="learning-sidebar-chevron" aria-hidden="true"/>
            </summary>
            <ul className="learning-sidebar-chapters">
              {learningChapters.map(chapter => <li key={chapter.number}>
                <a className="learning-sidebar-chapter" href={chapterUrl(chapter.number)} onClick={onNavigate}>
                  <span className="learning-sidebar-number">{'#' + String(chapter.number).padStart(2, '0')}</span>
                  <span>{chapter.title}</span>
                </a>
              </li>)}
            </ul>
          </details>
        </li>;
      }
      return <li key={category.slug}><a className={linkClass} href={href} aria-current={active ? 'location' : undefined} onClick={onNavigate}><span>{category.title}</span><small>{counts[category.slug] ?? 0}</small></a></li>;
    })}</ul>
    <a className="category-link about-link" href="/about/" onClick={onNavigate}>About</a>
  </nav>;
}
