import {createHash} from "node:crypto";

const known=new Map([
 ["BBCD130B05FF00D098D7AA8D4AEC54ECCB094B09C30602CBD64D8F550ACE50AE",["msu-cmc",1,"МГУ · ВМК · ФИИТ","141 142"]],
 ["7CED81D30EA560CD747E1E008FFB0448C0AE34C74B64929BD8F653FD45A0E005",["msu-cmc",1,"МГУ · ВМК · ПМИ",Array.from({length:20},(_,i)=>101+i).join(" ")]],
 ["9B38406C1F4D95D12883AEBA4F0B0D8562E549F1A3D6CF15A1FB8C04AF8FAEC8",["mpgu-fno",2,"МПГУ · ФНО","201 202 203 204 205"]],
 ["625EC22404215ABAEF2ACFA44F6C37B75E067AFB683AB10FC5076D36F1B6A2F4",["msu-fgp",1,"МГУ · ФГП","101 102 103 104 105 106"]],
 ["C2302F9A1455BC2080C9BC8F465754F6C895080001FBC5539F1BEE2324A00FDE",["msu-cmc",2,"МГУ · ВМК",Array.from({length:20},(_,i)=>201+i).join(" ")]],
 ["AFE6000502D20F0BB56D6743EE11C1922C9E09D36C518DF9CF36D61043D92E26",["msu-fgp",4,"МГУ · ФГП","411гэу 421гид 431мгс 441гэмб 442гэмб 451гид_ин"]]
]);

export function lookup(data){
  return known.get(createHash("sha256").update(data).digest("hex").toUpperCase());
}
export function identify(text,hint){
  const words=text.toLowerCase();
  const faculty=words.match(/(?:^|\s)([a-z]+-[a-z0-9-]+)(?=\s|$)/)?.[1]||
    (/фно|начального образования/.test(words)?"mpgu-fno":/фгп|глобальных процессов/.test(words)?"msu-fgp":
     /вмк/.test(words)?"msu-cmc":hint?.[0]);
  const course=Number(words.match(/([1-6])\s*(?:-й\s*)?курс|курс\s*([1-6])/)?.slice(1).find(Boolean)||
    words.match(/^[a-z0-9-]+\s+([1-6])\s+/)?.[1]||hint?.[1]);
  const numbers=[...words.matchAll(/(?:^|[\s,№-])(\d{3})(?=[\s,.!а-я_-]|$)/g)];
  if(numbers.length!==1||!faculty||!course)return null;
  let group=numbers[0][1];
  if(hint){
    if(faculty!==hint[0]||course!==hint[1])return null;
    group=hint[3].split(" ").find(g=>g.startsWith(group));
    if(!group)return null;
  }
  return {faculty,course,group};
}

export const sessionHeader="дата;время;предмет;тип;преподаватель;аудитория";
export function sessionTable(text){
  const lines=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/).filter(s=>s.trim());
  if(!lines.length||lines.length>41)return null;
  const rows=lines.map(s=>s.trim().split(/[;|\t]|\s{2,}/).map(v=>v.trim()));
  if(rows[0].join(";").toLowerCase()===sessionHeader)rows.shift();
  if(!rows.length)return null;
  const seen=new Set(),out=[sessionHeader];
  for(const row of rows){
    if(row.length!==6||row.some(v=>v.length>100||/[<>\u0000-\u001f\ufffd]/.test(v)))return null;
    let [date,time,subject,kind,teacher,room]=row;
    date=date.replace(/^(\d\d)\.(\d\d)\.(20\d\d)$/,"$3-$2-$1");
    if(!/^20\d\d-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return null;
    time=time.replace(/^(\d):/,"0$1:");
    if(!/^(?:\?|(?:[01]\d|2[0-3]):[0-5]\d)$/.test(time)||!subject||!/^(экзамен|зач[её]т( с оценкой)?|консультация)$/i.test(kind))return null;
    const key=date+(time==="?"?subject:time);
    if(seen.has(key))return null;
    seen.add(key);
    out.push([date,time,subject,kind,teacher,room].join(";"));
  }
  const csv=out.join("\n");
  return csv.length<=3000?csv:null;
}
