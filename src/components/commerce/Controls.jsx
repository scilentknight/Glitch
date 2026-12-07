"use client";
import { useEffect,useId,useRef } from "react";
import { X } from "lucide-react";
import s from "./commerce.module.css";

/** Native modal: keyboard trapping, inert background, focus restoration, Escape. */
export function Overlay({title,children,onClose,drawer=false}) {
  const ref=useRef(null),titleId=useId();
  useEffect(()=>{
    const node=ref.current,previous=document.activeElement,overflow=document.body.style.overflow;
    node.showModal();document.body.style.overflow="hidden";
    return ()=>{node.close();document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});};
  },[]);
  return <dialog ref={ref} aria-labelledby={titleId} className={`${s.dialog} ${drawer?s.drawer:""}`} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===ref.current){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose();}}}>
    <header className={s.dialogHead}><h2 id={titleId}>{title}</h2><button className={s.icon} type="button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></header>
    <div className={s.dialogBody}>{children}</div>
  </dialog>;
}
export function Summary({result}) {
  const ref=useRef(null);
  useEffect(()=>{if(result)ref.current?.focus();},[result]);
  if(!result)return null;
  const messages=result.summary?.length?result.summary:[result.message||"Check the highlighted fields."];
  return <div ref={ref} tabIndex={-1} role="alert" className={s.summary}><strong>Check these details</strong><ul>{messages.map((x,i)=><li key={`${i}:${x}`}>{x}</li>)}</ul></div>;
}
export function Field({label,error=[],...props}) {
  const id=useId();
  return <label className={s.field} htmlFor={id}>{label}<input id={id} {...props} aria-invalid={Boolean(error?.length)} aria-describedby={error?.length?`${id}-error`:undefined}/><Errors id={`${id}-error`} messages={error}/></label>;
}
export function Errors({messages,id}) {return messages?.length?<span className={s.error} id={id}>{messages.join(" ")}</span>:null;}
export function Panel({index,title,children}) {return <section className={s.panel}><div className={s.panelHead}><span>{index}</span><h2>{title}</h2></div>{children}</section>;}
export function combine(...checks) {
  const errors={};
  for(const result of checks)for(const [key,messages] of Object.entries(result.errors||{}))errors[key]=[...new Set([...(errors[key]||[]),...messages])];
  const summary=Object.values(errors).flat();return {valid:!summary.length,summary,errors};
}
export function readableErrors(error) {
  const errors={};for(const [path,v] of Object.entries(error.errors||{}))errors[path.split(".").at(-1)]=v;
  return {errors,summary:error.summary?.length?error.summary:[error.message]};
}
