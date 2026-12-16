import type {Task} from './domain'
import type {Action} from './client'
import {useEffect,useRef,useState} from 'react'
import {AudioLines} from 'lucide-react'
import {request} from './client'
import type {Studio,Batch} from './soundTypes'
import './soundStudio.css'

type Drafts=Record<string,{choices:Record<number,'keep'|'revise'|'skip'>;feedback:string}>
const saved=new Map<string,{drafts:Drafts;brief:string;usage:string;batch:string}>()
export default function SoundStudio({project,action,tasks,inspect,initial}:{initial?:string;project:string;action:Action;tasks:Task[];inspect:(t:Task)=>Promise<void>}){
 const [usage,describe]=useState(()=>saved.get(project)?.batch===initial?saved.get(project)?.usage??'':'')
 const [studio,set]=useState<Studio>()
 const [busy,wait]=useState(false),[error,fail]=useState('')
 const [brief,write]=useState(()=>saved.get(project)?.brief??''),[stable,allow]=useState(false)
 const [selected,choose]=useState<string[]>([]),[current,show]=useState(initial??'')
 type Picks=Record<number,'keep'|'revise'|'skip'>
 const [drafts,saveDrafts]=useState<Drafts>(()=>saved.get(project)?.drafts??{})
 useEffect(()=>{saved.set(project,{drafts,brief,usage,batch:current});if(saved.size>20)saved.delete(saved.keys().next().value!)},[project,drafts,brief,usage,current])
 const [query,search]=useState(''),[libraryQuery,filterLibrary]=useState('')
 const [playing,play]=useState(-1)
 const player=useRef<HTMLAudioElement>(null),generation=useRef(0)
 const api=(mode:string,body={})=>request('sounds',{mode,project,...body})
 function stop(){
   generation.current++
   player.current?.pause()
   play(-1)
 }
 function select(id:string){stop();describe('');show(id);search('')}
 async function run(mode:string,body={}){
   wait(true);fail('');stop()
   try{
     const data:Studio=await api(mode,body)
     set(data)
     if(mode==='approve'){show(String((body as {batch:string}).batch))}
     if(mode==='render'){select(data.batches[0].id);choose([]);write('')}
   }catch(e){if(mode==='enable')set(studio);fail((e as Error).message)}
   finally{wait(false)}
 }
 useEffect(()=>{void run('status');return ()=>{generation.current++}},[project])
 async function listen(batch:Batch,index:number,reel=false,download=false){
   stop()
   const turn=generation.current
   const audio=player.current!
   fail('')
   try{
     const src='data:audio/wav;base64,'+await api('listen',{batch:batch.id,index})
     if(turn!==generation.current)return
     if(download){
       const a=document.createElement('a')
       a.download=batch.clips[index].file!
       a.href=src;a.click();return
     }
     audio.src=src
     audio.onended=()=>{
       if(turn!==generation.current)return
       if(reel&&index+1<batch.clips.length)void listen(batch,index+1,true)
       else stop()
     }
     play(index)
     await audio.play()
   }catch(e){if(turn===generation.current){stop();fail((e as Error).message)}}
 }
 const batch=studio?.batches.find(a=>a.id===current)??studio?.batches.find(a=>!!current&&a.origin===current)??studio?.batches.find(a=>!a.folder)??studio?.batches[0]
 const artist=studio?.artist
 const key=JSON.stringify([project,batch?.id,batch?.clips.map(c=>c.hash)])
 const {choices,feedback}=drafts[key]??{choices:{} as Picks,feedback:''}
 function chooseTake(value:Picks|((previous:Picks)=>Picks)){
   saveDrafts(old=>({...old,[key]:{feedback,choices:typeof value==='function'?value(old[key]?.choices??{}):value}}))
 }
 function note(value:string){saveDrafts(old=>({...old,[key]:{choices,feedback:value}}))}
 const pending=studio?.batches.filter(b=>!b.folder)??[]
 const next=pending[(pending.findIndex(b=>b.id===batch?.id)+1)%pending.length]
 const matches=(s:string,q:string)=>s.toLowerCase().replace(/[-_]/g,' ').includes(q.trim().toLowerCase().replace(/[-_]/g,' '))
 const linked=tasks.find(t=>t.audio?.batch===batch?.id&&t.audio&&!['cancelled','rejected'].includes(t.status))
 const locked=!!batch?.folder
 const indices=batch?.clips.map((_,i)=>i)??[]
 const retained=indices.filter(i=>(choices[i]??'keep')==='keep')
 const flags=indices.filter(i=>choices[i]==='revise')
 const rejected=batch?.clips.some(c=>c.decision==='revise')
 return <section className="ambience-plugin sound-studio" aria-label="Audio production">
   <strong><AudioLines size={18}/> Audio production</strong>
   <small>Preview local sound effects and export approved WAVs outside your game.</small>
   {error&&<div role="alert">{error} <button disabled={busy} onClick={()=>run('status')}>Refresh</button></div>}
   {busy&&<small role="status">Working on the office PC…</small>}
   {studio&&<label>Enable for this project<input type="checkbox" checked={studio.enabled} disabled={busy} onChange={e=>{const enabled=e.target.checked;set({...studio,enabled});void run('enable',{enabled})}}/></label>}
   <audio ref={player} hidden/>
   {studio?.enabled&&<>
     {!studio.ready?<><small>Install Python audio processing and FFmpeg on the office PC. Requires internet and uv or Python 3.11–3.13. Stable Audio is a separate optional download.</small>
       <button disabled={busy} onClick={()=>run('install',{confirm:true})}>Download and set up audio tools</button></>:<>
       <details><summary>Local library · no Codex usage</summary>
         <small>Select up to twelve sounds, or try the built-in chime.</small>
         <input type="search" aria-label="Search library" placeholder="Search library" value={libraryQuery} onChange={e=>filterLibrary(e.target.value)}/>
         <div className="sound-results">{['synth',...studio.library].filter(k=>matches(k==='synth'?'Soft chime':k,libraryQuery)||selected.includes(k)).map(k=><label key={k}>{k==='synth'?'Soft chime':k}<input type="checkbox" checked={selected.includes(k)} disabled={busy||selected.length>=12&&!selected.includes(k)} onChange={e=>choose(e.target.checked?[...selected,k]:selected.filter(x=>x!==k))}/></label>)}</div>
         <button disabled={busy||!selected.length} onClick={()=>run('render',{brief:'Local selection · '+selected.join(', '),recipes:selected.map(source=>({source,name:source==='synth'?'Soft chime':source}))})}>Preview selection ({selected.length})</button>
       </details>
       <textarea aria-label="Sound brief" maxLength={450} placeholder="Try three soft menu chimes…" value={brief} onChange={e=>write(e.target.value)}/>
       <label>Allow local Stable Audio<input type="checkbox" checked={stable} onChange={e=>allow(e.target.checked)}/></label>
       {artist&&<button disabled={busy||!brief.trim()} onClick={()=>run('render',{brief,designer:true,stable})}>Ask {artist} for a batch · uses Codex</button>}
       {stable&&<button disabled={busy||!brief.trim()} onClick={()=>run('render',{brief,stable,recipes:[{source:'stable',name:'Local effect',prompt:brief}]})}>Generate locally · no Codex</button>}
       <small>Local AI needs the downloaded Small-SFX model. Check source rights before using any take.</small>
     </>}
     {batch&&<>
       <small>{pending.length} pending batches · Picks and notes stay while this panel is open.</small>
       <div className="take-bulk">
         <button disabled={busy||!next||next.id===batch.id} onClick={()=>select(next.id)}>Next pending</button>
         <button disabled={busy} onClick={()=>run('status')}>Refresh batches</button>
       </div>
       <input type="search" aria-label="Find a batch or clip" placeholder="Find a batch or clip" value={query} onChange={e=>search(e.target.value)}/>
       {query.trim()&&<div className="sound-results" aria-label="Matching batches">
         {studio.batches.map(b=>{
           const clip=b.clips.find(c=>matches(c.recipe.name,query)||matches(c.recipe.source,query))
           return clip||matches(b.brief,query)?<button key={b.id} disabled={busy} onClick={()=>select(b.id)}>{b.folder?'Exported':'Pending'} · {clip?.recipe.name??b.brief.slice(0,52)}</button>:null
         })}
       </div>}
       <label>Batch<select aria-label="Audio batch" disabled={busy} value={batch.id} onChange={e=>select(e.target.value)}>
         {studio.batches.map((b,i)=><option key={b.id} value={b.id}>#{studio.batches.length-i} · {b.folder?'Exported':'Pending'} · {b.brief.slice(0,50)}</option>)}
       </select></label>
       {batch.brief.length>200?<details><summary>Production brief</summary><small>{batch.brief}</small></details>:<small>{batch.brief}</small>}
       <button onClick={()=>playing>=0?stop():listen(batch,0,true)}>{playing>=0?'Stop playback':'Play all takes'}</button>
       {!locked&&<>
         <div className="take-bulk"><button disabled={busy} onClick={()=>chooseTake({})}>Keep all</button><button disabled={busy} onClick={()=>chooseTake(Object.fromEntries(indices.map(i=>[i,'skip' as const])))}>Skip all</button></div>
         <small>For just a few clips, choose Skip all, then Keep your favourites. Revise marks clips for a separate request.</small>
       </>}
       {batch.clips.map(({recipe:r,decision},i)=><div className="sound-take" key={i}>
         <button onClick={()=>playing===i?stop():listen(batch,i)}>{playing===i?'Stop':'▶'} {r.name}</button>
         {!locked?<div className="take-choice" role="group" aria-label={r.name}>
           {(['keep','revise','skip'] as const).map(option=><button key={option} disabled={busy} aria-pressed={(choices[i]??'keep')===option} onClick={()=>chooseTake(old=>({...old,[i]:option}))}>{option[0].toUpperCase()+option.slice(1)}</button>)}
         </div>:decision==='approved'?<button onClick={()=>listen(batch,i,false,true)}>Save WAV</button>:<small>{decision==='revise'?'Marked for revision':'Skipped'}</small>}
         <details><summary>Recipe · {r.source}</summary><pre>{JSON.stringify(r,null,2)}</pre></details>
       </div>)}
       {!locked?<><small>{retained.length} to keep · {flags.length} to revise · {indices.length-retained.length-flags.length} skipped. Approval finalizes this selection and saves only kept clips privately. No Unity changes.</small>
         {!!flags.length&&<textarea aria-label="Revision notes" placeholder="What should change?" value={feedback} maxLength={1000} onChange={e=>note(e.target.value)}/>}
         {!!retained.length?<button className="primary" disabled={busy} onClick={()=>run('approve',{batch:batch.id,selected:retained,revise:flags,feedback})}>Approve and export {retained.length} WAV{retained.length===1?'':'s'}</button>:
         artist&&flags.length>0?<button disabled={busy||!feedback.trim()} onClick={()=>run('render',{batch:batch.id,designer:true,stable,brief:feedback,redo:true,revise:flags})}>Ask {artist} to revise {flags.length} · uses Codex</button>:<small>Choose at least one clip to keep or revise.</small>}
       </>:<>
         {rejected&&artist&&<>
           <small>Kept clips are safe. Send a separate request to remake only the marked clips.</small>
           <textarea aria-label="Changes for flagged clips" value={feedback} placeholder={batch.feedback||'What should change?'} maxLength={1000} onChange={e=>note(e.target.value)}/>
           <button disabled={busy||!(feedback.trim()||batch.feedback)} onClick={()=>run('render',{batch:batch.id,designer:true,stable,brief:feedback.trim()||batch.feedback})}>Ask {artist} to revise {batch.clips.filter(c=>c.decision==='revise').length} · uses Codex</button>
         </>}
         <strong>Approved · {linked?'Linked to Manager':'Ready for handoff'}</strong>
         {!linked&&<label className="column">When should these play? (optional)<input value={usage} onChange={e=>describe(e.target.value)} placeholder="For example, when a creature spots the player"/></label>}
         <button disabled={busy} onClick={async()=>{
           wait(true);fail('');stop()
           try{await inspect(linked??await action('soundPlan',{project,batch:batch.id,usage:usage.trim()}))}
           catch(e){fail(String(e))}finally{wait(false)}
         }}>{linked?'Open implementation plan':'Draft Unity integration plan'}</button>
         <small>{linked?'Manager tracks this batch.':'Rowan uses Codex to draft a plan.'} Pinewater adds approved WAVs with the code after plan approval.</small>
         <details><summary>Private export folder</summary>{batch.folder}</details>

       </>}
     </>}
   </>}
 </section>
}
