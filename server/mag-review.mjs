// Frozen proposal for the 21 December faculty PDF. Never apply to a changed source.
const source="c2a3160c8cc39ea7affe6d897aa72e4bf215e9b9";
const endpoint="https://api.github.com/repos/bodryash/schedule-miniapp/contents/docs/data/fgp-session-2026.js";
export const proposals={
  mag21:"ФГП · 1-й курс магистратуры · исправление для 8 групп\n\nИнтегрированная магистратура (501, 502, 503)\n• Методология научных исследований — 21.12 в 11:30, ауд. 622, доц. О.В. Крухмалева. Старую запись 22.12 в 14:00 убираем.\n• 21.12 в 14:00 у 503 остаётся энергетика, ауд. 636.\n• 22.12 в 10:45 — современные международные отношения в условиях глобальных процессов, ауд. 636.\n• Добавляем консультацию 10.12 в 14:45, ауд. 555.\n\nВнешняя магистратура (511, 512, 513, 515, 516)\n• 21.12 остаётся свободным. 22.12 в 10:30 — методика, ауд. 509. 24.12 в 10:00 — международные отношения, ауд. 636.\n\nВ обеих программах обновляем аудитории по PDF и снимаем пометку «Проект». 36 записей с учётом консультации. Языки и ДВ остаются по выбору.\n\nПодтвердить публикацию в основном расписании?",
  photos21:"Проверка GigaChat · МГУ, ВШКПиУГС · 1-й курс\n\nДва фото из архива, 14 и 11 строк. Расписание уже подключено.\n\nСверено по оригиналам\n• Менеджмент в культуре — музыкальная культура 21.12 в 10:46 и 28.12 в 12:55, Д3. Модель потеряла обе даты в общей ячейке.\n• Менеджмент в спорте — практический спортивный менеджмент 24.12 в 16:30, Е629.\n• Всеобщая история — 15.01 в 09:00, Д4. Распознавание потеряло букву Д.\n• Английский, II группа Мишиной — 10:45, Е629, дата в источнике отсутствует.\n\nПодтвердить только сверку? Повторной публикации и сообщений студентам не будет."
};
export function revised(text){
  const rooms=["626","622","612","611Б","612","612","614","636","636","622","633","634","622","609А, 611А, 631, 633, 635","612","634","634","634","634",
    "626","622","612","611Б","612","612","614","509","633","636","622","609А, 611А, 631, 633, 635","112А","113А","610","626"];
  let i=0;
  const lines=text.split("\n").map(line=>{
    if(!line.includes('"groups": ["5'))return line;
    const e=JSON.parse(line.trim().replace(/,$/,""));
    const n=i++;
    e.subject=e.subject.replace(/\s*-\s*ауд\.\s*[\dА-Я]+$/u,"");
    e.room=rooms[n];
    e.confirmed=true;
    if(n===8)e.subject="Современные международные отношения в условиях глобальных процессов (зав.каф. Ю.Н. Саямов)";
    if(n===9)Object.assign(e,{day:"2026-12-21",start:"11:30",subject:"Методология научных исследований (доц. О.В. Крухмалева)"});
    if(n===28)e.subject="Международные отношения в контексте глобальных процессов (доц. К.А. Борисова)";
    const result="  "+JSON.stringify(e)+(line.trim().endsWith(",")?",":"");
    if(n!==0)return result;
    return "  "+JSON.stringify({day:"2026-12-10",start:"14:45",kind:"Консультация",subject:"Мегатренды мирового развития и глобальные проблемы современности (проф. В.С. Мирзеханов)",groups:e.groups,room:"555",confirmed:true})+",\n"+result;
  });
  if(i!==rooms.length)throw Error("unexpected group list");
  return lines.join("\n");
}
export async function publishReview(name,token){
  if(name==="photos21")return "Сверка двух фотографий подтверждена. Расписание не изменялось.";
  if(name!=="mag21"||!token)throw Error("unknown review");
  const headers={authorization:"Bearer "+token,"user-agent":"schedule-review","content-type":"application/json"};
  const r=await fetch(endpoint+"?ref=main",{headers,signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("read");
  const file=await r.json();
  if(file.sha!==source)return "График изменился после сверки. Перезапись отменена.";
  const content=Buffer.from(revised(Buffer.from(file.content,"base64").toString("utf8"))).toString("base64");
  const commit=await fetch(endpoint,{method:"PUT",headers,signal:AbortSignal.timeout(16000),
    body:JSON.stringify({sha:source,branch:"main",message:"Update owner-approved FGP first year master session from Dec 21 PDF",content})});
  if(!commit.ok)throw Error("publish");
  return "График магистратуры ФГП обновлён в main. Сайт обновится через несколько минут.";
}