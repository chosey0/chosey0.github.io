import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { debounce, escapeRegExp } from 'es-toolkit';
import { searchPosts, plainExcerpt } from '../utils/search';

function highlight(text: string, matcher: RegExp) {
  return text.split(matcher).map((part, index) =>
    index % 2 ? <mark key={index} className="bg-active font-[650] text-accent">{part}</mark> : part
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
    <button ref={trigger} type="button" className="search-trigger icon-button gap-2.5 border-border bg-surface px-3 text-[.87rem] hover:bg-hover" onClick={show} aria-label="게시글 검색">
      <Search size={18}/>
      <span className="compact:hidden">검색</span>
      <kbd className="rounded-[4px] border border-border px-[5px] py-px text-[.72rem] text-muted compact:hidden">Ctrl K</kbd>
    </button>
    <dialog ref={dialog} className="search-dialog fixed inset-x-0 top-[12vh] bottom-auto mx-auto my-0 max-h-[76dvh] w-[min(620px,92vw)] rounded-xl p-0 short:top-[3dvh] short:max-h-[94dvh]" aria-label="게시글 검색" onKeyDown={navigate} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="search-inner flex max-h-[75dvh] flex-col p-5 short:max-h-[93dvh] short:p-3">
        <div className="dialog-header short:mb-2"><label htmlFor="search-query">게시글 검색</label><button type="button" className="icon-button" onClick={close} aria-label="검색 닫기"><X size={20}/></button></div>
        <input className="w-full rounded-md border border-border bg-canvas px-[13px] py-[11px] text-ink" ref={input} id="search-query" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="SPL, Linux, 네트워크…" autoComplete="off" aria-controls="search-results" maxLength={300}/>
        <p className="search-status my-3 text-[.85rem] text-muted short:my-1.5" aria-live="polite">{message}</p>
        <ul id="search-results" className="search-results overflow-y-auto overscroll-contain">
          {results.map(result => <li key={result.url}>
            <a href={result.url} className="block rounded-md p-3 hover:bg-hover focus-visible:bg-hover focus-visible:-outline-offset-2">
              <strong>{highlight(result.meta.title ?? result.url, matcher)}</strong>
              <p className="mt-[5px] line-clamp-2 text-[.84rem] text-muted">{highlight(plainExcerpt(result.excerpt), matcher)}</p>
            </a>
          </li>)}
        </ul>
      </div>
    </dialog>
  </>;
}
