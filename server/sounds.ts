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
function feedback(value:unknown){
 if(value===undefined)return ''
 if(typeof value!=='string'||value.length>1000)throw Error('Keep audio feedback under 1,000 characters.')
 return value.trim()
}
function slots(value:unknown,batch:Batch){
 if(!Array.isArray(value)||new Set(value).size!==value.length||value.some(i=>!Number.isInteger(i)||!batch.clips[i]))throw Error('Select valid takes from the current batch.')
 return value as number[]
}
function earlier(batch:Batch,index:number,notes:string,shared:string){
 const c=batch.clips[index]
 return [...c.history??[],{batch:batch.id,index,name:c.recipe.name,hash:c.hash,notes,shared}]
}
function itemNotes(value:unknown,ids:number[]){
 const notes:Record<number,string>={}
 if(value===undefined)return notes
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid take feedback.')
 for(const [key,note] of Object.entries(value)){
   if(!ids.some(i=>String(i)===key))throw Error('Feedback belongs to another take.')
   notes[Number(key)]=feedback(note)
 }
 return notes
}
function pendingBatches(batches:Batch[],archived=false){
 return currentBatches(batches).filter(b=>Boolean(b.archived)===archived&&!b.dismissed&&(!b.folder||(!b.revisionSent&&!batches.some(a=>a.parent===b.id)&&b.clips.some(c=>c.decision==='revise'))))
}
function currentBatches(batches:Batch[]){
 const replaced=new Set(batches.map(b=>b.parent))
 return batches.filter(b=>b.folder||!replaced.has(b.id))
}
// The office badge only needs display data. Recipes, paths and WAVs stay at the desk.
export function pendingAudio(db:Work['db'],archived=false){
 return db.projects().flatMap(p=>{
   const key='sounds:'+p.id
   if(!db.get(key+':enabled',false))return []
   const owner=teamFor(p).find(r=>r.department==='Audio')?.name??'Audio'
   return pendingBatches(db.get<Batch[]>(key,[]),archived).map(b=>({
     id:b.id,project:p.id,title:(b.clips[0]?.recipe.name||'Audio previews')+' · '+b.clips.length+' takes',
     updated:b.at,owner,pending:true,revision:b.revision??0
   }))
 })
}
export function soundDesk(db:Work['db']){
 const project=db.get('current','')
 const key='sounds:'+project
 if(!project||!db.get(key+':enabled',false))return
 const pending=pendingBatches(db.get<Batch[]>(key,[])).length
 return {pending,ready:!!python()&&existsSync(python())}
}
export async function sounds(work:Work,b:Record<string,any>,signalControl=new AbortController(),assignment?:{id:string;count:number;names?:string[]}){
 const db=work.db,p=db.project(text(b.project)),key='sounds:'+p.id
 if(!/^[a-zA-Z0-9-]+$/.test(p.id))throw Error('Invalid project.')
 const artist=teamFor(p).find(r=>r.department==='Audio')?.name
 const root=folder(folder(realpathSync(db.dir),'sounds'),p.id)
 const bank=folder(root,'library')
 const library:string[]=existsSync(join(bank,'index.json'))?JSON.parse(readFileSync(join(bank,'index.json'),'utf8')):[]
 if(!Array.isArray(library)||library.some(k=>typeof k!=='string'||!/^[-a-zA-Z0-9_]{1,64}$/.test(k)))throw Error('Invalid sound library.')
 const state:Studio={artist,preference:db.get(key+':preference',''),library:library.filter(k=>!k.startsWith('ChestBed-')),enabled:db.get(key+':enabled',false),ready:!!python()&&existsSync(python()),batches:db.get<Batch[]>(key,[])}
 const visible=()=>({...state,batches:currentBatches(state.batches).map(batch=>{
   if(batch.folder&&state.batches.some(a=>a.parent===batch.id))batch.revisionSent=true
   return batch
 })})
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
 const previous=(batch:Batch,index:number,version:number)=>{
   const entry=Number.isInteger(index)&&Number.isInteger(version)&&batch.clips[index]?.history?.[version]
   const old=entry&&state.batches.find(a=>a.id===entry.batch)
   if(!entry||!old||old.clips[entry.index]?.hash!==entry.hash)throw Error('This previous version is unavailable.')
   return {data:read(old,entry.index),recipe:old.clips[entry.index].recipe}
 }
 if(b.mode==='listen'&&batch)return (b.version===undefined?read(batch,b.index):previous(batch,b.index,b.version).data).toString('base64')
 if([...work.jobs].some(([id,job])=>job.project===p.id&&!id.startsWith('thread:')&&!(id===assignment?.id&&job.stop===signalControl)))throw Error('Wait for active project work to finish.')
 if(b.mode==='enable'&&typeof b.enabled==='boolean'){
   db.put(key+':enabled',b.enabled);state.enabled=b.enabled;work.emit();return visible()
 }
 if(!state.enabled)throw Error('Enable audio production first.')
 if(b.mode==='preference'){
   if((state.preference??'')!==b.expected)throw Error('The project preference changed. Refresh the desk.')
   state.preference=feedback(b.preference)
   db.put(key+':preference',state.preference)
   return visible()
 }
 if(b.mode==='install'&&!state.ready&&b.confirm===true){
   const id='audio-install'
   if(work.jobs.has(id))throw Error('Audio setup is already running.')
   work.jobs.set(id,{project:p.id,stop:signalControl})
   try{await installAudio();state.ready=true;return visible()}
   finally{work.jobs.delete(id);work.emit()}
 }
 if(batch&&((batch.revision??0)!==(b.revision??0)||b.versionHash!==undefined&&batch.clips[b.index]?.hash!==b.versionHash))throw Error('This batch changed. Refresh batches and check your selection.')
 if(b.mode==='archive'&&batch&&typeof b.archived==='boolean'){
   batch.archived=b.archived
   batch.revision=(batch.revision??0)+1
   return save()
 }
 if(b.mode==='dismiss'&&batch){
   if(batch.folder||batch.clips.some(c=>c.decision==='approved')||b.confirm!==true)throw Error('Review your approvals before dismissing a batch.')
   batch.dismissed=true
   batch.clips.forEach(c=>c.decision='skip')
   batch.revision=(batch.revision??0)+1
   return save()
 }
 if(b.mode==='pick'&&batch){
   const [index]=slots([b.index],batch),clip=batch.clips[index]
   if(batch.folder||clip.decision==='approved'||!['approved','skip','pending'].includes(b.choice))throw Error('Choose a pending take.')
   if(b.choice==='approved')read(batch,index)
   batch.dismissed=false
   clip.decision=b.choice==='pending'?undefined:b.choice
   batch.revision=(batch.revision??0)+1
   return save()
 }
 if(b.mode==='approve'&&batch){
   const ids=slots(b.selected,batch)
   if(batch.folder||!ids.length||batch.clips.some((c,i)=>c.decision==='approved'&&!ids.includes(i)))throw Error('Keep approved takes in this export. Refresh before approving again.')
   const revise=slots(b.revise??batch.clips.map((_,i)=>i).filter(i=>!ids.includes(i)),batch)
   if(revise.some(i=>ids.includes(i)))throw Error('Choose separate takes to keep and revise.')
   const notes=itemNotes(b.notes,revise)
   const dest=folder(root,'approved'),out=mkdtempSync(join(dest,'pending-'))
   try{
     batch.dismissed=false
     batch.folder=join(dest,batch.id)
     batch.feedback=feedback(b.feedback)
     batch.clips.forEach((c,i)=>{
       c.decision=ids.includes(i)?'approved':revise.includes(i)?'revise':'skip'
       if(c.decision==='revise')c.feedback=notes[i]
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
 // Rebuild a private preview with only the requested replacements. Unchanged takes
 // retain their exact bytes, decisions, stable IDs and histories at the same indices.
 function replace(base:Batch,indices:number[],updates:{recipe:Recipe;data:Buffer;notes:string}[],id:string,brief:string,shared:string,fork=false){
   const source=base.folder||fork?indices:base.clips.map((_,i)=>i)
   const dest=mkdtempSync(join(root,'preview-'))
   try{
     const clips=source.map((i,to)=>{
       const before=base.clips[i],change=updates[indices.indexOf(i)]
       const bytes=change?.data??read(base,i)
       writeFileSync(join(dest,to+'.wav'),bytes,{flag:'wx'})
       const slot=before.slot??base.id+':'+i
       return change?{recipe:change.recipe,hash:hash(bytes),slot,history:earlier(base,i,change.notes,shared)}:{...before,slot}
     })
     renameSync(dest,join(root,id))
     if(!fork&&base.folder)base.revisionSent=true
     if(fork||base.folder)base.revision=(base.revision??0)+1
     const chatTask=!fork&&base.chatTask
     state.batches.unshift({id,brief,at:Date.now(),clips,parent:fork?undefined:base.id,origin:base.origin??base.id,...(chatTask?{chatTask}:{})})
     return save()
   }finally{if(existsSync(dest))rmSync(dest,{recursive:true,force:true})}
 }
 if(b.mode==='restore'&&batch){
   const [i]=slots([b.index],batch),c=batch.clips[i]
   if(b.confirm!==true)throw Error('Confirm restoring this version first.')
   const copy=previous(batch,i,b.version)
   return replace(batch,[i],[{...copy,notes:'Restored V'+(b.version+1)}],randomUUID(),'Restored '+copy.recipe.name,'',!!batch.folder||c.decision==='approved')
 }
 if(b.mode!=='render'||!state.ready)throw Error('Check audio setup and refresh.')
 const brief=text(b.brief,1600),id=randomUUID()
 const shared=feedback(b.shared??(batch?brief:undefined))
 const subset=batch?slots(batch.folder?batch.clips.flatMap((c,i)=>c.decision==='revise'?[i]:[]):b.revise??batch.clips.map((_,i)=>i),batch):undefined
 if(batch&&(!subset?.length||(!batch.folder&&b.redo!==true)||subset.some(i=>batch.clips[i].decision==='approved')||
   (batch.folder&&state.batches.some(a=>a.parent===batch.id))))throw Error('Choose pending clips. Refresh to see existing revisions.')
 const notes=itemNotes(b.notes,subset??[])
 if(batch)for(const i of subset!){
   read(batch,i)
   notes[i]??=batch.clips[i].feedback??''
 }
 const viaBen=b.designer===true,stable=b.stable===true
 const signal=AbortSignal.any([signalControl.signal,AbortSignal.timeout(840000)])
 const ownJob=!assignment||!!assignment.names
 const job=ownJob?'audio:'+p.id:assignment.id
 if(ownJob)work.jobs.set(job,{project:p.id,stop:signalControl})
 const out=mkdtempSync(join(root,'render-'))
 try{
   let raw=b.recipes
   if(viaBen){
     if(!artist)throw Error('Add an audio designer to this team.')
     const flagged=subset?.map(i=>({...batch!.clips[i].recipe,slot:i,change:notes[i]}))
     const original=batch&&state.batches.find(a=>a.id===(batch.origin??batch.id))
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
       state.preference?'Director-approved project audio style: '+state.preference:'',
       original?'Original production brief: '+original.brief.slice(0,1600):'',
       flagged?'Preserve each take’s identity. Follow its own change first, then shared directions. Return each numeric slot in the matching clip.':'',
       flagged?'Revise only these flagged takes, one replacement per take: '+JSON.stringify(flagged):'',
       assignment?.names?'Use each of these cue names once, in this order: '+JSON.stringify(assignment.names):'',
       'Director brief: '+brief
     ].join('\n')
     using temp=mkdtempDisposableSync(join(tmpdir(),'pine-sound-'))
     const taskId=assignment?.id??(batch?db.tasks(p.id).find(t=>t.productionBatch===(batch.origin??batch.id))?.id:undefined)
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
   if(subset){
     if(raw.length!==subset.length)throw Error('Wrong number of revision takes.')
     if(viaBen&&(raw.length>1||raw[0]?.slot!==undefined)){
       if(!subset.every(i=>raw.some((r:any)=>r?.slot===i)))throw Error('The designer did not match every marked take. Your previous versions are safe.')
       raw=subset.map(i=>raw.find((r:any)=>r.slot===i))
     }
   }
   if(assignment?.names)raw=raw.map((clip:Recipe,i:number)=>({...clip,name:assignment.names![i]}))
   if(assignment&&(raw.length!==assignment.count||new Set(raw.map((c:Recipe)=>c.name)).size!==raw.length))throw Error('Designer returned a different count or duplicate names. Review the production brief.')
   const recipes:Recipe[]=raw.map((r:any)=>recipe(r,library,stable))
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
   if(batch&&subset)return replace(batch,subset,recipes.map((recipe,i)=>({recipe,data:wav(join(out,i+'.wav')),notes:notes[subset[i]]})),id,brief,shared)
   const clips=recipes.map((recipe,i)=>({recipe,slot:id+':'+i,hash:hash(wav(join(out,i+'.wav')))}))
   renameSync(out,join(root,id))
   state.batches.unshift({id,brief,at:Date.now(),clips,...(assignment?.names?{chatTask:assignment.id}:{})})
   return save()
 }finally{
   if(ownJob)work.jobs.delete(job)
   work.emit()
   if(existsSync(out))rmSync(out,{recursive:true,force:true})
 }
}
