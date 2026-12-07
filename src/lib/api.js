import { z } from "zod";

export class HttpError extends Error {
  /** @param {number} status @param {string} message @param {Record<string,string[]>} errors */
  constructor(status,message,errors={}) {super(message);this.status=status;this.errors=errors;this.summary=Object.values(errors).flat();}
}
/** Throw the browser validator's exact summary at the transport boundary. @param {object} result */
export function validation(result){if(!result.valid)throw new HttpError(422,"Please check the highlighted fields.",result.errors);}
/** Parse untrusted JSON or query values. @param {import("zod").ZodType} schema @param {unknown} value @returns {*} */
export function parse(schema,value){return schema.parse(value);}
/** Read structured JSON, limiting bytes even on chunked requests. @param {Request} req @returns {Promise<object>} */
export async function json(req){
  if(!req.headers.get("content-type")?.toLowerCase().includes("application/json"))throw new HttpError(415,"Use application/json.");
  const reader=req.body?.getReader();
  if(!reader)throw new HttpError(400,"Missing request body.");
  const pieces=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();throw new HttpError(413,"Request too large.");}pieces.push(value);}
  try{return JSON.parse(Buffer.concat(pieces).toString("utf8"));}catch{throw new HttpError(400,"Invalid JSON.");}
}
/** Adapt a service result or Response to an HTTP handler. @param {Function} fn @returns {Function} */
export const route=(fn)=>async(...args)=>{
  try{const value=await fn(...args);return value instanceof Response?value:Response.json(value??{});}
  catch(error){
    if(error instanceof z.ZodError){
      const errors={};for(const issue of error.issues)(errors[issue.path.join(".")||"form"]??=[]).push(issue.message);
      error=new HttpError(422,"Please check the highlighted fields.",errors);
    }
    if(error?.code==="P2002")error=new HttpError(409,"This record already exists.");
    if(error?.code==="P2025")error=new HttpError(404,"Record not found.");
    if(error?.code==="P2003")error=new HttpError(409,"This record is still in use.");
    const known=error instanceof HttpError;
    if(!known)console.error("Request failed",{method:args[0]?.method,path:new URL(args[0].url).pathname,kind:error?.constructor?.name,code:error?.code});
    const message=known?error.message:"Unable to complete this request.";
    return Response.json({message,errors:known?error.errors:{},summary:known&&error.summary.length?error.summary:[message]},{status:known?error.status:500,headers:{"Cache-Control":"no-store"}});
  }
};
