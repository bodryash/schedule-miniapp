// Only single-date rows from generated faculties are editable by this flow.
export function updatePlan(tenant,live,group,course,incoming){
  if(!/^uni-[a-f0-9]{12}$/.test(tenant.id)||tenant.path!==tenant.id||!live?.groups?.length)
    throw Error("Для существующего факультета нужна сверка изменений");
  const current=live.groups.find(g=>g.id===group);
  if(current&&Number(current.course)!==course)throw Error("Проверь курс");
  if(!current&&live.groups.some(g=>g.title?.replaceAll("/","-").toLowerCase()===group.toLowerCase()||g.id.toLowerCase()===group.toLowerCase()))throw Error("Проверь группу");
  const old=live.lessons.filter(l=>l.group===group);
  if(old.some(l=>l.dates?.length!==1||!l.start||!l.end))throw Error("Нужна сверка регулярных пар");
  const changes=[],seen=[];
  for(const row of incoming){
    const overlap=l=>l.dates[0]===row.dates[0]&&l.start<row.end&&row.start<l.end&&(!l.subgroup||!row.subgroup||l.subgroup===row.subgroup);
    if(seen.some(overlap))throw Error("Пересечение занятий "+row.dates[0]);
    seen.push(row);
    const found=old.filter(overlap);
    if(found.length>1)throw Error("Несколько совпадений "+row.dates[0]);
    const before=found[0];
    if(before){
      if(before.subgroup!==row.subgroup||before.start!==row.start)throw Error("Проверь подгруппу или перенос "+row.dates[0]);
      if(row.type==="Занятие"&&row.subject===before.subject)row.type=before.type;
      if(["end","subject","type","teacher","room"].every(k=>before[k]===row[k]))continue;
    }
    changes.push({before:before||null,row});
  }
  return {existing:!changes.length,addGroup:!current,changes,snapshot:JSON.stringify(old)};
}
