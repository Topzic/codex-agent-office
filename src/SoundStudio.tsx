import type {Task} from './domain'
import type {Action} from './client'
import {useEffect,useRef,useState} from 'react'
import {AudioLines} from 'lucide-react'
import {request} from './client'
import type {Studio,Batch} from './soundTypes'
import './soundStudio.css'

export default function SoundStudio({project,action,tasks,inspect}:{project:string;action:Action;tasks:Task[];inspect:(t:Task)=>Promise<void>}){
 const [usage,describe]=useState('')
 const [studio,set]=useState<Studio>()
 const [busy,wait]=useState(false),[error,fail]=useState('')
 const [brief,write]=useState(''),[stable,allow]=useState(false)
 const [selected,choose]=useState<string[]>([]),[current,show]=useState('')
 const [flags,flag]=useState<number[]>([]),[feedback,note]=useState('')
 const [playing,play]=useState(-1)
 const player=useRef<HTMLAudioElement>(null),generation=useRef(0)
 const api=(mode:string,body={})=>request('sounds',{mode,project,...body})
 function stop(){
   generation.current++
   player.current?.pause()
   play(-1)
 }
 function select(id:string){stop();describe('');show(id);flag([]);note('')}
 async function run(mode:string,body={}){
   wait(true);fail('');stop()
   try{
     const data:Studio=await api(mode,body)
     set(data)
     if(mode==='approve'){show(String((body as {batch:string}).batch));note('')}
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
 const batch=studio?.batches.find(a=>a.id===current)??studio?.batches.find(a=>!a.folder)??studio?.batches[0]
 const artist=studio?.artist
 const linked=tasks.find(t=>t.audio?.batch===batch?.id&&t.audio&&!['cancelled','rejected'].includes(t.status))
 const locked=!!batch?.folder
 const retained=batch?.clips.map((_,i)=>i).filter(i=>!flags.includes(i))??[]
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
         <small>Select up to eight sounds, or try the built-in chime.</small>
         {['synth',...studio.library].map(k=><label key={k}>{k==='synth'?'Soft chime':k}<input type="checkbox" checked={selected.includes(k)} disabled={busy||selected.length>=8&&!selected.includes(k)} onChange={e=>choose(e.target.checked?[...selected,k]:selected.filter(x=>x!==k))}/></label>)}
         <button disabled={busy||!selected.length} onClick={()=>run('render',{brief:'Local selection · '+selected.join(', '),recipes:selected.map(source=>({source,name:source==='synth'?'Soft chime':source}))})}>Preview selection ({selected.length})</button>
       </details>
       <textarea aria-label="Sound brief" maxLength={450} placeholder="Try three soft menu chimes…" value={brief} onChange={e=>write(e.target.value)}/>
       <label>Allow local Stable Audio<input type="checkbox" checked={stable} onChange={e=>allow(e.target.checked)}/></label>
       {artist&&<button disabled={busy||!brief.trim()} onClick={()=>run('render',{brief,designer:true,stable})}>Ask {artist} for a batch · uses Codex</button>}
       {stable&&<button disabled={busy||!brief.trim()} onClick={()=>run('render',{brief,stable,recipes:[{source:'stable',name:'Local effect',prompt:brief}]})}>Generate locally · no Codex</button>}
       <small>Local AI needs the downloaded Small-SFX model. Check source rights before using any take.</small>
     </>}
     {batch&&<>
       <label>Batch<select aria-label="Audio batch" disabled={busy} value={batch.id} onChange={e=>select(e.target.value)}>
         {studio.batches.map((b,i)=><option key={b.id} value={b.id}>#{studio.batches.length-i} · {b.folder?'Exported':'Pending'} · {b.brief.slice(0,50)}</option>)}
       </select></label>
       <small>{batch.brief}</small>
       <button onClick={()=>playing>=0?stop():listen(batch,0,true)}>{playing>=0?'Stop playback':'Play all takes'}</button>
       {batch.clips.map(({recipe:r,decision},i)=><div className="sound-take" key={i}>
         <button onClick={()=>playing===i?stop():listen(batch,i)}>{playing===i?'Stop':'▶'} {r.name}</button>
         {!locked?<label>Revise<input type="checkbox" aria-label={'Revise '+r.name} checked={flags.includes(i)} disabled={busy} onChange={e=>flag(e.target.checked?[...flags,i]:flags.filter(x=>x!==i))}/></label>:decision==='approved'?<button onClick={()=>listen(batch,i,false,true)}>Save WAV</button>:<small>Flagged</small>}
         <details><summary>Recipe · {r.source}</summary><pre>{JSON.stringify(r,null,2)}</pre></details>
       </div>)}
       {!locked?<><small>Flag takes to leave out. Approval saves the remaining files in a private folder for handoff. No Unity changes.</small>
         {!!flags.length&&<textarea aria-label="Revision notes" placeholder="What should change?" value={feedback} maxLength={1000} onChange={e=>note(e.target.value)}/>}
         {!!retained.length?<button className="primary" disabled={busy} onClick={()=>run('approve',{batch:batch.id,selected:retained,feedback})}>Approve and export {retained.length} WAV{retained.length===1?'':'s'}</button>:
         artist&&<button disabled={busy||!feedback.trim()} onClick={()=>run('render',{batch:batch.id,designer:true,stable,brief:feedback,redo:true})}>Ask {artist} to redo all · uses Codex</button>}
       </>:<>
         <strong>Approved · {linked?'Linked to Manager':'Ready for handoff'}</strong>
         {!linked&&<label className="column">When should these play? (optional)<input value={usage} onChange={e=>describe(e.target.value)} placeholder="For example, when a creature spots the player"/></label>}
         <button disabled={busy} onClick={async()=>{
           wait(true);fail('');stop()
           try{await inspect(linked??await action('soundPlan',{project,batch:batch.id,usage:usage.trim()}))}
           catch(e){fail(String(e))}finally{wait(false)}
         }}>{linked?'Open implementation plan':'Draft Unity integration plan'}</button>
         <small>{linked?'Manager tracks this batch.':'Rowan uses Codex to draft a plan.'} Pinewater adds approved WAVs with the code after plan approval.</small>
         <details><summary>Private export folder</summary>{batch.folder}</details>
         {rejected&&artist&&<>
           <small>{batch.feedback}</small>
           <textarea aria-label="Changes for flagged clips" value={feedback} placeholder="Changes for flagged clips" maxLength={1000} onChange={e=>note(e.target.value)}/>
           <button disabled={busy||!(feedback.trim()||batch.feedback)} onClick={()=>run('render',{batch:batch.id,designer:true,stable,brief:feedback.trim()||batch.feedback})}>Ask {artist} to revise flagged takes · uses Codex</button>
         </>}
       </>}
     </>}
   </>}
 </section>
}
