import assert from "node:assert/strict";
import {sourceLink,root,catalog,layer,build,windows} from "./psy-calendar.mjs";
import {importStudyGroup} from "../worker/src/index.js";
assert.equal(sourceLink(root+"schedule_group/209/"),"209");
assert.equal(sourceLink("https://example.org/schedule_group/209/"),undefined);
const gs=catalog('<h2>2 курс</h2><a href="/educat/raspisanie-uchebnykh-zanyatiy/schedule_group/209/">209</a><a href="/educat/raspisanie-uchebnykh-zanyatiy/schedule_group/210/">210</a>');
gs[0].layer=layer('<iframe src="https://calendar.yandex.ru/embed/day?&layer_ids=30135372&tz_id=Europe/Moscow">');
gs[1].layer="123";
const e={startTs:"2026-12-01T08:45:00",endTs:"2026-12-01T10:15:00",timezone:"Europe/Moscow",name:"Физиология (лекция) экзамен",location:"https://example.org/meeting",layerId:30135372};
const period=windows(new Date("2027-01-15"));
const plan=build(gs,[e,e,{...e,name:"Физиология - экзамен",startTs:"2027-01-05T10:00:00",endTs:"2027-01-05T11:30:00"}],period);
assert.deepEqual(plan.empty,["210"]);
assert.equal(plan.total,2);
assert.equal(plan.exams,1);
assert.equal(plan.schedule.lessons[0].room,"Онлайн");
assert.throws(()=>build(gs,[{...e,layerId:999}],period));
let pushed=0;
globalThis.fetch=async(url,options)=>{
 if(url.includes("tenants.json"))return Response.json([]);
 if(url.includes("git/trees/"))return Response.json({tree:["docs","data"].map(path=>({path,type:"tree",sha:"tree"}))});
 if(url.endsWith("/git/trees"))assert.equal(JSON.parse(options.body).tree.length,3);
 if(url.endsWith("git/refs/heads/main")){pushed++;return Response.json({object:{sha:"ok"}})}
 return Response.json({sha:"ok",commit:{tree:{sha:"test"}}});
};
const publish=yes=>importStudyGroup({GITHUB_TOKEN:"mock"},"msu-psy",2,"209","",yes,true,null,null,plan);
await assert.rejects(publish(false));
assert.equal(pushed,0);
assert.equal(await publish(true),"ok");
assert.equal(pushed,1);
