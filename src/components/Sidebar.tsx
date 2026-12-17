import { useEffect, useRef } from 'react';
import { useToggle } from 'react-simplikit';
import { Menu, X } from 'lucide-react';
import CategoryLinks, { type CategoryLinksProps } from './CategoryLinks';

type Props = Omit<CategoryLinksProps, 'onNavigate' | 'navigationId'>;
export default function Sidebar(props: Props) {
  const [open, toggle] = useToggle(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close();
  }, [open]);
  function close() { if (open) toggle(); trigger.current?.focus(); }
  return <div className="mobile-nav">
    <button ref={trigger} type="button" className="icon-button" onClick={toggle} aria-label="Open navigation" aria-expanded={open}><Menu size={21} /></button>
    <dialog ref={dialog} className="drawer" aria-label="Site navigation" onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="drawer-inner"><div className="dialog-header"><strong>Navigation</strong><button className="icon-button" type="button" onClick={close} aria-label="Close navigation"><X size={20} /></button></div>
        <CategoryLinks {...props} navigationId="mobile" onNavigate={close} />
      </div>
    </dialog>
  </div>;
}
