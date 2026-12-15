import {installAudio} from './soundSetup.ts'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,mkdtempDisposableSync,mkdtempSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {structured} from './codex.ts'
import {profiles,text,type Work} from './work.ts'
import {readNotes} from './team.ts'
import {teamFor} from '../src/roles.ts'
import type {Entry} from '../src/domain.ts'
import type {Batch,Recipe,Studio} from '../src/soundTypes.ts'

const hash=(buf:Buffer)=>createHash('sha256').update(buf).digest('hex')
const config=resolve('runtime/sound-python.local')
const python=()=>existsSync(config)?readFileSync(config,'utf8').trim():''
function number(value:unknown,min:number,max:number,fallback:number){
 if(value===undefined)return fallback
 if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw Error('Audio parameter outside the supported range.')
 return value
}
export function recipe(raw:any,library:string[],stable:boolean):Recipe{
 const name=text(raw.name,64),source=text(raw.source,80)
 if(!['synth',...library].includes(source)&&!(source==='stable'&&stable))throw Error('Choose a listed source or enable local AI for this batch.')
 const notes=raw.notes??[330,392,494]
 if(!Array.isArray(notes)||!notes.length||notes.length>6)throw Error('Choose one to six tones.')
 const seed=number(raw.seed,0,2147483647,Math.floor(Math.random()*2147483647))
 const cutoff=raw.cutoff===0?0:number(raw.cutoff,350,18000,0)
 const step=raw.step
 if(!Number.isInteger(seed)||step!==undefined&&(!/^Trail-[ABC]$/.test(source)||!Number.isInteger(step)||step<0||step>7))throw Error('Invalid seed or walking contact.')
 return {name,source,seed,step,cutoff,pitch:number(raw.pitch,-6,6,0),gain:number(raw.gain,-15,6,0),
  notes:notes.map(n=>number(n,80,3000,330)),spacing:number(raw.spacing,.03,.2,.075),decay:number(raw.decay,5,25,9),
  duration:number(raw.duration,1,5,3),prompt:source==='stable'?text(raw.prompt,450):''}
}
function folder(base:string,leaf:string){
 const dir=join(base,leaf)
 if(!existsSync(dir))mkdirSync(dir)
 if(!lstatSync(dir).isDirectory()||realpathSync(dir)!==dir)throw Error('Audio folder must be a local directory.')
 return dir
}
function render(dir:string,out:string,recipes:Recipe[],signal:AbortSignal){
 return new Promise<void>((ok,fail)=>{
   const child=spawn(python(),['-I',resolve('scripts/render_sound.py'),dir,out],{windowsHide:true,signal,timeout:240000,
    env:{...process.env,HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',TRANSFORMERS_OFFLINE:'1'}})
   child.stdout.resume()
   let log=''
   child.stderr.on('data',chunk=>{log=(log+chunk).slice(-1800)})
   child.on('error',()=>fail(Error('Check the local Python audio environment.')))
   child.on('close',code=>code===0?ok():fail(Error(log.includes('Generation clipped')?'A take clipped. Retry with a new seed.':'Rendering failed. Check the audio environment and local model files.')))
   child.stdin.on('error',()=>{})
   child.stdin.end(JSON.stringify(recipes))
 })
}
function wav(path:string){
 const st=lstatSync(path)
 if(!st.isFile()||st.nlink!==1||st.size>1300000)throw Error('Unexpected sound file.')
 const data=readFileSync(path)
 if(data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WAVE'||data.readUInt32LE(24)!==48000||data.readUInt16LE(22)!==1||data.readUInt16LE(34)!==24)throw Error('Expected a mono 48 kHz 24-bit WAV.')
 return data
}
export function soundDesk(db:Work['db']){
 const project=db.get('current','')
 const key='sounds:'+project
 if(!project||!db.get(key+':enabled',false))return
 const pending=db.get<Batch[]>(key,[]).filter(b=>!b.folder).length
 return {pending,ready:!!python()&&existsSync(python())}
}
export async function sounds(work:Work,b:Record<string,any>,signalControl=new AbortController()){
 const db=work.db,p=db.project(text(b.project)),key='sounds:'+p.id
 if(!/^[a-zA-Z0-9-]+$/.test(p.id))throw Error('Invalid project.')
 const artist=teamFor(p).find(r=>r.department==='Audio')?.name
 const root=folder(folder(realpathSync(db.dir),'sounds'),p.id)
 const bank=folder(root,'library')
 const library:string[]=existsSync(join(bank,'index.json'))?JSON.parse(readFileSync(join(bank,'index.json'),'utf8')):[]
 if(!Array.isArray(library)||library.some(k=>typeof k!=='string'||!/^[-a-zA-Z0-9_]{1,64}$/.test(k)))throw Error('Invalid sound library.')
 const state:Studio={artist,library,enabled:db.get(key+':enabled',false),ready:!!python()&&existsSync(python()),batches:db.get<Batch[]>(key,[])}
 const batch=state.batches.find(a=>a.id===b.batch)
 const save=()=>{db.put(key,state.batches);work.emit();return state}
 if(b.mode==='status')return state
 const read=(batch:Batch,i:number)=>{
   const clip=batch.clips[i]
   if(!clip||!Number.isInteger(i)||!/^[-a-f0-9]{36}$/.test(batch.id))throw Error('Unknown take.')
   const data=wav(join(root,batch.id,i+'.wav'))
   if(hash(data)!==clip.hash)throw Error('Preview changed. Render a new batch.')
   return data
 }
 if(b.mode==='listen'&&batch)return read(batch,b.index).toString('base64')
 if([...work.jobs.values()].some(job=>job.project===p.id))throw Error('Wait for active project work to finish.')
 if(b.mode==='enable'&&typeof b.enabled==='boolean'){
   db.put(key+':enabled',b.enabled);state.enabled=b.enabled;work.emit();return state
 }
 if(!state.enabled)throw Error('Enable audio production first.')
 if(b.mode==='install'&&!state.ready&&b.confirm===true){
   const id='audio-install'
   if(work.jobs.has(id))throw Error('Audio setup is already running.')
   work.jobs.set(id,{project:p.id,stop:signalControl})
   try{await installAudio();state.ready=true;return state}
   finally{work.jobs.delete(id);work.emit()}
 }
 if(b.mode==='approve'&&batch){
   const ids=b.selected
   if(batch.clips.some(c=>c.decision)||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(i=>!Number.isInteger(i)||!batch.clips[i]))throw Error('Choose unreviewed takes and refresh before approving again.')
   const dest=folder(root,'approved'),out=mkdtempSync(join(dest,'pending-'))
   try{
     batch.folder=join(dest,batch.id)
     batch.feedback=typeof b.feedback==='string'?b.feedback.trim().slice(0,1000):''
     batch.clips.forEach((c,i)=>{
       c.decision=ids.includes(i)?'approved':'revise'
       if(c.decision==='approved'){
         c.file=(i+1)+'-'+c.recipe.name.replace(/[^a-zA-Z0-9_-]+/g,'-')+'.wav'
         writeFileSync(join(out,c.file),read(batch,i),{flag:'wx'})
       }
     })
     writeFileSync(join(out,'manifest.json'),JSON.stringify(batch,null,2))
     renameSync(out,batch.folder)
     return save()
   }finally{if(existsSync(out))rmSync(out,{recursive:true,force:true})}
 }
 if(b.mode!=='render'||!state.ready)throw Error('Check audio setup and refresh.')
 const brief=text(b.brief,1600),id=randomUUID()
 const viaBen=b.designer===true,stable=b.stable===true
 const signal=signalControl.signal
 const job='audio:'+p.id
 work.jobs.set(job,{project:p.id,stop:signalControl})
 const timer=setTimeout(()=>signalControl.abort(),360000)
 const out=mkdtempSync(join(root,'render-'))
 try{
   let raw=b.recipes
   if(viaBen){
     if(!artist)throw Error('Add an audio designer to this team.')
     const flagged=batch?.clips.filter(c=>c.decision==='revise'||(!batch.folder&&b.redo===true)).map(c=>c.recipe)
     if(b.batch&&(!batch||!flagged?.length))throw Error('No flagged clips to revise.')
     const prompt=[
       'You are the office audio designer. Return ONLY JSON {"clips":[{"name":"Short title","source":"synth","notes":[330,392,494]}]}. No tools, file actions, code or claims about listening.',
       'Create 1 to 8 short game sounds. Pinewater renders your data locally. Choose source from '+JSON.stringify(['synth',...library,...stable?['stable']:[]])+'.',
       'synth is a warm plucked note sequence. notes 1-6 frequencies 80-3000 Hz, spacing 0.03-0.2 seconds, decay 5-25. Library sources use the exact recorded take. Trail-A/B/C accept step 0-7 for an individual contact. Optional pitch -6 to 6 semitones, gain -15 to 6 dB, cutoff 350-18000 Hz. Omit unused properties.',
       stable?'stable requires a short dry sound prompt under 450 characters and duration 1-5 seconds.':'No model generation. If a suitable sound cannot be made return an empty clips array.',
       'Project sound preferences: '+readNotes(profiles(db,p.id),artist).slice(-4500),
       flagged?'Revise only these flagged takes, one replacement per take: '+JSON.stringify(flagged):'',
       'Director brief: '+brief
     ].join('\n')
     using temp=mkdtempDisposableSync(join(tmpdir(),'pine-sound-'))
     const response=await work.run(temp.path,prompt,signal,(_,usage)=>{
       if(usage){
         const k='soundUsage:'+p.id,log=db.get<Entry[]>(k,[])
         log.push({at:Date.now(),by:'System',employee:artist,text:'Audio production',usage})
         db.put(k,log)
       }
     },false,undefined,p.models?.[artist])
     raw=structured(response).clips
     if(flagged&&raw?.length!==flagged.length)throw Error('The revised take count changed. Try a clearer brief.')
   }
   if(!Array.isArray(raw)||!raw.length||raw.length>8)throw Error('Select 1–8 takes. For new textures, try enabling Stable Audio.')
   const recipes=raw.map(r=>recipe(r,library,stable))
   for(const r of recipes)if(library.includes(r.source))wav(join(bank,r.source+'.wav'))
   await render(bank,out,recipes,signal)
   signal.throwIfAborted()
   const clips=recipes.map((recipe,i)=>({recipe,hash:hash(wav(join(out,i+'.wav')))}))
   renameSync(out,join(root,id))
   state.batches.unshift({id,brief,at:Date.now(),clips,parent:batch?.id})
   return save()
 }finally{
   clearTimeout(timer);work.jobs.delete(job);work.emit()
   if(existsSync(out))rmSync(out,{recursive:true,force:true})
 }
}
