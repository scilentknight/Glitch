import { describe, expect, it, vi } from "vitest";
import { deliverMail, reconcileBatch, scheduleDrops } from "../scripts/worker.js";

const start=new Date("2026-03-01T10:00:00Z");
function outbox(key="confirmed:42") {
  const row={key,id:1,email:"buyer@example.test",subject:"Confirmation",text:"Order confirmed",attempts:0,sentAt:null,nextAttemptAt:start};
  const db={mailJob:{
    findMany:async({where})=>!row.sentAt && row.nextAttemptAt<=where.nextAttemptAt.lte?[structuredClone(row)]:[],
    updateMany:async({where,data})=>{
      if(row.sentAt || where.attempts!==row.attempts || where.nextAttemptAt && row.nextAttemptAt>where.nextAttemptAt.lte)return {count:0};
      if(data.attempts)row.attempts+=data.attempts.increment;
      if(data.sentAt)row.sentAt=data.sentAt;
      if(data.nextAttemptAt)row.nextAttemptAt=data.nextAttemptAt;
      return {count:1};
    },
    deleteMany:vi.fn(),
  }};
  return {db,row};
}
describe("notification worker",()=>{
  it("two workers claim a due message once, and a sent message stays sent",async()=>{
    const {db,row}=outbox(),send=vi.fn();
    expect(await Promise.all([deliverMail(db,send,()=>start),deliverMail(db,send,()=>start)])).toEqual([1,0]);
    expect(send).toHaveBeenCalledExactlyOnceWith(row.email,row.subject,row.text,row.key);
    expect(row.sentAt).toEqual(start);
    expect(await deliverMail(db,send,()=>start)).toBe(0);
  });
  it("failed SMTP stays queued and retries with the same stable message identity",async()=>{
    const {db,row}=outbox(),send=vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
    await deliverMail(db,send,()=>start);
    expect(row.sentAt).toBeNull();expect(row.nextAttemptAt).toEqual(new Date(+start+60000));
    await deliverMail(db,send,()=>start);expect(send).toHaveBeenCalledTimes(1);
    await deliverMail(db,send,()=>new Date(+start+60000));
    expect(row.attempts).toBe(2);expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
  });
  it("a disabled, expired or removed release does not send stale mail",async()=>{
    const {db}=outbox("drop:1:42"),send=vi.fn();
    db.dropSubscriber={count:vi.fn().mockResolvedValue(0)};
    await deliverMail(db,send,()=>start);
    expect(db.dropSubscriber.count.mock.calls[0][0].where.drop.enabled).toBe(true);
    expect(db.mailJob.deleteMany).toHaveBeenCalledOnce();expect(send).not.toHaveBeenCalled();
  });
  it("queues each launch and marks subscribers in the same commit, not by calling SMTP",async()=>{
    const sub={id:42,email:"fan@example.test",drop:{id:3,name:"First Light"}};
    const tx={dropSubscriber:{findMany:vi.fn().mockResolvedValueOnce([sub]).mockResolvedValueOnce([]),updateMany:vi.fn()},
      mailJob:{createMany:vi.fn()}};
    const db={drop:{updateMany:vi.fn()},$transaction:async fn=>fn(tx)};
    expect(await scheduleDrops(db,start,"https://shop.example")).toBe(1);
    expect(await scheduleDrops(db,start,"https://shop.example")).toBe(0);
    expect(tx.mailJob.createMany).toHaveBeenCalledExactlyOnceWith({skipDuplicates:true,data:[
      expect.objectContaining({key:"drop:3:42",email:sub.email,subject:"GLITCH / First Light is live"})]});
    expect(tx.dropSubscriber.findMany.mock.calls[0][0].where).toMatchObject({notifiedAt:null,drop:{enabled:true,startsAt:{lte:start}}});
    expect(tx.dropSubscriber.updateMany.mock.calls[0][0].data.notifiedAt).toEqual(start);
  });
  it("walks unresolved payments without one unavailable gateway blocking later attempts",async()=>{
    const rows=Array.from({length:12},(_,i)=>({id:i+1,provider:"ESEWA"}));
    const db={payment:{findMany:vi.fn().mockResolvedValueOnce(rows).mockResolvedValueOnce([])}};
    const lookup=vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const cursor=await reconcileBatch(db,lookup,0,start);
    expect(lookup).toHaveBeenCalledTimes(12);expect(cursor).toBe(12);
    expect(await reconcileBatch(db,lookup,cursor,start)).toBe(0);
    expect(db.payment.findMany.mock.calls[1][0].where.id).toEqual({gt:12});
  });
});
