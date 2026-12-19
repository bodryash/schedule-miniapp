import {createDecipheriv, hkdfSync} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';

export function studyKeyHandler(env, dir, route) {
  const file = join(dir,'.study-key-v1');
  const secret = hkdfSync('sha256', env.BOT_TOKEN, 'schedule', 'study-key-v1', 32);
  function open(bytes) {
    if (!bytes || bytes.length>2048) throw Error('size');
    const buf=Buffer.from(bytes);
    const d=createDecipheriv('aes-256-gcm',secret,buf.subarray(0,12));
    d.setAuthTag(buf.subarray(12,28));
    const obj=JSON.parse(Buffer.concat([d.update(buf.subarray(28)),d.final()]).toString());
    if (!Number.isSafeInteger(obj.ts) || typeof obj.key!=='string' || obj.key.length<24) throw Error('invalid');
    return obj;
  }
  let last=0, busy=false;
  try {
    const saved=open(readFileSync(file));
    last=saved.ts;
    env.STUDY_AI_KEY ||= saved.key;
  } catch { /* First deployment or bot token rotation. */ }
  return async bytes=>{
    const {key,ts}=open(bytes);
    if (ts<=last || Math.abs(Date.now()-ts)>300000 || busy) return 409;
    busy=true;
    try {
      const reply=await route({STUDY_AI_KEY:key},'Объясни в двух предложениях, как образуется радуга').catch(()=>null);
      if (!reply?.answer) return 502;
      writeFileSync(file+'.tmp',bytes,{mode:0o600});
      renameSync(file+'.tmp',file);
      env.STUDY_AI_KEY=key;
      last=ts;
      return 204;
    } finally { busy=false; }
  };
}
