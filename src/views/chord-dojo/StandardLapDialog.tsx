import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Modal } from '../../components/Modal';
import './standardLapDialog.css';

interface StandardLapDialogProps {
  onClose: () => void;
  onRepeat: () => void;
  onResults: () => void;
  onContinue: () => void;
  restoreFocusTarget: () => HTMLElement | null;
}

/** Only the first real, stopped lap of a standard practice opens this presentation. */
export function StandardLapDialog({onClose,onRepeat,onResults,onContinue,restoreFocusTarget}:StandardLapDialogProps) {
  const id=useId();
  const controls=useRef<HTMLDivElement>(null);
  const primary=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const handle=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.repeat||event.ctrlKey||event.altKey||event.metaKey||event.key.toLowerCase()!=='r')return;
      const dialog=controls.current?.closest('[role="dialog"][aria-modal="true"]');
      // Retain the existing R shortcut for this action, not for any other modal.
      const target=event.target;
      if(!dialog||!(target===document.body||target===window||(target instanceof Node&&dialog.contains(target))))return;
      event.preventDefault();
      onRepeat();
    };
    window.addEventListener('keydown',handle);
    return ()=>window.removeEventListener('keydown',handle);
  },[onRepeat]);
  return <Modal unstyled ariaLabelledBy={id+'-title'} ariaDescribedBy={id+'-description'} onClose={onClose}
    initialFocusRef={primary} restoreFocusTarget={restoreFocusTarget}
    layerClassName="dojo-standard-lap-backdrop" panelClassName="dojo-standard-lap-dialog">
    <div className="dojo-standard-lap-heading">
      <h2 id={id+'-title'}>1 周弾きました</h2>
      <button type="button" className="dojo-standard-lap-close" aria-label="閉じる" onClick={onClose}><X size={16} aria-hidden="true"/></button>
    </div>
    <p id={id+'-description'}>現在の段階をもう一度弾けます。</p>
    <div className="dojo-standard-lap-actions" ref={controls}>
      <button type="button" data-testid="dojo-again-see" aria-label="もう一度 ① を弾く（R）" aria-keyshortcuts="R" onClick={onRepeat}>もう一度</button>
      <button type="button" onClick={onResults}>結果を見る</button>
      <button type="button" className="dojo-standard-lap-primary" ref={primary} aria-label="② 覚えて弾くへ（Enter）" onClick={onContinue}>覚えて弾くへ</button>
    </div>
  </Modal>;
}
