// Save the update and offset together. Only unhandled updates survive a restart.
export function telegramInbox(db, owner, handle, stats, concurrency=3) {
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_cursor(id INTEGER PRIMARY KEY,next_id INTEGER,saved INTEGER);
    CREATE TABLE IF NOT EXISTS telegram_inbox(id INTEGER PRIMARY KEY,lane TEXT,body TEXT,attempts INTEGER DEFAULT 0,due INTEGER DEFAULT 0)`);
  const cursor=db.prepare("SELECT * FROM telegram_cursor WHERE id=1").get();
  let offset=cursor && Date.now()-cursor.saved<6*86400000 ? cursor.next_id : 0;
  const save=db.prepare("INSERT OR IGNORE INTO telegram_inbox(id,lane,body) VALUES(?,?,?)");
  const checkpoint=db.prepare("INSERT OR REPLACE INTO telegram_cursor VALUES(1,?,?)");
  const heads=db.prepare("SELECT lane,min(id) AS id,attempts,due FROM telegram_inbox GROUP BY lane ORDER BY id");
  const read=db.prepare("SELECT body FROM telegram_inbox WHERE id=?");
  const remove=db.prepare("DELETE FROM telegram_inbox WHERE id=?");
  const retry=db.prepare("UPDATE telegram_inbox SET attempts=attempts+1,due=? WHERE id=?");
  const size=db.prepare("SELECT count(*) AS n FROM telegram_inbox");
  const active=new Map();
  let timer,closed=false,wake;
  Object.assign(stats,{queueVersion:1,retries:0,running:0,queued:0});
  function pump(){
    clearTimeout(timer);
    stats.queued=size.get().n;
    if(stats.queued<64)wake?.();
    if(closed)return;
    let next=Infinity;
    for(const job of heads.all()){
      if(active.has(job.lane))continue;
      if(job.due>Date.now()){next=Math.min(next,job.due);continue}
      if(job.lane!==owner && active.size-Number(active.has(owner))>=concurrency)continue;
      const task=Promise.resolve().then(()=>handle(JSON.parse(read.get(job.id).body))).then(()=>{
        remove.run(job.id);
        stats.processed++;
        stats.lastHandled=new Date().toISOString();
      },()=>{
        stats.retries++;
        retry.run(Date.now()+Math.min(60000,1000*2**job.attempts),job.id);
      }).finally(()=>{
        active.delete(job.lane);
        stats.running=active.size;
        pump();
      });
      active.set(job.lane,task);
      stats.running=active.size;
    }
    if(next<Infinity)timer=setTimeout(pump,Math.max(1,next-Date.now()));
  }
  owner=String(owner);
  pump();
  return {
    get offset(){return offset},
    async capacity(){
      if(stats.queued>=64)await new Promise(resolve=>{wake=resolve});
      wake=null;
      return Math.min(24,64-stats.queued);
    },
    enqueue(updates){
      if(closed||!updates.length)return;
      let end=offset;
      db.exec("BEGIN IMMEDIATE");
      try{
        for(const u of updates){
          if(u.update_id<offset)continue;
          const msg=u.message||u.edited_message||u.callback_query?.message||u.channel_post||u.my_chat_member||u.chat_member;
          const lane=msg?.chat?.id??u.callback_query?.from?.id??u.inline_query?.from?.id??"other";
          save.run(u.update_id,String(lane),JSON.stringify(u));
          end=Math.max(end,u.update_id+1);
        }
        checkpoint.run(end,Date.now());
        db.exec("COMMIT");
        offset=end;
      }catch(e){db.exec("ROLLBACK");throw e}
      pump();
    },
    async close(){closed=true;clearTimeout(timer);wake?.();await Promise.allSettled(active.values())}
  };
}
