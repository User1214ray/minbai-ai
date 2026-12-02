import React, {useEffect, useId, useRef, useState} from 'react';

export default function RoundedSelect({label, value, options, onChange}) {
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = Math.max(0, options.findIndex(([key]) => key === value));
  const search = useRef({text:'', time:0});

  useEffect(() => {
    if (!open) return;
    const outside = event => {if (!root.current?.contains(event.target)) setOpen(false);};
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({block:'nearest'});
  }, [open, active, id]);

  function choose(index) {
    onChange(options[index][0]);
    setOpen(false);
    trigger.current?.focus();
  }
  function keyDown(event) {
    const {key} = event;
    if (key === 'Tab') {setOpen(false); return;}
    if (key === 'Escape' && open) {
      event.preventDefault(); event.stopPropagation(); setOpen(false); return;
    }
    if (['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(key)) {
      event.preventDefault();
      if (!open) {setActive(key === 'Home' ? 0 : key === 'End' ? options.length-1 : selected); setOpen(true); return;}
      if (key === 'Enter' || key === ' ') {choose(active); return;}
      setActive(index => key === 'Home' ? 0 : key === 'End' ? options.length-1
        : (index + (key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      search.current = {text:(now-search.current.time < 700 ? search.current.text : '')+key, time:now};
      const index = options.findIndex(([,text]) => text.startsWith(search.current.text));
      if (index >= 0) {setActive(index); setOpen(true);}
    }
  }

  return <div className="rounded-select" ref={root}
    onBlur={event => {if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}>
    <span id={`${id}-label`} className="rounded-select-label">{label}</span>
    <button ref={trigger} type="button" className="rounded-select-trigger" role="combobox"
      aria-labelledby={`${id}-label`} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={`${id}-list`} aria-activedescendant={open ? `${id}-${active}` : undefined}
      onKeyDown={keyDown} onClick={() => {setActive(selected); setOpen(!open);}}>
      <span>{options[selected][1]}</span>
      <svg className="rounded-select-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </button>
    {open && <div id={`${id}-list`} role="listbox" aria-labelledby={`${id}-label`} className="rounded-select-menu">
      {options.map(([key,text],index) => <div key={key} id={`${id}-${index}`} role="option"
        aria-selected={value === key} className={`rounded-select-option${active === index ? ' is-active' : ''}`}
        onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <span>{text}</span>
        {value === key && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m5 12 4 4L19 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>}
      </div>)}
    </div>}
  </div>;
}
