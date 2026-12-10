import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { debounce } from 'es-toolkit';
import { searchPosts, plainExcerpt } from '../utils/search';
import type { SearchResult } from '../types/pagefind';

export default function SearchModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  function show() {
    if (!dialog.current?.open) dialog.current?.showModal();
    input.current?.focus();
  }
  function close() { dialog.current?.close(); trigger.current?.focus(); }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); show();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    let cancelled = false;
    const term = query.trim();
    if (!term) { setResults([]); setStatus('idle'); return; }
    setStatus('loading'); setResults([]);
    const run = debounce(async () => {
      try {
        const found = await searchPosts(term);
        if (!cancelled) { setResults(found); setStatus('ready'); }
      } catch {
        if (!cancelled) setStatus('error');
      }
    }, 250);
    run();
    return () => { cancelled = true; run.cancel(); };
  }, [query]);
  return <>
    <button ref={trigger} type="button" className="search-trigger" onClick={show} aria-label="Search posts"><Search size={18}/><span>Search</span><kbd>Ctrl K</kbd></button>
    <dialog ref={dialog} className="search-dialog" aria-label="Search posts" onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="search-inner">
        <div className="dialog-header"><label htmlFor="search-query">Search posts</label><button type="button" className="icon-button" onClick={close} aria-label="Close search"><X size={20}/></button></div>
        <input ref={input} id="search-query" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="SPL, Linux, 네트워크..." autoComplete="off"/>
        <p className="search-status" aria-live="polite">{status === 'idle' ? '검색어를 입력하세요.' : status === 'loading' ? 'Searching…' : status === 'error' ? '검색 인덱스를 불러올 수 없습니다. 빌드 후 preview에서 확인하세요.' : results.length + ' results shown'}</p>
        <ul className="search-results">{results.map(result => <li key={result.url}><a href={result.url}><strong>{result.meta.title ?? result.url}</strong><p>{plainExcerpt(result.excerpt)}</p></a></li>)}</ul>
      </div>
    </dialog>
  </>;
}
