import type {Task} from './domain'
import type {Action} from './client'
import {useEffect,useRef,useState} from 'react'
import {AudioLines} from 'lucide-react'
import {request} from './client'
import type {Studio,Batch} from './soundTypes'
import './soundStudio.css'

type Choice='revise'|'skip'|'pending'
type Draft={choices:Record<number,Choice>;feedback:string;notes:Record<number,string>;usage:string}
type Scratch={drafts:Record<string,Draft>;brief:string;batch:string}
const storageKey=(project:string)=>'sound-drafts:v2:'+project
function loadDrafts(project:string):Scratch{
 try{
   const value=JSON.parse(localStorage.getItem(storageKey(project))||'null')
   if(value?.drafts&&typeof value.brief==='string')return value
 }catch{}
 return {drafts:{},brief:'',batch:''}
}
// Sample the actual mono 24-bit preview, including WAVs with extended headers.
function waveform(encoded:string){
 const binary=atob(encoded)
 const view=new DataView(Uint8Array.from(binary,c=>c.charCodeAt(0)).buffer)
 for(let p=12;p+8<=view.byteLength;){
   const bytes=view.getUint32(p+4,true)
   if(binary.slice(p,p+4)==='data'){
     const size=Math.min(bytes,view.byteLength-p-8),bins=Array<number>(80).fill(0)
     for(let n=0;n+2<size;n+=3){
       const k=Math.floor(n/size*bins.length)
       bins[k]=Math.max(bins[k],Math.abs(view.getInt16(p+9+n,true)))
     }
     const max=Math.max(...bins,1)
     return bins.map(h=>Math.max(4,h*100/max))
   }
   p+=8+bytes+(bytes%2)
 }
 return []
}
export default function SoundStudio({project,action,tasks,inspect,initial}:{initial?:string;project:string;action:Action;tasks:Task[];inspect:(t:Task)=>Promise<void>}){
 const [scratch,save]=useState(()=>loadDrafts(project))
 const {brief,drafts}=scratch
 const [studio,set]=useState<Studio>()
 const [busy,wait]=useState(false),[error,fail]=useState(''),[notice,message]=useState('')
 const [stable,allow]=useState(false),[preference,prefer]=useState<string>()
 const [selected,choose]=useState<string[]>([]),[current,show]=useState(initial||scratch.batch)
 const [filter,view]=useState('all'),[query,search]=useState(''),[libraryQuery,filterLibrary]=useState('')
 const [playing,play]=useState(-1),[sample,setSample]=useState<{index:number;version?:number;bars:number[]}>()
 const [volume,setVolume]=useState(0.8),[elapsed,time]=useState(0),[duration,length]=useState(0),[loop,repeat]=useState(false)
 const player=useRef<HTMLAudioElement>(null),generation=useRef(0)
 const api=(mode:string,body={})=>request('sounds',{mode,project,...body})
 const batches=studio?.batches.filter(b=>!b.archived)??[]
 const archived=studio?.batches.filter(b=>b.archived)??[]
 const pending=batches.filter(b=>!b.dismissed&&(!b.folder||(!b.revisionSent&&b.clips.some(c=>c.decision==='revise'))))??[]
 const label=(b:Batch)=>b.dismissed?'Skipped':b.folder?pending.includes(b)?'Revisions due':'Exported':'Pending'
 const batch=batches.find(a=>a.id===current)??batches.find(a=>!!current&&(a.chatTask===current||a.origin===current))??pending[0]??batches[0]
 const conversation=tasks.find(t=>t.chatId&&t.id===batch?.chatTask)
 const artist=studio?.artist
 const locked=!!batch?.folder
 const key=batch?.id??''
 const draft:Draft=drafts[key]??{choices:{},feedback:batch?.feedback??'',notes:{},usage:''}
 const {choices,feedback,usage}=draft
 const indices=batch?.clips.map((_,i)=>i)??[]
 const resolved=!!studio?.batches.some(b=>b.parent===batch?.id&&!!b.parent)||!!batch?.revisionSent
 function status(i:number){
   const decision=batch?.clips[i]?.decision
   if(decision==='approved')return decision
   if(locked)return resolved&&decision==='revise'?'sent':decision??'skip'
   return choices[i]??decision??'pending'
 }
 const flags=indices.filter(i=>status(i)==='revise')
 const notes=Object.fromEntries(flags.map(i=>[i,draft.notes[i]??batch?.clips[i].feedback??'']))
 const approved=indices.filter(i=>status(i)==='approved')
 const unpicked=indices.filter(i=>status(i)==='pending')
 const skipped=indices.filter(i=>status(i)==='skip')
 const visible=indices.filter(i=>filter==='all'||filter===status(i))
 const next=pending[(pending.findIndex(b=>b.id===batch?.id)+1)%pending.length]
 const matches=(s:string,q:string)=>s.toLowerCase().replace(/[-_]/g,' ').includes(q.trim().toLowerCase().replace(/[-_]/g,' '))
 const linked=tasks.find(t=>t.audio?.batch===batch?.id&&t.audio&&!['cancelled','rejected'].includes(t.status))
 const target={batch:key,revision:batch?.revision??0}
 function write(brief:string){save(old=>({...old,brief}))}
 function update(partial:Partial<Draft>){
   save(old=>({...old,drafts:{...old.drafts,[key]:{...draft,...partial}}}))
 }
 useEffect(()=>{
   try{localStorage.setItem(storageKey(project),JSON.stringify({...scratch,batch:current}))}
   catch{fail('Browser storage is full or unavailable. Keep this panel open to preserve unsent notes.')}
 },[scratch,current,project])
 function stop(){
   generation.current++
   player.current?.pause()
   play(-1)
 }
 function select(id:string){stop();setSample(undefined);show(id);search('');view('all');message('')}
 async function run(mode:string,body:Record<string,unknown>={}){
   wait(true);fail('');stop();message('')
   try{
     const data:Studio=await api(mode,body)
     set(data)
     if(mode==='archive'){
       select(body.archived?'':String(body.batch))
       message(body.archived?'Batch moved to Archives.':'Batch restored.')
     }
     if(mode==='preference'){prefer(undefined);message('Project audio style saved.')}
     if(mode==='dismiss'){if(next&&next.id!==key)select(next.id);message('Batch skipped. Open it from the list to reconsider.')}
     if(mode==='pick'){
       if(body.choice==='approved')message('Approved privately. Export your picks when ready.')
       const later=unpicked.filter(i=>i!==body.index)
       if(body.choice==='approved'&&later.length){
         const focus=later.find(i=>i>Number(body.index))??later[0]
         if(filter==='pending'||filter==='all')requestAnimationFrame(()=>document.getElementById('take-'+focus)?.focus({preventScroll:false}))
       }
     }
     if(mode==='approve'){show(key);view('all');message('Saved the selected WAVs privately. No game files changed.')}
     if(mode==='restore'||mode==='render'){
       const fresh=data.batches[0]
       select(fresh.id)
       if(body.batch&&!locked&&batch&&fresh.parent===batch.id){
         const keep=indices.filter(i=>!flags.includes(i)&&batch.clips[i].hash===fresh.clips[i]?.hash)
         const copy:Draft={choices:{},notes:{},feedback:'',usage}
         for(const i of keep){copy.choices[i]=choices[i];copy.notes[i]=draft.notes[i]}
         save(old=>({...old,drafts:{...old.drafts,[fresh.id]:copy}}))
       }
       if(!body.batch){choose([]);write('')}
       message(mode==='restore'?'Previous version restored as a preview. Approvals are unchanged.':body.batch?'Revised takes are ready. Compare versions below.':'Your previews are ready.')
     }
   }catch(e){if(mode==='enable')set(studio);fail((e as Error).message)}
   finally{wait(false)}
 }
 useEffect(()=>{void run('status');const audio=player.current;return ()=>{generation.current++;audio?.pause()}},[project])
 async function listen(batch:Batch,index:number,reel=false,download=false,version?:number){
   stop()
   const turn=generation.current
   const audio=player.current!
   fail('')
   try{
     const encoded=await api('listen',{batch:batch.id,index,version})
     if(turn!==generation.current)return
     const src='data:audio/wav;base64,'+encoded
     if(download){
       const a=document.createElement('a')
       a.download=batch.clips[index].file!
       a.href=src;a.click();return
     }
     setSample({index,version,bars:waveform(encoded)})
     audio.src=src
     audio.volume=volume;audio.loop=!reel&&loop
     audio.onended=()=>{
       if(turn!==generation.current)return
       const follow=visible[visible.indexOf(index)+1]
       if(reel&&follow!==undefined)void listen(batch,follow,true)
       else stop()
     }
     play(index)
     await audio.play()
   }catch(e){if(turn===generation.current){stop();fail((e as Error).message)}}
 }
 function exportSelection(all:boolean){
   const selected=all?[...approved,...unpicked]:approved
   void run('approve',{...target,selected,revise:flags,feedback,notes})
 }
 function revision(){
   if(!batch)return
   void run('render',{...target,designer:true,stable,brief:feedback.trim()||'Use the individual take notes.',shared:feedback,notes,redo:true,revise:flags})
 }
 return <section className="ambience-plugin sound-studio" aria-label="Audio production">
   <strong><AudioLines size={18}/> Audio production</strong>
   <small>Preview local sound effects and export approved WAVs outside your game.</small>
   {error&&<div role="alert">{error} <button disabled={busy} onClick={()=>run('status')}>Refresh</button></div>}
   {busy&&<small role="status">Working on the office PC…</small>}
   {studio&&<label>Enable for this project<input type="checkbox" checked={studio.enabled} disabled={busy} onChange={e=>{const enabled=e.target.checked;set({...studio,enabled});void run('enable',{enabled})}}/></label>}
   {notice&&<small role="status">{notice}</small>}
   <audio ref={player} hidden onTimeUpdate={e=>time(e.currentTarget.currentTime)} onLoadedMetadata={e=>length(e.currentTarget.duration)}/>
   {studio?.enabled&&<>
     {!studio.ready?<><small>Install Python audio processing and FFmpeg on the office PC. Requires internet and uv or Python 3.11–3.13. Stable Audio is a separate optional download.</small>
       <button disabled={busy} onClick={()=>run('install',{confirm:true})}>Download and set up audio tools</button></>:<>
       <details><summary>Project audio style</summary>
         <small>These directions apply to future sounds. Individual revision notes stay with their own take.</small>
         <textarea aria-label="Project audio style" maxLength={1000} placeholder="Describe the style to keep across generations…" value={preference??studio.preference??''} onChange={e=>prefer(e.target.value)}/>
         <button disabled={busy||preference===undefined} onClick={()=>run('preference',{preference,expected:studio.preference??''})}>Save project style</button>
       </details>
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
     <details className="sound-archives">
       <summary>Archives ({archived.length})</summary>
       {!archived.length&&<small>Archived sound batches will appear here.</small>}
       {archived.map(b=><div className="sound-archive" key={b.id}>
         <span>{b.brief.slice(0,90)}<small>{new Date(b.at).toLocaleString()} · {b.clips.length} takes</small></span>
         <button disabled={busy} onClick={()=>run('archive',{batch:b.id,revision:b.revision??0,archived:false})}>Unarchive</button>
       </div>)}
     </details>
     {batch&&<>
       {conversation&&<button disabled={busy} onClick={()=>void inspect(conversation)}>Return to chat</button>}
       <small>{pending.length} pending batches · Drafts are saved in this browser. Approvals are saved on the office PC.</small>
       <div className="take-bulk">
         <button disabled={busy||!next||next.id===batch.id} onClick={()=>select(next.id)}>Next pending</button>
         <button disabled={busy} onClick={()=>run('archive',{...target,archived:true})}>Archive batch</button>
         <button disabled={busy} onClick={()=>run('status')}>Refresh batches</button>
       </div>
       <input type="search" aria-label="Find a batch or clip" placeholder="Find a batch or clip" value={query} onChange={e=>search(e.target.value)}/>
       {query.trim()&&<div className="sound-results" aria-label="Matching batches">
         {batches.map(b=>{
           const clip=b.clips.find(c=>matches(c.recipe.name,query)||matches(c.recipe.source,query))
           return clip||matches(b.brief,query)?<button key={b.id} disabled={busy} onClick={()=>select(b.id)}>{label(b)} · {clip?.recipe.name??b.brief.slice(0,52)}</button>:null
         })}
       </div>}
       <label>Batch<select aria-label="Audio batch" disabled={busy} value={batch.id} onChange={e=>select(e.target.value)}>
         {batches.map((b,i)=><option key={b.id} value={b.id}>#{batches.length-i} · {label(b)} · {b.brief.slice(0,50)}</option>)}
       </select></label>
       {batch.brief.length>200?<details><summary>Production brief</summary><small>{batch.brief}</small></details>:<small>{batch.brief}</small>}
       <label>Show takes<select aria-label="Filter takes" value={filter} onChange={e=>{stop();view(e.target.value)}}>
         <option value="all">All · {indices.length}</option>
         <option value="pending">Pending · {unpicked.length}</option>
         <option value="approved">Approved · {approved.length}</option>
         <option value="revise">Revise · {flags.length}</option>
         <option value="skip">Skipped · {skipped.length}</option>
       </select></label>
       <div className="take-bulk">
         <button disabled={!visible.length} onClick={()=>playing>=0?stop():listen(batch,visible[0],true)}>{playing>=0?'Stop playback':filter==='all'?'Play all takes':'Play visible takes'}</button>
         <button aria-pressed={loop} onClick={()=>{repeat(!loop);if(player.current)player.current.loop=!loop}}>Loop · {loop?'On':'Off'}</button>
       </div>
       <label>Preview volume · {Math.round(volume*100)}%
         <input type="range" min={0} max={1} step=".01" value={volume} onChange={e=>{const n=Number(e.target.value);if(player.current)player.current.volume=n;setVolume(n)}}/>
       </label>
       {!locked&&<>
         <div className="take-bulk">
           <button disabled={busy} onClick={()=>update({choices:Object.fromEntries(indices.map(i=>[i,status(i)==='revise'?'revise':'pending']))})}>Reset skips</button>
           <button disabled={busy} onClick={()=>update({choices:Object.fromEntries(indices.map(i=>[i,status(i)==='revise'?'revise':'skip']))})}>Skip all</button>
         </div>
         <small>Approve saves one take. Revise opens notes for that sound. Send the marked takes together below.</small>
       </>}
       {visible.length===0&&<small>No matching takes. Choose All to return to the batch.</small>}
       {visible.map(i=>{
         const clip=batch.clips[i],r=clip.recipe,choice=status(i),v=clip.history?.length??0
         return <div className="sound-take" key={i}>
           <button className="take-name" id={'take-'+i} onClick={()=>playing===i&&sample?.version===undefined?stop():listen(batch,i)}>{playing===i&&sample?.version===undefined?'■ Stop':'▶'} {r.name}{v>0?' · V'+(v+1):''}</button>
           {sample?.index===i&&<div className="sound-wave">
             <div aria-hidden="true">{sample.bars.map((h,n)=><i key={n} style={{height:h+'%',background:n/sample.bars.length<elapsed/(duration||1)?'var(--gold)':'#6ba999'}}/>)}</div>
             <input aria-label={'Seek '+r.name} type="range" min="0" max={duration||1} step=".001" value={Math.min(elapsed,duration||1)} onChange={e=>{if(player.current)player.current.currentTime=Number(e.target.value)}}/>
             <small>V{(sample.version??v)+1} · {elapsed.toFixed(2)} / {duration.toFixed(2)}s</small>
             <button onClick={()=>{if(playing===i)player.current?.pause();else void player.current?.play().catch(()=>fail('Play this take again.'));play(playing===i?-1:i)}}>{playing===i?'Pause':'Play'}</button>
           </div>}
           {choice==='approved'?<div className="take-bulk"><strong>✓ Approved</strong><button onClick={()=>listen(batch,i,false,true)}>Save WAV</button></div>:!locked?
             <div className="take-choice" role="group" aria-label={r.name}>
               <button disabled={busy} onClick={()=>run('pick',{...target,index:i,choice:'approved',versionHash:clip.hash})}>Approve</button>
               {(['revise','skip'] as const).map(option=><button key={option} disabled={busy} aria-pressed={choice===option} onClick={()=>update({choices:{...choices,[i]:choice===option?'pending':option}})}>{option==='skip'?'Skip':'Revise'}</button>)}
             </div>:<small>{choice==='revise'?'Marked for revision':choice==='sent'?'Revision sent':'Skipped'}</small>}
           {choice==='revise'&&<div className="take-notes">
             <small>What should change in {r.name}?</small>
             <textarea aria-label={'Changes for '+r.name} disabled={busy} value={notes[i]} maxLength={1000} onChange={e=>update({notes:{...draft.notes,[i]:e.target.value}})} placeholder="Keep the timing, soften the attack…"/>
           </div>}
           {clip.history&&<details><summary>Compare {v+1} versions</summary>
             {clip.history.map((h,n)=><div key={n} className="take-history">
               <small>V{n+1} · {h.name}</small>
               {h.notes&&<small>{h.notes}</small>}
               {h.shared&&<small>Shared · {h.shared}</small>}
               <div className="take-choice">
                 <button onClick={()=>listen(batch,i,false,false,n)}>▶ V{n+1}</button>
                 <button onClick={()=>listen(batch,i)}>▶ Current</button>
                 <button disabled={busy} onClick={()=>{if(window.confirm('Restore V'+(n+1)+' as a pending preview? Your existing approvals and previous takes stay safe.'))void run('restore',{...target,index:i,version:n,versionHash:clip.hash,confirm:true})}}>Restore</button>
               </div>
             </div>)}
           </details>}
           <details><summary>Recipe · {r.source}</summary><pre>{JSON.stringify(r,null,2)}</pre></details>
         </div>
       })}
       <small>{approved.length} approved · {flags.length} to revise · {skipped.length} skipped · {unpicked.length} pending</small>
       {!!flags.length&&<>
         <textarea aria-label="Revision notes" disabled={busy} placeholder="Shared notes for the marked takes (optional)" value={feedback} maxLength={1000} onChange={e=>update({feedback:e.target.value})}/>
         {artist?<button className="primary" disabled={busy||!studio.ready||!feedback.trim()&&flags.some(i=>!notes[i].trim())} onClick={revision}>Ask {artist} to revise {flags.length} · uses Codex</button>:<small>Add an audio designer in Team to request revisions.</small>}
         <small>Write a note on each marked take or a shared direction. Only those takes will be regenerated. No replanning.</small>
       </>}
       {!locked?<>
         {unpicked.length>0&&<button disabled={busy} onClick={()=>exportSelection(true)}>Approve remaining and export {approved.length+unpicked.length} WAVs</button>}
         {!!approved.length&&<button className="primary" disabled={busy} onClick={()=>{if(!unpicked.length||window.confirm('Export only the approved takes and skip the '+unpicked.length+' undecided? Revision requests stay available.'))exportSelection(false)}}>Export {approved.length} approved WAV{approved.length===1?'':'s'}</button>}
         {!approved.length&&!flags.length&&!unpicked.length&&!batch.dismissed&&<button disabled={busy} onClick={()=>run('dismiss',{...target,confirm:true})}>Finish without keeping any takes</button>}
         <small>Export finalizes the selection for handoff. Marked revisions can be sent separately. No Unity changes.</small>
       </>:conversation?<><small>The approved WAVs are ready for Rowan.</small>
         <button className="primary" disabled={busy} onClick={()=>void inspect(conversation)}>Review in chat</button>
         <details><summary>Private export folder</summary>{batch.folder}</details>
       </>:<>
         <strong>Approved · {linked?'Linked to Manager':'Ready for handoff'}</strong>
         {!linked&&<label className="column">When should these play? (optional)<input value={usage} onChange={e=>update({usage:e.target.value})} placeholder="For example, when a creature spots the player"/></label>}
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
