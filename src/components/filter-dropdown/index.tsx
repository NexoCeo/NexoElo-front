import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import styles from "./style.module.css";
type Props={label:string;icon:ReactNode;value:string;options:{value:string;label:string}[];onChange:(value:string)=>void;disabled?:boolean;className?:string;internalLabel?:boolean};
export default function FilterDropdown({label,icon,value,options,onChange,disabled=false,className,internalLabel=false}:Props){
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const id=useId();
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){setOpen(false);trigger.current?.focus();}};
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);
  return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
 },[open]);
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 const selected=options.find(option=>option.value===value);
 return <div ref={root} className={[styles.field,className,open?styles.open:""].filter(Boolean).join(" ")}>
 {!internalLabel&&<span id={id+"-label"}>{label}</span>}
 <div className={styles.control}>
 <button ref={trigger} type="button" className={styles.trigger} disabled={disabled||!options.length} aria-label={label+": "+(selected?.label??"—")} aria-expanded={open&&!disabled} aria-controls={id+"-options"} onClick={()=>setOpen(v=>!v)}>
 {internalLabel&&<span className={styles.innerLabel}>{label}</span>}
 <span className={styles.valueRow}><span className={styles.icon} aria-hidden="true">{icon}</span><span className={styles.value}>{selected?.label??"—"}</span><svg className={styles.chevron} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
 </button>
 {open&&!disabled&&<div id={id+"-options"} className={styles.options} role="group" aria-label={label}>{options.map(option=><button type="button" key={option.value} aria-pressed={option.value===value} className={option.value===value?styles.selected:undefined} onClick={()=>{onChange(option.value);setOpen(false);trigger.current?.focus();}}><span>{option.label}</span>{option.value===value&&<span aria-hidden="true">✓</span>}</button>)}</div>}
 </div></div>;
}
