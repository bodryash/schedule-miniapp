// Reserve conservatively before each call. Never retry or release an uncertain charge.
export const cap=490_000_000; // micro-rubles, leave 10 ₽ below the shared provider limit
export function gemini(db,key,request=fetch,clock=Date.now){
  if(!key)return;
  db.exec("CREATE TABLE IF NOT EXISTS gemini_budget(month TEXT PRIMARY KEY, spent INTEGER NOT NULL)");
  return async (messages,vision=false)=>{
    const body=JSON.stringify({model:"google/gemini-3.1-flash-lite",messages,max_tokens:vision?3200:900,temperature:0.1});
    const bytes=Buffer.byteLength(body);
    if(bytes>(vision?6800000:16000))return null;
    const month=new Date(clock()+10800000).toISOString().slice(0,7);
    const cost=(n,m)=>Math.ceil(n*43+m*257);
    const hold=vision?cost(32000,3200):cost(bytes+1024,900);
    const reserved=db.prepare("INSERT INTO gemini_budget VALUES(?,?) ON CONFLICT(month) DO UPDATE SET spent=spent+excluded.spent WHERE spent+excluded.spent<=?").run(month,hold,cap);
    if(!reserved.changes)return null;
    try{
      const res=await request("https://foundation-models.api.cloud.ru/v1/chat/completions",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},
        signal:AbortSignal.timeout(vision?25000:12000),redirect:"error",body
      });
      if(!res.ok)return null;
      const data=await res.json();
      const {prompt_tokens:n,completion_tokens:m}=data.usage||{};
      if([n,m].every(v=>Number.isSafeInteger(v)&&v>0))
        db.prepare("UPDATE gemini_budget SET spent=spent+? WHERE month=?").run(cost(n,m)-hold,month);
      return data.choices?.[0]?.message?.content;
    }catch{return null}
  };
}
