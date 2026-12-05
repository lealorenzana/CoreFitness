import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import '../../pages/assistant-reference.css';

/** An assistant-owned floating view, with a solid surface and an independently scrolling body. */
export default function AssistantDialog({open,onClose,title,subtitle,children}: {
  open:boolean; onClose:()=>void; title:ReactNode; subtitle?:ReactNode; children:ReactNode;
}) {
  const panel=useRef<HTMLDivElement>(null),close=useRef(onClose);
  const titleId=useId();
  useEffect(()=>{close.current=onClose;},[onClose]);
  useEffect(()=>{
    if(!open)return;
    const previous=document.activeElement as HTMLElement|null;
    panel.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();close.current();return;}
      if(e.key!=='Tab')return;
      const controls=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled)')??[]);
      const first=controls[0],last=controls[controls.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    };
    window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('keydown',key);if(previous?.isConnected)previous.focus();};
  },[open]);
  if(!open)return null;
  const root=document.getElementById('modal-root')??document.body;
  return createPortal(<div className="assistant-dialog-overlay" onClick={onClose}>
    <div ref={panel} className="assistant-floating-panel assistant-changes-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={e=>e.stopPropagation()}>
      <header className="assistant-dialog-head"><div><p>Core Fitness assistant</p><h2 id={titleId}>{title}</h2>{subtitle&&<small>{subtitle}</small>}</div><button type="button" onClick={onClose} aria-label="Close"><X size={18}/></button></header>
      <div className="assistant-dialog-body scrollbar-hide">{children}</div>
    </div>
  </div>,root);
}
