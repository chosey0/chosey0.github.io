import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import CodeCopyButton from './CodeCopyButton';
type Target = { code: HTMLElement; mount: HTMLDivElement };
export default function CodeCopyController() {
  const [targets, setTargets] = useState<Target[]>([]);
  useEffect(() => {
    const found: Target[] = [];
    document.querySelectorAll<HTMLElement>('.prose pre > code').forEach(code => {
      const pre = code.parentElement;
      if (!pre) return;
      const mount = document.createElement('div');
      mount.className = 'copy-mount mt-[1.25em] flex justify-end rounded-t-[7px] border border-b-0 border-border bg-surface px-2 py-[5px]';
      pre.before(mount);
      found.push({ code, mount });
    });
    setTargets(found);
    return () => found.forEach(target => target.mount.remove());
  }, []);
  return <>{targets.map((target, index) => createPortal(<CodeCopyButton code={target.code}/>, target.mount, String(index)))}</>;
}
