import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const minute=60_000;
const liveAt=now=>({enabled:true,startsAt:{lte:now},OR:[{endsAt:null},{endsAt:{gt:now}}]});

/** Project timed release state and durably queue each subscriber's alert once.
 * notifiedAt denotes hand-off to the durable outbox; sentAt records SMTP acceptance.
 */
export async function scheduleDrops(db,now,origin) {
  const live=liveAt(now);
  await db.drop.updateMany({where:{...live,status:{not:"LIVE"}},data:{status:"LIVE"}});
  await db.drop.updateMany({where:{enabled:true,endsAt:{lte:now},status:{not:"PAST"}},data:{status:"PAST"}});
  await db.drop.updateMany({where:{enabled:true,startsAt:{gt:now},status:{not:"UPCOMING"}},data:{status:"UPCOMING"}});
  return db.$transaction(async tx=>{
    const subscriptions=await tx.dropSubscriber.findMany({where:{notifiedAt:null,drop:live},orderBy:{id:"asc"},take:100,
      select:{id:true,email:true,drop:{select:{id:true,name:true}}}});
    if(!subscriptions.length)return 0;
    await tx.mailJob.createMany({skipDuplicates:true,data:subscriptions.map(s=>({
      key:`drop:${s.drop.id}:${s.id}`,email:s.email,subject:`GLITCH / ${s.drop.name} is live`.slice(0,191),
      text:`${s.drop.name} has launched.\nExplore the drop: ${new URL("/drops",origin).href}`,
    }))});
    await tx.dropSubscriber.updateMany({where:{id:{in:subscriptions.map(s=>s.id)},notifiedAt:null},data:{notifiedAt:now}});
    return subscriptions.length;
  });
}

/** Lease only the job about to be sent. A dead worker's lease expires; stale
 * owners cannot overwrite the next claim. SMTP is at-least-once across crashes.
 */
export async function deliverMail(db,send,clock=()=>new Date()) {
  const jobs=await db.mailJob.findMany({where:{sentAt:null,nextAttemptAt:{lte:clock()}},
    orderBy:[{nextAttemptAt:"asc"},{id:"asc"}],take:25});
  let delivered=0;
  for(const job of jobs) {
    const now=clock();
    const claim=await db.mailJob.updateMany({where:{id:job.id,sentAt:null,nextAttemptAt:{lte:now},attempts:job.attempts},
      data:{attempts:{increment:1},nextAttemptAt:new Date(+now+5*minute)}});
    if(!claim.count)continue;
    const owner={id:job.id,sentAt:null,attempts:job.attempts+1};
    try {
      const drop=job.key.match(/^drop:(\d+):(\d+)$/);
      if(drop && !(await db.dropSubscriber.count({where:{id:Number(drop[2]),dropId:Number(drop[1]),email:job.email,drop:liveAt(clock())}}))) {
        await db.mailJob.deleteMany({where:owner});
        continue;
      }
      await send(job.email,job.subject,job.text,job.key);
    } catch {
      await db.mailJob.updateMany({where:owner,data:{nextAttemptAt:new Date(+clock()+minute*Math.min(360,2**Math.min(9,job.attempts)))}});
      console.warn("Mail delivery deferred",{job:job.id,attempt:job.attempts+1});
      continue;
    }
    const saved=await db.mailJob.updateMany({where:owner,data:{sentAt:clock()}});
    delivered+=saved.count;
  }
  return delivered;
}

/** Walk unresolved attempts by primary key so disconnected gateways and old
 * superseded forms cannot starve the rest. No charge or refund initiation here.
 */
export async function reconcileBatch(db,verify,after,now) {
  const attempts=await db.payment.findMany({where:{id:{gt:after},provider:{not:"COD"},status:{in:["PENDING","SUPERSEDED","REFUNDING"]},
    updatedAt:{lt:new Date(+now-2*minute)},NOT:{provider:"KHALTI",gatewayId:null}},
    include:{order:{select:{number:true,status:true}}},orderBy:{id:"asc"},take:12});
  for(let i=0;i<attempts.length;i+=3) {
    await Promise.all(attempts.slice(i,i+3).map(async attempt=>{
      try {await verify(attempt);}
      catch {console.warn("Gateway reconciliation deferred",{payment:attempt.id,provider:attempt.provider});}
    }));
  }
  return attempts.length===12 ? attempts.at(-1).id : 0;
}

async function main() {
  const [{prisma},{env},{sendMail},{reconcile}]=await Promise.all([
    import("../src/lib/prisma.js"),import("../src/lib/env.js"),import("../src/lib/mail.js"),import("../src/lib/orders-payments.js"),
  ]);
  const stop=new AbortController();
  for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>stop.abort());
  const once=process.argv.includes("--once");
  let cursor=0,lastSweep=0;
  try {
    do {
      const now=new Date();
      const tasks=[["drop scheduling",()=>scheduleDrops(prisma,now,env.NEXT_PUBLIC_APP_URL)],["mail dispatch",()=>deliverMail(prisma,sendMail)]];
      if(+now-lastSweep>=minute)tasks.push(["payment reconciliation",async()=>{
        cursor=await reconcileBatch(prisma,reconcile,cursor,now);
        lastSweep=+now;
      }]);
      for(const [name,run] of tasks) {
        if(stop.signal.aborted)break;
        try {await run();} catch(e) {
          console.error(`Worker ${name} failed`,{code:e.code ?? e.name});
          if(once)process.exitCode=1;
        }
      }
      if(!once && !stop.signal.aborted)await delay(5_000,null,{signal:stop.signal}).catch(()=>{});
    } while(!once && !stop.signal.aborted);
  } finally {await prisma.$disconnect();}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main();
