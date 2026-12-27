import {handleStudyChat} from "./worker/src/index.js";
import fs from "node:fs";
import assert from "node:assert/strict";
let rows=[],answers=[];
global.fetch=async (url,opts)=>{
 if(url.includes("telegram.org")){answers.push(JSON.parse(opts.body));return Response.json({ok:true})}
 if(url.includes("cloud.ru"))return Response.json({choices:[{message:{content:'{"text":"выдуманное время"}'}}]});
 return Response.json(JSON.parse(fs.readFileSync("docs/data/"+(url.includes("tenants")?"tenants":"groups")+".json")));
};
const env={OWNER_ID:"11",STUDY_AI_KEY:"mock",STATS:{prepare(sql){return {bind(...args){if(sql.includes("INSERT INTO broadcasts"))rows.push(args);return this},first(){return {id:7,count:12}}}}}};
const ask=text=>handleStudyChat(env,{from:{id:11},chat:{id:11,type:"private"},text});
await ask("На завтра сделай для МГУ ФГП 3 курс (только 3 курс) рассылку о том что зачет по Английскому завтра будет в 9 утра - этой информации в приложении нет");
console.log(answers[0].text,rows[0]?.[3]);
assert.equal(rows.length,1);
assert.equal(rows[0][3],"g:"+JSON.parse(fs.readFileSync("docs/data/groups.json")).filter(g=>g.course===3&&g.level!=="магистратура").map(g=>g.id).join("|"));
assert.ok(answers[0].reply_markup.inline_keyboard[0][0].callback_data==="send:7");
assert.ok(!rows[0][0].includes("информации"));
for(const q of ["Разошли всем","Разошли ФГП 2 и 3 курсу, что экзамен","Не отправляй рассылку ФГП 3 курс что экзамен","Разошли ФГП 3 курс группе 321 что экзамен"])await ask(q);
assert.equal(rows.length,1);
env.STUDY_AI_KEY="";
await ask("Разошли ФГП 3 курсу, что завтра зачёт в 9 утра");
assert.equal(rows.length,2);
env.STUDY_AI_KEY="mock";
await ask("Разошли ФГП 3 курсу срочно");
assert.equal(rows.length,2);
assert.equal(await handleStudyChat(env,{from:{id:11},chat:{id:11,type:"private"},forward_origin:{},text:"Разошли ФГП 3 курсу что зачёт"}),false);
assert.equal(rows.length,2);

await ask("Разошли ФГП 3 курсу завтра зачёт в 9 утра");
assert.equal(rows.length,3);
