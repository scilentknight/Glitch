"use client";

const locale = new Intl.NumberFormat("en-NP", { maximumFractionDigits: 2 });
/** @param {number} paisa Integer Nepalese paisa. */
export const money = paisa => `Rs. ${locale.format(paisa / 100)}`;
export const pretty = value => String(value ?? "").toLowerCase().replaceAll("_", " ").replace(/\b\w/g,x=>x.toUpperCase());
export const notify = message => window.dispatchEvent(new CustomEvent("glitch:notice",{detail:message}));
export const openAuth = (mode="login", prefill={}) => window.dispatchEvent(new CustomEvent("glitch:auth",{detail:{mode,...prefill}}));
let refreshing;
/** Share one refresh rotation across concurrently failing queries. */
export function renewSession() {
  if(!refreshing)refreshing=(async()=>{
    const work=async()=>{
      const current=await fetch("/api/v1/auth/me",{cache:"no-store"});
      if(current.ok&&(await current.json()).user)return true;
      return (await fetch("/api/v1/auth/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"})).ok;
    };
    return navigator.locks ? navigator.locks.request("glitch:refresh",work) : work();
  })().finally(()=>{refreshing=null;});
  return refreshing;
}

/** JSON API client: credentials stay in cookies; never expose opaque session tokens.
 * @param {string} path Path relative to /api/v1. @param {string} method @param {object} [body]
 * @returns {Promise<object|null>} */
export async function request(path,method="GET",body) {
  const options={method,cache:"no-store",credentials:"same-origin",headers:{"Accept":"application/json"}};
  if(body!==undefined){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(body);}
  const run=()=>fetch(`/api/v1/${path}`,options);
  let res=await run();
  if(res.status===401&&!path.startsWith("auth/")&&await renewSession())res=await run();
  const data = res.status===204? null : await res.json().catch(()=>null);
  if(!res.ok){
    const message=data?.message || "The request could not be completed. Please try again.";
    throw Object.assign(new Error(message),{status:res.status,errors:data?.errors||{},summary:data?.summary?.length?data.summary:[message]});
  }
  return data;
}

/** Follow only payment actions returned by the backend, without injecting HTML.
 * @param {object} result @param {object} router Next router. */
export function followOrder({number,action},router) {
  if(!action||action.type==="complete"){router.replace(`/order/${encodeURIComponent(number)}`);return;}
  const destination=new URL(action.url,window.location.origin);
  if(destination.protocol!=="https:" && destination.origin!==window.location.origin)throw new Error("Untrusted payment destination.");
  if(action.type==="redirect"){window.location.assign(destination.href);return;}
  if(action.type!=="form")throw new Error("Unrecognized payment response.");
  const form=document.createElement("form");
  form.method="post";form.action=destination.href;
  for(const [name,value] of Object.entries(action.fields)) {
    const el=document.createElement("input");el.type="hidden";el.name=name;el.value=String(value);form.append(el);
  }
  document.body.append(form);HTMLFormElement.prototype.submit.call(form);
}
