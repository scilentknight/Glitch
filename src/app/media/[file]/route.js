import { readFile } from "node:fs/promises";
import path from "node:path";

/** Serve only immutable processed image IDs; Next production can serve uploads made after startup. */
export async function GET(request,{params}){
  const {file}=await params;
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.webp$/.test(file))return new Response(null,{status:404});
  try{
    const bytes=await readFile(path.join(process.cwd(),"public","uploads",file));
    return new Response(bytes,{headers:{"Content-Type":"image/webp","Cache-Control":"public, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"}});
  }catch(error){if(error.code!=="ENOENT")throw error;return new Response(null,{status:404});}
}
