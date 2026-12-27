import test from "node:test";
import assert from "node:assert/strict";
import {organize} from "./intake-ai.mjs";
import {sessionTable} from "./intake-match.mjs";
import {table} from "./study-intake.mjs";
const text="23.01.2027 в 10:00 Экзамен Право Иванов ауд. 625".replace(" в "," ");
const row=["23.01.2027","10:00","Право","Экзамен","Иванов","625"];
const mock=rows=>async()=>Response.json({choices:[{message:{content:JSON.stringify(rows)}}]});
test("verbatim session with different column order",async()=>{
  assert.match(sessionTable(await organize(text,10,"fake",mock([row]))),/2027-01-23;10:00;Право/);
});
test("reject invented time, missing row and personal contacts",async()=>{
  assert.equal(await organize(text,11,"fake",mock([[row[0],"10:30",...row.slice(2)]])),undefined);
  assert.equal(await organize(text+"\n"+text,11,"fake",mock([row])),undefined);
  assert.equal(await organize(text+" @contact",11,"fake",async()=>{throw Error("unexpected request")}),undefined);
});
test("weekly draft",async()=>{
  const r=["пн","2","История","лекция","Иванов","202"];
  assert.ok(table(await organize("пн 2 пара лекция История Иванов ауд. 202",12,"fake",mock([r]))));
});