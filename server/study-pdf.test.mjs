import assert from "node:assert/strict";
import {interpret,interpretMany} from "./pdf-session.mjs";
const grid={groups:["211ая","212ая"],rows:[
 ["09.01.2027",["10:00 Английский, Экз, ауд. 1121 ; доц. Иванова А.А.","13:00 Китайский, Экз, ауд. 1122"]],
 ["13.01.2027",null],
 ["18.01.2027",Array(2).fill("12.00 История перевода; Экз., доц. Петров И.И.; ауд. 1157")]
]};
const run=(room,group="211ая")=>interpret(grid,{group},1,"test",async(_,o)=>{
 assert.ok(!o.body.includes("Китайский"));
 return Response.json({choices:[{message:{content:JSON.stringify([["10:00","Экзамен",room],["12:00","Экзамен","1157"]])}}]});
});
const plan=await run("1121");
assert.equal(plan.events.length,2);
assert.match(plan.note,/13\.01/);
assert.deepEqual(plan.events[1],["2027-01-18","12:00","История перевода","Экзамен","Петров И.И.","1157"]);
await assert.rejects(run("1122"),/mismatch/);
await assert.rejects(run("1121","213"),/column/);

const batch=await interpretMany(grid,grid.groups.map(group=>({group})),2,"test",async()=>Response.json({choices:[{message:{content:JSON.stringify([
  ["10:00","Экзамен","1121"],["12:00","Экзамен","1157"],
  ["13:00","Экзамен","1122"],["12:00","Экзамен","1157"]
])}}]}));
assert.deepEqual(batch.map(p=>p.events[0][5]),["1121","1122"]);
assert.deepEqual(batch[0].events[1],batch[1].events[1]);
