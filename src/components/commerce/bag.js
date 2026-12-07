"use client";
import { useSyncExternalStore } from "react";
import { request,renewSession } from "./client";
import { quote } from "@/lib/pricing";

const KEY="glitch:guest-bag:v1", ACCOUNT="glitch:signed-in", INVALIDATE="glitch:bag-revision";
const empty={items:[],promoCode:"",user:null,ready:false};
let state=empty,tail=Promise.resolve();
const listeners=new Set();
const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
const publish=next=>{state={...state,...next};for(const fn of listeners)fn();};
const locked=fn=>{const task=tail.then(()=>navigator.locks?navigator.locks.request("glitch:bag-write",fn):fn());tail=task.catch(()=>{});return task;};
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const save=(key,data)=>localStorage.setItem(key,JSON.stringify(data));
const clean=line=>line&&Number.isSafeInteger(line.variantId)&&line.variantId>0&&Number.isInteger(line.quantity)&&line.quantity>0&&line.quantity<=99&&Number.isSafeInteger(line.price)&&line.price>=0&&typeof line.productName==="string";
const readGuest=()=>{const v=read(KEY,[]);return Array.isArray(v)?v.filter(clean).slice(0,100):[];};
const promoKey=id=>`glitch:promo:${id??"guest"}`;
const revision=()=>save(INVALIDATE,crypto.randomUUID());
const getPromo=id=>{const v=read(promoKey(id),"");try{quote(0,"STANDARD",v);return v||"";}catch{return "";}};
export const useBag=()=>useSyncExternalStore(subscribe,()=>state,()=>empty);
export const subtotalOf=items=>items.reduce((sum,row)=>sum+row.price*row.quantity,0);

/** Re-read authentication and merge a durable guest bag once with account stock.
 * The merge is safe to repeat after an interrupted request. @returns {Promise<void>} */
export function syncBag() {
  return locked(async()=>{
    let {user}=await request("auth/me");
    if(!user&&read(ACCOUNT,false)&&await renewSession())({user}=await request("auth/me"));
    // Drop private state immediately on account switch.
    if(state.user?.id!==user?.id)publish({...empty,user});
    const guest=readGuest();
    const guestPromo=getPromo(null);
    if(!user){save(ACCOUNT,false);publish({user:null,items:guest,promoCode:guestPromo,ready:true});return;}
    const {items}=guest.length?await request("cart","POST",{items:guest.map(({variantId,quantity})=>({variantId,quantity}))}):await request("cart");
    if(guest.length)localStorage.removeItem(KEY);
    const promoCode=getPromo(user.id)||guestPromo;
    if(guestPromo){save(promoKey(user.id),promoCode);localStorage.removeItem(promoKey(null));}
    save(ACCOUNT,true);publish({user,items,promoCode,ready:true});
  });
}

/** Change one line inside the cross-tab lock, resolving additions against fresh state.
 * @param {number} variantId @param {number} qty Absolute quantity or increment when `add` is supplied.
 * @param {object} [add] Product line from the selector. */
export async function changeLine(variantId,qty,add) {
  if(!state.ready)await syncBag();
  return locked(async()=>{
    const existing = state.user ? (await request("cart")).items : readGuest();
    const previous=existing.find(row=>row.variantId===variantId);
    const quantity=add?(previous?.quantity||0)+qty:qty;
    if(!Number.isInteger(quantity)||quantity<0||quantity>99)throw new Error("Choose a quantity between 0 and 99.");
    if(state.user){const {items}=await request("cart","PATCH",{variantId,quantity});publish({items});revision();return;}
    let items=existing.filter(row=>row.variantId!==variantId);
    if(quantity){
      const line={...previous,...add,variantId,quantity};
      if(!clean(line))throw new Error("This item could not be added.");
      if(Number.isInteger(line.stock)&&quantity>line.stock)throw new Error(`Only ${line.stock} in stock.`);
      items=previous?existing.map(row=>row.variantId===variantId?line:row):[...items,line];
    }
    if(items.length>100)throw new Error("Your bag is limited to 100 different items.");
    save(KEY,items);publish({items});
  });
}
/** Validate a discount before storing it. @param {string} value */
export function setPromo(value){const promoCode=value.trim().toUpperCase();quote(subtotalOf(state.items),"STANDARD",promoCode);save(promoKey(state.user?.id),promoCode);publish({promoCode});}

/** Clear only the purchased lines, and only after the backend has accepted this order.
 * @param {object[]} orderedLines */
export function consumeBag(orderedLines) {
  return locked(async()=>{
    let items=state.user?(await request("cart")).items:readGuest();
    for (const {variantId,quantity} of orderedLines){
      const prior=items.find(r=>r.variantId===variantId);if(!prior)continue;
      const remaining=Math.max(0,prior.quantity-quantity);
      if(state.user)items=(await request("cart","PATCH",{variantId,quantity:remaining})).items;
      else items=items.flatMap(r=>r.variantId!==variantId?[r]:remaining?[{...r,quantity:remaining}]:[]);
    }
    if(!state.user)save(KEY,items);else revision();
    publish({items});setPromo("");
  });
}
export const shouldSync = key=>key===null||key===KEY||key===INVALIDATE||key===ACCOUNT||key===promoKey(state.user?.id);
