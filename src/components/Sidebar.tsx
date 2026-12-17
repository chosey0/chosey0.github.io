import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import CategoryLinks, { type CategoryLinksProps } from './CategoryLinks';

type Props = Omit<CategoryLinksProps, 'onNavigate' | 'navigationId'>;
export default function Sidebar(props: Props) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element || !open) return;
    // A CSS-hidden modal would leave the rest of the document inert.
    const desktop = window.matchMedia('(min-width: 1024px)');
    function syncLayout() {
      if (desktop.matches) {
        element?.close();
        setOpen(false);
      }
    }
    if (desktop.matches) { setOpen(false); return; }
    element.showModal();
    desktop.addEventListener('change', syncLayout);
    return () => {
      desktop.removeEventListener('change', syncLayout);
      element.close();
    };
  }, [open]);
  function close() {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  return <div className="mobile-nav lg:hidden">
    <button ref={trigger} type="button" className="icon-button" onClick={() => setOpen(true)} aria-label="메뉴 열기" aria-expanded={open}><Menu size={21} /></button>
    <dialog ref={dialog} className="drawer fixed inset-y-0 right-auto left-0 m-0 h-dvh max-h-dvh w-[min(330px,88vw)] max-w-[88vw] border-0 p-0" aria-label="사이트 메뉴" onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="drawer-inner h-full min-h-full overflow-auto p-5">
        <div className="dialog-header">
          <strong>카테고리</strong>
          <button className="icon-button focus-visible:-outline-offset-2" type="button" onClick={close} aria-label="메뉴 닫기"><X size={20} /></button>
        </div>
        <CategoryLinks {...props} navigationId="mobile" onNavigate={close} />
      </div>
    </dialog>
  </div>;
}
