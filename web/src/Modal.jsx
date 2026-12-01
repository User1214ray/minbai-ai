import React, {useEffect, useRef} from 'react';

export default function Modal({title, onClose, children}) {
  const ref = useRef(null);
  useEffect(()=>{
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {dialog.close(); opener?.focus({preventScroll:true});};
  }, []);
  return <dialog ref={ref} aria-labelledby="modal-title" onCancel={e=>{e.preventDefault();onClose();}}
    onClick={e=>{if(e.target===ref.current){const box=ref.current.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)onClose();}}}>
    <header className="modal-header"><h2 id="modal-title">{title}</h2><button className="subtle" onClick={onClose}>关闭</button></header>
    {children}
  </dialog>;
}
