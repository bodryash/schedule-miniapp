import {stageChecked,review} from "./study-intake.mjs";
import {importStudyGroup} from "../worker/src/index.js";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const inputs=JSON.parse(readFileSync(new URL("./review-dec20.json",import.meta.url)));
for(const [key,d] of Object.entries(inputs)){
 const calls=[];
 const send=async(...args)=>{calls.push(args)};
 let pushes=0;
 const read=name=>JSON.parse(readFileSync(new URL("../docs/data/"+d.faculty+"/"+name+".json",import.meta.url)));
 if(d.mode==="existing"){
   const live=read("schedule").lessons.filter(l=>l.group===d.group && l.dates?.length);
   for(const [date,start,subject,type,teacher,room] of d.events)
     assert.ok(live.some(r=>r.subject===subject&&r.start===start&&r.dates.includes(date)&&r.type===type&&r.room===room&&r.teacher===teacher));
 }
 globalThis.fetch=async(url,opt)=>{
   if(url.includes("schedule.json"))return Response.json(read("schedule"));
   if(url.includes("groups.json"))return Response.json(read("groups"));
   if(key==="vmk"&&url.endsWith("/git/trees")){
     const [tree]=JSON.parse(opt.body).tree;
     const after=JSON.parse(tree.content).lessons,before=read("schedule").lessons;
     assert.equal(after.length,before.length);
     let changed=0;
     for(const [i,row] of after.entries()){
       if(!before[i].dates&&row.dates){
         assert.ok(row.group.startsWith("1")&&row.dates.every(date=>date<"2026-12-20"&&new Date(date).getUTCDay()===row.day));changed++;
       }else assert.deepEqual(row,before[i]);
     }
     assert.equal(changed,524);
   }
   if(url.endsWith("git/refs/heads/main")){
     assert.equal(JSON.parse(opt.body).force,false);pushes++;
     return Response.json({object:{sha:"test"}});
   }
   return Response.json({sha:"test",commit:{tree:{sha:"test"}}});
 };
 const publish=(f,c,g,csv,direct,dated,cutoff)=>importStudyGroup({GITHUB_TOKEN:"test"},f,c,g,csv,true,direct,dated,cutoff);
 await stageChecked(111,999,d,send);
 const token=calls[0][2];
 assert.equal(calls[0][0],999);
 assert.equal(calls.length,1);
 assert.match(await review(111,999,token,true,send,publish),/недоступен/);
 assert.equal(pushes,0);
 const result=await review(999,999,token,true,send,publish);
 console.log(key,calls[0][1].length,result);
 if(key==="vshp"){
   assert.match(calls[0][1],/13 января не включено/);
   const live=read("schedule").lessons;
   if(!live.some(l=>l.group===d.group&&l.dates?.includes("2027-01-09"))){
     assert.match(result,/Опубликовано/);
     assert.equal(pushes,1);
     assert.equal(calls.length,2);
     continue;
   }
 }
 // These approved drafts are now live. Replaying a historical upload must be harmless.
 if(d.mode!=="existing"){
   const live=read("schedule").lessons;
   if(key==="vmk"){
     const first=live.filter(r=>r.group.startsWith("1"));
     assert.ok(first.some(r=>r.dates?.includes("2027-01-05")));
     assert.equal(first.filter(r=>r.dates?.length>5&&r.dates.every(date=>date<"2026-12-20")).length,524);
   }else if(key==="iiy"){
     for(const row of d.events)assert.ok(live.some(r=>r.group===d.group&&r.start===row.start&&r.subject===row.subject&&r.room===row.room&&r.dates.join()===row.dates.join()));
   }else if(key==="fno"){
     for(const [date,start,subject,type,teacher,room] of d.events)
       assert.ok(live.some(r=>r.group===d.group&&r.start===start&&r.subject===subject&&r.type===type&&r.teacher===teacher&&r.room===room&&r.dates?.includes(date)));
   }
   assert.match(result,/Проверь группу/);
   assert.equal(pushes,0);
   assert.equal(calls.length,1);
   continue;
 }
 assert.match(result,/Сверка подтверждена/);
 assert.equal(pushes,d.mode==="existing"?0:1);
 assert.equal(calls.length,key==="culture"?1:2);
}
