import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { debounce, escapeRegExp } from 'es-toolkit';
import { searchPosts, plainExcerpt } from '../utils/search';
import '../styles/search.css';

function highlight(text: string, matcher: RegExp) {
  return text.split(matcher).map((part, index) =>
    index % 2 ? <mark key={index}>{part}</mark> : part
  );
}

export default function SearchModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Awaited<ReturnType<typeof searchPosts>>>({ results: [], total: 0 });
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  function show() {
    if (!dialog.current?.open) dialog.current?.showModal();
    input.current?.focus();
  }
  function close() { dialog.current?.close(); trigger.current?.focus(); }
  function navigate(event: ReactKeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const fromInput = event.target === input.current;
    if (!fromInput && !(event.target instanceof HTMLAnchorElement)) return;
    if (event.key === 'Enter' && !fromInput) return; // Let the focused link handle Enter.
    const links = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('.search-results a'));
    if (!links.length) return;
    event.preventDefault();
    if (event.key === 'Enter') {
      links[0]?.click();
      return;
    }
    const index = links.findIndex(link => link === event.target);
    const next = event.key === 'ArrowDown' ? index + 1 : (fromInput ? links.length : index) - 1;
    const target = links[next] ?? input.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!document.querySelector('dialog[open]:not(.search-dialog)')) show();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    let cancelled = false;
    const term = query.trim();
    setMatches({ results: [], total: 0 });
    if (!term) { setStatus('idle'); return; }
    setStatus('loading');
    const run = debounce(async () => {
      try {
        const found = await searchPosts(term);
        if (!cancelled) { setMatches(found); setStatus('ready'); }
      } catch {
        if (!cancelled) setStatus('error');
      }
    }, 250);
    run();
    return () => { cancelled = true; run.cancel(); };
  }, [query]);
  const { results, total } = matches;
  const terms = query.trim().split(/\s+/).map(escapeRegExp);
  const matcher = new RegExp('(' + terms.join('|') + ')', 'iu');
  const message = status === 'idle' ? '검색어를 입력하세요.'
    : status === 'loading' ? '검색 중…'
    : status === 'error' ? '검색을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    : total === 0 ? '검색 결과가 없습니다. 다른 검색어를 입력해 보세요.'
    : total > results.length ? '검색 결과 ' + total + '건 중 상위 ' + results.length + '건'
    : '검색 결과 ' + total + '건';
  return <>
    <button ref={trigger} type="button" className="search-trigger" onClick={show} aria-label="게시글 검색"><Search size={18}/><span>검색</span><kbd>Ctrl K</kbd></button>
    <dialog ref={dialog} className="search-dialog" aria-label="게시글 검색" onKeyDown={navigate} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="search-inner">
        <div className="dialog-header"><label htmlFor="search-query">게시글 검색</label><button type="button" className="icon-button" onClick={close} aria-label="검색 닫기"><X size={20}/></button></div>
        <input ref={input} id="search-query" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="SPL, Linux, 네트워크…" autoComplete="off" aria-controls="search-results" maxLength={300}/>
        <p className="search-status" aria-live="polite">{message}</p>
        <ul id="search-results" className="search-results">
          {results.map(result => <li key={result.url}>
            <a href={result.url}>
              <strong>{highlight(result.meta.title ?? result.url, matcher)}</strong>
              <p>{highlight(plainExcerpt(result.excerpt), matcher)}</p>
            </a>
          </li>)}
        </ul>
      </div>
    </dialog>
  </>;
}
