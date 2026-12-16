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
const gestures=["rumble","huff-pair","warning","bark","snarl","huff","snort-grunt","snort-pair","inquiry","grunt","squeal","double-grunt"]
function vocal(raw:any,library:string[]){
 const gesture=text(raw.gesture,32),index=gestures.indexOf(gesture)
 if(index<0)throw Error('Choose a supported creature gesture.')
 const beds=index<6?Array.from({length:index===1?2:1},(_,i)=>'ChestBed-'+(index+1)+'-'+(i+1)):[]
 const textures=beds.length&&beds.every(k=>library.includes(k))?beds:undefined
 return {gesture,breath:number(raw.breath,0,2,1),textureMix:number(raw.textureMix,0,1.5,1),textures}
}
export function recipe(raw:any,library:string[],stable:boolean):Recipe{
 const name=text(raw.name,64),source=text(raw.source,80)
 if(source.startsWith('ChestBed-')||!['synth','creature',...library].includes(source)&&!(source==='stable'&&stable))throw Error('Choose a listed source or enable local AI for this batch.')
 const notes=raw.notes??[330,392,494]
 if(!Array.isArray(notes)||!notes.length||notes.length>6)throw Error('Choose one to six tones.')
 const seed=number(raw.seed,0,2147483647,Math.floor(Math.random()*2147483647))
 const cutoff=raw.cutoff===0?0:number(raw.cutoff,350,18000,0)
 const step=raw.step
 if(!Number.isInteger(seed)||step!==undefined&&(!/^Trail-[ABC]$/.test(source)||!Number.isInteger(step)||step<0||step>7))throw Error('Invalid seed or walking contact.')
 return {name,source,seed,step,...(source==='creature'?vocal(raw,library):{}),trim:source==='stable'&&raw.trim!==undefined?number(raw.trim,.15,5,1):undefined,cutoff,pitch:number(raw.pitch,-6,6,0),gain:number(raw.gain,-15,6,0),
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
   const child=spawn(python(),['-I',resolve('scripts/render_sound.py'),dir,out],{windowsHide:true,signal,timeout:720000,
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
function currentBatches(batches:Batch[]){
 const replaced=new Set(batches.map(b=>b.parent))
 return batches.filter(b=>b.folder||!replaced.has(b.id))
}
// The office badge only needs display data. Recipes, paths and WAVs stay at the desk.
export function pendingAudio(db:Work['db']){
 return db.projects().flatMap(p=>{
   const key='sounds:'+p.id
   if(!db.get(key+':enabled',false))return []
   const owner=teamFor(p).find(r=>r.department==='Audio')?.name??'Audio'
   return currentBatches(db.get<Batch[]>(key,[])).filter(b=>!b.folder).map(b=>({
     id:b.id,project:p.id,title:(b.clips[0]?.recipe.name||'Audio previews')+' · '+b.clips.length+' takes',
     updated:b.at,owner,pending:true
   }))
 })
}
export function soundDesk(db:Work['db']){
 const project=db.get('current','')
 const key='sounds:'+project
 if(!project||!db.get(key+':enabled',false))return
 const pending=currentBatches(db.get<Batch[]>(key,[])).filter(b=>!b.folder).length
 return {pending,ready:!!python()&&existsSync(python())}
}
export async function sounds(work:Work,b:Record<string,any>,signalControl=new AbortController(),assignment?:{id:string;count:number}){
 const db=work.db,p=db.project(text(b.project)),key='sounds:'+p.id
 if(!/^[a-zA-Z0-9-]+$/.test(p.id))throw Error('Invalid project.')
 const artist=teamFor(p).find(r=>r.department==='Audio')?.name
 const root=folder(folder(realpathSync(db.dir),'sounds'),p.id)
 const bank=folder(root,'library')
 const library:string[]=existsSync(join(bank,'index.json'))?JSON.parse(readFileSync(join(bank,'index.json'),'utf8')):[]
 if(!Array.isArray(library)||library.some(k=>typeof k!=='string'||!/^[-a-zA-Z0-9_]{1,64}$/.test(k)))throw Error('Invalid sound library.')
 const state:Studio={artist,library:library.filter(k=>!k.startsWith('ChestBed-')),enabled:db.get(key+':enabled',false),ready:!!python()&&existsSync(python()),batches:db.get<Batch[]>(key,[])}
 const visible=()=>({...state,batches:currentBatches(state.batches)})
 const batch=visible().batches.find(a=>a.id===b.batch)
 if(b.batch&&!batch)throw Error('Batch was replaced or removed. Refresh the sound desk.')
 const save=()=>{db.put(key,state.batches);work.emit();return visible()}
 if(b.mode==='status')return visible()
 const read=(batch:Batch,i:number)=>{
   const clip=batch.clips[i]
   if(!clip||!Number.isInteger(i)||!/^[-a-f0-9]{36}$/.test(batch.id))throw Error('Unknown take.')
   const data=wav(join(root,batch.id,i+'.wav'))
   if(hash(data)!==clip.hash)throw Error('Preview changed. Render a new batch.')
   return data
 }
 if(b.mode==='listen'&&batch)return read(batch,b.index).toString('base64')
 if([...work.jobs.values()].some(job=>job.project===p.id&&job.stop!==signalControl))throw Error('Wait for active project work to finish.')
 if(b.mode==='enable'&&typeof b.enabled==='boolean'){
   db.put(key+':enabled',b.enabled);state.enabled=b.enabled;work.emit();return visible()
 }
 if(!state.enabled)throw Error('Enable audio production first.')
 if(b.mode==='install'&&!state.ready&&b.confirm===true){
   const id='audio-install'
   if(work.jobs.has(id))throw Error('Audio setup is already running.')
   work.jobs.set(id,{project:p.id,stop:signalControl})
   try{await installAudio();state.ready=true;return visible()}
   finally{work.jobs.delete(id);work.emit()}
 }
 if(b.mode==='approve'&&batch){
   const ids=b.selected
   if(batch.clips.some(c=>c.decision)||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(i=>!Number.isInteger(i)||!batch.clips[i]))throw Error('Choose unreviewed takes and refresh before approving again.')
   const revise=b.revise??batch.clips.map((_,i)=>i).filter(i=>!ids.includes(i))
   if(!Array.isArray(revise)||new Set(revise).size!==revise.length||revise.some(i=>!Number.isInteger(i)||!batch.clips[i]||ids.includes(i)))throw Error('Choose separate takes to keep and revise.')
   const dest=folder(root,'approved'),out=mkdtempSync(join(dest,'pending-'))
   try{
     batch.folder=join(dest,batch.id)
     batch.feedback=typeof b.feedback==='string'?b.feedback.trim().slice(0,1000):''
     batch.clips.forEach((c,i)=>{
       c.decision=ids.includes(i)?'approved':revise.includes(i)?'revise':'skip'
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
 const signal=AbortSignal.any([signalControl.signal,AbortSignal.timeout(840000)])
 const job=assignment?.id??'audio:'+p.id
 if(!assignment)work.jobs.set(job,{project:p.id,stop:signalControl})
 const out=mkdtempSync(join(root,'render-'))
 try{
   let raw=b.recipes
   const subset=batch&&!batch.folder&&viaBen&&b.redo===true?b.revise:undefined
   if(subset!==undefined&&(!Array.isArray(subset)||!subset.length||new Set(subset).size!==subset.length||subset.some(i=>!Number.isInteger(i)||!batch!.clips[i])))throw Error('Select valid clips to revise.')
   if(viaBen){
     if(!artist)throw Error('Add an audio designer to this team.')
     const flagged=batch?.clips.filter((c,i)=>c.decision==='revise'||(!batch.folder&&b.redo===true&&(!subset||subset.includes(i)))).map(c=>c.recipe)
     if(b.batch&&(!batch||!flagged?.length))throw Error('No flagged clips to revise.')
     const prompt=[
       'You are the office audio designer. Return ONLY JSON {"clips":[{"name":"Short title","source":"synth","notes":[330,392,494]}]}. No tools, file actions, code or claims about listening.',
       'Create '+(assignment?'exactly '+assignment.count:flagged?'exactly '+flagged.length:'1 to 12')+' short game sounds. Pinewater renders your data locally. Choose source from '+JSON.stringify(['creature','synth',...state.library,...stable?['stable']:[]])+'.',
       'For creature vocals and revisions use source creature first. It makes original expressive game vocals with pitch contours, breath, formant filtering, short envelopes and mastering. Use gesture '+gestures.slice(0,6).join(', ')+' for deep chest calls, or '+gestures.slice(6).join(', ')+' for nasal calls. Optional breath 0–2 and textureMix 0–1.5 default 1. Seed 239 reproduces the reference contour, vary seed or pitch subtly for alternates. '+(library.includes('ChestBed-1-1')?'Local texture layers are mixed into chest gestures. Use textureMix 0 to omit them.':'Chest calls are procedural here.'),
       library.includes('ChestBed-1-1')?'Reference order in each gesture list is alert A/B/C, then attack A/B/C. For a marked revision, rebuild that gesture and adjust only the traits requested. Treat library takes as style references, not approvals. Do not send back an unchanged reference.':'',
       'Keep alerts distinct from short attacks. Preserve identity and timing on revisions. For metallic or clicky generations rebuild from a creature gesture. Use stable only for missing textures when allowed. Never substitute chimes for animals or claim a listening test. Example: {"name":"Deep alert","source":"creature","gesture":"rumble","seed":239}.',
       'synth is a warm plucked note sequence. notes 1-6 frequencies 80-3000 Hz, spacing 0.03-0.2 seconds, decay 5-25. Library sources use the exact recorded take. Trail-A/B/C accept step 0-7 for an individual contact. Optional pitch -6 to 6 semitones, gain -15 to 6 dB, cutoff 350-18000 Hz. Omit unused properties.',
       stable?'stable requires a short dry sound prompt under 450 characters and duration 1-5 seconds. Optional numeric trim 0.15 to 5 seconds crops from first audible onset.':'No model generation. If a suitable sound cannot be made return an empty clips array.',
       'Project sound preferences: '+readNotes(profiles(db,p.id),artist).slice(-4500),
       flagged?'Revise only these flagged takes, one replacement per take: '+JSON.stringify(flagged):'',
       'Director brief: '+brief
     ].join('\n')
     using temp=mkdtempDisposableSync(join(tmpdir(),'pine-sound-'))
     const taskId=assignment?.id??(batch?db.tasks(p.id).find(t=>t.productionBatch===batch.id)?.id:undefined)
     const response=await work.run(temp.path,prompt,signal,(_,usage,stats)=>{
       if(usage){
         const k='soundUsage:'+p.id,log=db.get<Entry[]>(k,[])
         log.push({at:Date.now(),by:'System',employee:artist,text:'Audio production',usage,metrics:{...stats,stage:'audio',taskId,runId:id,attempt:taskId?1+log.filter(e=>e.metrics?.taskId===taskId).length:1}})
         db.put(k,log)
       }
     },false,undefined,p.models?.[artist])
     raw=structured(response).clips
     if(flagged&&raw?.length!==flagged.length)throw Error('The revised take count changed. Try a clearer brief.')
   }
   if(!Array.isArray(raw)||!raw.length||raw.length>12)throw Error('Select 1–12 takes. For new textures, try enabling Stable Audio.')
   if(batch&&!batch.folder&&(!b.redo||raw.length!==(subset?.length??batch.clips.length)))throw Error('Wrong number of revision takes.')
   if(assignment&&(raw.length!==assignment.count||new Set(raw.map(c=>c.name)).size!==raw.length))throw Error('Designer returned a different count or duplicate names. Review the production brief.')
   const recipes=raw.map(r=>recipe(r,library,stable))
   for(const r of recipes){
     if(library.includes(r.source))wav(join(bank,r.source+'.wav'))
     for(const layer of r.textures??[])wav(join(bank,layer+'.wav'))
   }
   await render(bank,out,recipes,signal)
   signal.throwIfAborted()
   recipes.forEach((r,i)=>{
     const path=join(out,i+'.seed')
     if(existsSync(path))r.seed=Number(readFileSync(path,'utf8'))
   })
   const clips=recipes.map((recipe,i)=>({recipe,hash:hash(wav(join(out,i+'.wav')))}))
   renameSync(out,join(root,id))
   state.batches.unshift({id,brief,at:Date.now(),clips,parent:batch?.id,origin:batch?.origin??batch?.id})
   return save()
 }finally{
   if(!assignment)work.jobs.delete(job)
   work.emit()
   if(existsSync(out))rmSync(out,{recursive:true,force:true})
 }
}
