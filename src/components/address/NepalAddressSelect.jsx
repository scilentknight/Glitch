"use client";
import { useState,useEffect,useId,useMemo,useRef } from "react";
import { Check,ChevronDown,Search } from "lucide-react";
import { Overlay,Field,Errors } from "@/components/commerce/Controls";
import { request,pretty } from "@/components/commerce/client";
import s from "@/components/commerce/commerce.module.css";

const cache=new Map();
function options(url){
  if(!cache.has(url))cache.set(url,request(`address/${url}`).catch(e=>{cache.delete(url);throw e;}));
  return cache.get(url);
}
const none=[];
function useOptions(url) {
  const [epoch,setEpoch]=useState(0),[result,setResult]=useState({});
  useEffect(()=>{
    let active=true;
    if(url)options(url).then(rows=>{if(active)setResult({url,rows});},error=>{if(active)setResult({url,error});});
    return ()=>{active=false;};
  },[url,epoch]);
  return {rows:result.url===url?result.rows??none:none,loading:Boolean(url&&result.url!==url),error:url&&result.url===url?result.error:null,retry:()=>{setResult({});setEpoch(n=>n+1);}};
}
function Choice({label,rows,value,disabled,busy,onPick,detail,errors}) {
  const [open,setOpen]=useState(false),[query,setQuery]=useState("");const id=useId();
  const chosen=rows.find(x=>x.id===Number(value)),filtered=rows.filter(x=>x.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className={s.field}><span id={id}>{label}</span><button type="button" className={`${s.btn} ${s.selector}`} disabled={disabled||busy} aria-labelledby={`${id} ${id}-value`} aria-invalid={Boolean(errors?.length)} aria-haspopup="dialog" onClick={()=>{setOpen(true);setQuery("");}}><span id={`${id}-value`}>{busy?"Loading…":chosen?.name||`Select ${label.toLowerCase()}`}</span><ChevronDown size={16}/></button>{chosen&&detail&&<small>{detail(chosen)}</small>}<Errors messages={errors}/>
    {open&&<Overlay title={`Select ${label.toLowerCase()}`} onClose={()=>setOpen(false)}><label className={s.field}><span><Search size={16} aria-hidden="true"/> Search {label.toLowerCase()}</span><input autoFocus type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className={s.options}>{filtered.map(row=><button type="button" className={s.option} key={row.id} aria-pressed={row.id===chosen?.id} onClick={()=>{onPick(row.id);setOpen(false);}}><span>{row.name}{detail&&<small>{detail(row)}</small>}</span>{row.id===chosen?.id&&<Check size={18}/>}</button>)}{!filtered.length&&<p>No matching locations.</p>}</div>
    </Overlay>}
  </div>;
}
export const initialAddress={provinceId:0,districtId:0,municipalityId:0,ward:0,street:"",landmark:""};
/** Controlled cascading address picker. IDs are authoritative, including on saved-address prefill.
 * @param {{value: object,onChange:Function,onContext:Function,errors:object}} props */
export default function NepalAddressSelect({value,onChange,onContext,errors={}}) {
  const province=useOptions("provinces");
  const district=useOptions(value.provinceId?`districts?provinceId=${value.provinceId}`:null);
  const municipality=useOptions(value.districtId?`municipalities?districtId=${value.districtId}`:null);
  const context=useMemo(()=>({province:province.rows.find(x=>x.id===value.provinceId),district:district.rows.find(x=>x.id===value.districtId),municipality:municipality.rows.find(x=>x.id===value.municipalityId)}),[province.rows,district.rows,municipality.rows,value.provinceId,value.districtId,value.municipalityId]);
  const report=useRef(onContext);useEffect(()=>{report.current=onContext;},[onContext]);useEffect(()=>{report.current?.(context);},[context]);
  const wardCount=context.municipality?.wardCount??0;
  const change=part=>onChange({...value,...part});
  return <div className={s.stack}><p className={s.muted}>Delivery country: Nepal</p>
    {[province,district,municipality].map((level,i)=>level.error&&<p key={i} role="alert" className={s.error}>Could not load delivery locations. <button type="button" className={s.btn} onClick={level.retry}>Retry</button></p>)}
    <div className={s.fields}>
      <Choice label="Province" rows={province.rows} busy={province.loading} value={value.provinceId} errors={errors.provinceId} onPick={provinceId=>change({provinceId,districtId:0,municipalityId:0,ward:0})}/>
      <Choice label="District" rows={district.rows} disabled={!context.province} busy={district.loading} value={value.districtId} errors={errors.districtId} onPick={districtId=>change({districtId,municipalityId:0,ward:0})}/>
      <Choice label="Municipality" rows={municipality.rows} disabled={!context.district} busy={municipality.loading} value={value.municipalityId} errors={errors.municipalityId} detail={x=>x.municipalityType==="METROPOLITAN"?"Metropolitan City":pretty(x.municipalityType)} onPick={municipalityId=>change({municipalityId,ward:0})}/>
      <Choice label="Ward" disabled={!wardCount} rows={Array.from({length:wardCount},(_,i)=>({id:i+1,name:`Ward ${i+1}`}))} value={value.ward} errors={errors.ward} onPick={ward=>change({ward})}/>
    </div><Field label="Tole / street" autoComplete="address-line1" value={value.street} onChange={e=>change({street:e.target.value})} error={errors.street}/>
    <Field label="Landmark (optional)" autoComplete="address-line2" maxLength={120} value={value.landmark||""} onChange={e=>change({landmark:e.target.value})} error={errors.landmark}/>
  </div>;
}
