import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile,mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';

const model='sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16';
const digest='6ba68a01ff3c5445aaf2d61e9b97b026f1149dcc9049d11af3f44f55176341d8';
export function voiceService(root) {
  const cwd=join(root,'speech-v1'), dir=join(cwd,model);
  let status='starting', running=false;
  const run=(file,args,input,timeout=25000)=>new Promise((resolve,reject)=>{
    const p=execFile(file,args,{cwd,timeout,maxBuffer:256*1024,env:{PATH:process.env.PATH,HOME:cwd,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1'}},
      (error,out)=>error?reject(error):resolve(out.trim()));
    p.stdin.on('error',()=>{}); p.stdin.end(input);
  });
  async function prepare(){
    await mkdir(cwd,{recursive:true,mode:0o700});
    const source=f=>new URL('./'+f,import.meta.url);
    const hash=async f=>createHash('sha256').update(await readFile(f)).digest('hex');
    await copyFile(source('asr.mjs'),join(cwd,'asr.mjs'));
    const lock='package-lock.json';
    if(await hash(source(lock))!==await hash(join(cwd,lock)).catch(()=>'' )||!await readFile(join(cwd,'node_modules/.package-lock.json')).catch(()=>null)){
      status='dependencies';
      for(const f of [lock,'package.json'])await copyFile(source(f),join(cwd,f));
      await run('npm',['ci','--ignore-scripts','--no-audit','--no-fund','--fetch-retries=1'],null,150000);
    }
    const archive=model+'.tar.bz2';
    if(await hash(join(cwd,archive)).catch(()=>'')!==digest){
      status='download';
      await run('curl',['-fsSL','--proto','=https','--max-time','120','--retry','1','-o',archive,'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/'+archive],null,250000);
      if(await hash(join(cwd,archive))!==digest)throw Error('checksum');
    }
    status='extract';
    // Minimal Ubuntu installations may have tar without the bzip2 program.
    // Copy only the verified model's required regular files, ignoring links.
    await run('python3',['-c',`
import pathlib, shutil, sys, tarfile
root = pathlib.Path(sys.argv[1])
required = ['tokens.txt', 'encoder.int8.onnx', 'decoder.onnx', 'joiner.int8.onnx', 'test_wavs/0.wav']
with tarfile.open(sys.argv[2], 'r:bz2') as source:
    for name in required:
        target = root / name
        member = source.getmember(target.as_posix())
        if not member.isfile():
            raise ValueError('expected file')
        target.parent.mkdir(parents=True, exist_ok=True)
        with source.extractfile(member) as data, target.open('wb') as output:
            shutil.copyfileobj(data, output)
`,model,archive]);
    status='test';
    if(!await run(process.execPath,['asr.mjs',dir,'test']))throw Error('no speech');
    status='ready';
  }
  prepare().catch(()=>{status='failed-'+status;});
  return {
    get status(){return status},
    async transcribe(input){
      if(status!=='ready'||running)return null;
      running=true;
      try{return await run(process.execPath,['asr.mjs',dir],input);}
      finally{running=false;}
    }
  };
}
