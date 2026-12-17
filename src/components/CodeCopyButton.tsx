import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
export default function CodeCopyButton({ code }: { code: HTMLElement }) {
  const [state, setState] = useState<'idle' | 'copied' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(timer.current); }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      setState('copied');
    } catch { setState('error'); }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 1800);
  }
  return <button type="button" className="copy-button inline-flex items-center gap-[5px] rounded-sm px-[7px] py-1 text-[.75rem] text-muted hover:bg-hover hover:text-ink" onClick={copy} aria-label="Copy code" aria-live="polite">{state === 'copied' ? <Check size={14}/> : <Copy size={14}/>} {state === 'copied' ? 'Copied' : state === 'error' ? 'Failed' : 'Copy'}</button>;
}
