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
      mount.className = 'copy-mount';
      pre.before(mount);
      found.push({ code, mount });
    });
    setTargets(found);
    return () => found.forEach(target => target.mount.remove());
  }, []);
  return <>{targets.map((target, index) => createPortal(<CodeCopyButton code={target.code}/>, target.mount, String(index)))}</>;
}
