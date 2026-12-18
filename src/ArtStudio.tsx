import {useEffect,useRef,useState} from 'react'
import {Download,Expand,Images,Plus,RefreshCw,TriangleAlert} from 'lucide-react'
import type {Action} from './client'
import {request} from './client'
import type {ArtBatch,ArtItem,ArtStudioState,ArtVersion} from './artTypes'
import type {Task} from './domain'
import ArtViewer,{ArtModal,type Slide} from './ArtViewer'
import './artStudio.css'
import {pixelGroups} from './pixelGroups'
import {PixelSettings,PixelPreview} from './PixelStudio'

type Props={pixel?:boolean;project:string;initial?:string;task?:Task;tasks:Task[];inspect:(t:Task)=>Promise<void>;action:Action}
type RequestItem={item:string;version?:string;note?:string}
type Draft={brief:string;names:string;refs:string}
type Notes={items:Record<string,string>;shared:string}
type Preview={slides:Slide[];initial:number}
type ReviewProps={
 project:string;batch:ArtBatch;studio:ArtStudioState;busy:boolean
 run:(mode:string,args?:object)=>Promise<ArtStudioState|undefined>
 handoff:()=>void;fail:(message:string)=>void;chat?:boolean
}

function useDraft<T,>(key:string,start:T){
 const [data,set]=useState<T>(()=>{
   try{return JSON.parse(localStorage.getItem(key)||'null')??start}catch{return start}
 })
 const [saved,mark]=useState(true)
 function save(next:T){
   set(next)
   try{localStorage.setItem(key,JSON.stringify(next));mark(true)}catch{mark(false)}
 }
 return [data,save,saved] as const
}

function NewBatch({project,task,busy,run}:{project:string;task?:Task;busy:boolean;run:ReviewProps['run']}){
 const names=task?.plans.at(-1)?.files.filter(f=>/\.png$/i.test(f)).map(f=>f.split('/').pop()!.slice(0,-4)).join('\n')
 const [draft,change,saved]=useDraft('studio:art:new:'+project+':'+(task?.id||''),{brief:task?.request??'',names:names??'',refs:''} as Draft)
 const lines=(value:string)=>value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 const subjects=lines(draft.names),references=lines(draft.refs)
 return <div className="art-stack">
   {task&&<small>Linked to this task. Keep the planned image order.</small>}
   <label>Art direction<textarea maxLength={4000} value={draft.brief} onChange={e=>change({...draft,brief:e.target.value})} placeholder="Describe the mood, palette and intended use."/></label>
   <label>Image names · one per line, up to 12<textarea value={draft.names} onChange={e=>change({...draft,names:e.target.value})} placeholder="Sunlit grove"/></label>
   <label>Optional project PNG paths · one per line, up to 6<textarea value={draft.refs} onChange={e=>change({...draft,refs:e.target.value})} placeholder="Art/Reference.png"/></label>
   {!saved&&<small role="alert">This browser could not save the draft. Keep the panel open.</small>}
   <button disabled={busy||!draft.brief.trim()||!subjects.length||subjects.length>12||references.length>6} onClick={async()=>{
     if(await run('create',{brief:draft.brief,names:subjects,references,task:task?.id}))change({brief:'',names:'',refs:''})
   }}><Plus/>Create batch · no AI usage</button>
 </div>
}

function Preferences({studio,busy,run}:{studio:ArtStudioState;busy:boolean;run:ReviewProps['run']}){
 const [style,edit]=useState(studio.style)
 return <details>
   <summary>Project style</summary>
   <div className="art-stack">
     <label>Apply to future batches<textarea value={style} maxLength={2000} onChange={e=>edit(e.target.value)} placeholder="Preferred palette, perspective, lighting and resolution…"/></label>
     <button disabled={busy||studio.style===style} onClick={()=>run('preferences',{style})}>Save project style</button>
   </div>
 </details>
}

async function readPNG(file:File):Promise<string>{
 if(file.size>8*1024*1024)throw Error('Select a PNG up to 8 MB.')
 if(file.type!=='image/png')throw Error('Select a PNG image.')
 return new Promise((resolve,reject)=>{
   const reader=new FileReader()
   reader.onload=()=>resolve(String(reader.result))
   reader.onerror=()=>reject(Error('Could not read the selected image. Choose the file again.'))
   reader.readAsDataURL(file)
 })
}

function Review({batch,studio,project,run,busy,handoff,fail,chat}:ReviewProps){
 const [versions,pick]=useDraft<Record<string,string>>('studio:art:views:'+project+':'+batch.id,{})
 const [filter,show]=useState('all')
 const [viewer,expand]=useState<Preview>()
 const [proposal,propose]=useState<RequestItem[]>()
 const [draft,store,saved]=useDraft<Notes>('studio:art:notes:'+project+':'+batch.id,{items:{},shared:''})
 const [images,setImages]=useState<Record<string,string>>({})
 const [broken,markBroken]=useState<string[]>([])
 const [retry,reload]=useState(0)
 const locked=!!batch.integration
 const selected=(item:ArtItem)=>item.versions.find(v=>v.id===versions[item.id])??item.versions.at(-1)
 const versionKey=(item:ArtItem,v?:ArtVersion)=>item.id+':'+(v?.id??'new')
 const refs=batch.references.map((name,index)=>({name,src:images['ref:'+index]}))
 const cards=batch.items.map(item=>{
   const v=selected(item)
   const index=item.versions.findIndex(x=>x.id===v?.id)
   const previous=item.versions.find(x=>x.id===v?.basedOn)??item.versions[index-1]
   const key=versionKey(item,v)
   const note=draft.items[key]
   const slide:Slide={name:item.name+' · V'+(index+1),src:images[key],
     previous:previous&&images[versionKey(item,previous)]?{name:item.name+' · V'+(item.versions.indexOf(previous)+1),src:images[versionKey(item,previous)]}:undefined}
   return {item,v,index,key,note,slide,previous}
 })
 // Keep only the displayed versions and their comparison partners in memory.
 const needed=JSON.stringify([
   ...batch.references.map((_,reference)=>({key:'ref:'+reference,reference})),
   ...cards.flatMap(({item,v,previous})=>[v,previous].flatMap(version=>version?[{key:versionKey(item,version),item:item.id,version:version.id}]:[]))
 ])
 useEffect(()=>{
   const controller=new AbortController()
   const entries=JSON.parse(needed) as {key:string;reference?:number;item?:string;version?:string}[]
   setImages(old=>Object.fromEntries(entries.filter(e=>old[e.key]).map(e=>[e.key,old[e.key]])))
   markBroken([])
   for(const {key,...data} of entries)if(!images[key]){
     request('art',{mode:'image',project,batch:batch.id,...data},controller.signal)
       .then(src=>{if(!controller.signal.aborted)setImages(old=>({...old,[key]:src}))})
       .catch(()=>{if(!controller.signal.aborted)markBroken(old=>[...old,key])})
   }
   return ()=>controller.abort()
 },[project,batch.id,needed,retry])

 const pending=cards.filter(c=>c.item.decision==='pending')
 const approved=cards.filter(c=>c.item.decision==='approved')
 const revisions=cards.filter(c=>c.note!==undefined)
 const generation=!!studio.artist&&studio.ready&&!locked
 const firstPending=(batch.menu||batch.pixel)&&batch.items[0].decision!=='approved'
 const toCreate=cards.filter(({item,v},i)=>!v&&item.decision==='pending'&&(!firstPending||i===0))
 const failed=toCreate.filter(c=>c.item.error&&!c.item.error.startsWith('Not started.'))
 const generated=cards.filter(c=>c.v).length
 const remaining=cards.filter(c=>!c.v&&c.item.decision==='pending').length-failed.length
 const visible=cards.filter(c=>filter==='all'||filter===c.item.decision||filter==='revise'&&c.note!==undefined)
 const slides=visible.filter(c=>!!c.slide.src).map(c=>c.slide)
 const disabled=locked||busy
 const author=studio.artist||'the artist'
 const changeNote=(key:string,value?:string)=>{
   const items={...draft.items}
   if(value===undefined)delete items[key];else items[key]=value
   store({...draft,items})
 }
 const revise=(rows:typeof cards)=>{
   const requests=rows.map(c=>({item:c.item.id,version:c.v?.id,note:[draft.shared.trim(),c.note?.trim()].filter(Boolean).join('\n')}))
   if(requests.some(r=>r.note.length>2000)){fail('Keep the combined shared and individual notes under 2,000 characters per image.');return}
   propose(requests)
 }
 const confirm=async()=>{
   if(!proposal)return
   propose(undefined)
   const updated=await run('generate',{items:proposal,confirm:true})
   const after=updated?.batches.find(b=>b.id===batch.id)
   if(!after)return
   const next={...versions},items={...draft.items}
   for(const req of proposal){
     const item=after.items.find(i=>i.id===req.item)
     if(!item||item.error||item.versions.length<=(batch.items.find(i=>i.id===req.item)?.versions.length??0))continue
     delete next[req.item]
     delete items[req.item+':'+req.version]
   }
   pick(next)
   store({items,shared:Object.keys(items).length?draft.shared:''})
   show('all')
 }
 const ready=approved.length>0&&!pending.length&&(!batch.menu||approved.length===cards.length)
 return <>
   <div className="art-stack art-summary">
     <details><summary>Brief and references</summary>
       <p>{batch.brief}</p>{batch.style&&<p>{batch.style}</p>}
       {!!refs.length&&<div className="art-refs">{refs.map(({name,src},i)=><button key={i} disabled={!src} onClick={()=>expand({slides:refs.filter(r=>r.src),initial:refs.slice(0,i).filter(r=>r.src).length})}>
         {src&&<img src={src} alt=""/>}{name.split('/').pop()}</button>)}</div>}
     </details>
     <div className="art-count"><b>{approved.length} approved</b><span>{pending.length} pending</span><span>{revisions.length} to revise</span><span>{cards.length-pending.length-approved.length} skipped</span></div>
     {batch.pixel&&<div role="status" className="pixel-progress">
       <progress aria-label="Sprites ready" value={generated} max={cards.length}/>
       <span>{generated} of {cards.length} ready · {failed.length} failed · {remaining} remaining</span>
     </div>}
     {batch.menu&&<small>Generated and imported scenes are center-cropped and scaled to 1672 × 941 with nearest-neighbor sampling before review. The original files stay unchanged.</small>}
     {firstPending&&!locked&&<small>Approve the first sample to set the visual direction before generating the rest.</small>}
     {batch.pixel&&!!failed.length&&generation&&<button className="primary" disabled={busy} onClick={()=>propose(failed.map(c=>({item:c.item.id})))}>
       Retry {failed.length} failed {failed.length===1?'sprite':'sprites'} · uses Codex</button>}
     {!!toCreate.length&&(!batch.pixel||failed.length!==toCreate.length)&&generation&&<button className="primary" disabled={busy} onClick={()=>propose(toCreate.map(({item})=>({item:item.id})))}>
       {firstPending?'Generate first preview':'Generate '+toCreate.length+' preview'+(toCreate.length>1?'s':'')} · uses Codex</button>}
     {!locked&&!generation&&<small>{studio.artist?'Codex is unavailable. Import PNGs or check your connection.':'Add an artist to the team or import PNGs.'}</small>}
     {!!broken.length&&<button onClick={()=>reload(n=>n+1)}>Some images failed to load · Retry</button>}
     <select aria-label="Filter artwork" value={filter} onChange={e=>show(e.target.value)}>
       <option value="all">All artwork</option><option value="pending">Pending</option><option value="revise">Marked for revision</option><option value="approved">Approved</option><option value="skip">Skipped</option>
     </select>
   </div>
   {!visible.length&&<button onClick={()=>show('all')}>No matches · Show all artwork</button>}
   {visible.map(({item,v,key,index,note,slide})=>{
     const active=item.decision==='approved'&&item.selected===v?.id
     const accepted=item.versions.findIndex(x=>x.id===item.selected)
     const decide=async(decision:ArtItem['decision'])=>{
       if(await run('decide',{item:item.id,version:v?.id,decision})&&decision!=='pending')changeNote(key)
     }
     return <article className="art-piece art-stack" aria-label={item.name} key={item.id}>
       <div className="art-line"><strong>{item.name}</strong>
         <small>{item.busy?'Generating…':item.decision==='approved'?'Approved V'+(accepted+1):item.decision==='skip'?'Skipped':'Pending'}</small>
       </div>
       {item.error&&<small role="alert">{item.error}</small>}
       {batch.pixel&&generation&&failed.some(c=>c.item===item)&&<button disabled={busy} onClick={()=>propose([{item:item.id}])}>Retry {item.name} · uses Codex</button>}
       {v&&<>
         {batch.pixel&&slide.src?<PixelPreview project={project} item={item.id} batch={batch.id} v={v} src={slide.src} reference={refs[0]?.src}/>:<button className="art-thumb" aria-label={'Expand '+item.name} disabled={!slide.src} onClick={()=>expand({slides,initial:slides.indexOf(slide)})}>
           {slide.src?<><img src={slide.src} alt={item.name}/><Expand/></>:broken.includes(key)?'Image unavailable':'Loading preview…'}
         </button>}
         <div className="art-line">
           <select aria-label={'Version of '+item.name} value={v.id} onChange={e=>pick({...versions,[item.id]:e.target.value})}>
             {item.versions.map((x,i)=><option key={x.id} value={x.id}>V{i+1} · {x.source==='codex'?'Generated':'Imported'}{item.selected===x.id?' ✓':''}</option>)}
           </select>
           <small>{v.width} × {v.height}</small>
         </div>
         {item.decision==='approved'&&!active&&!locked&&<small>Approving V{index+1} will replace V{accepted+1} as the chosen image. Both versions stay in history.</small>}
         {active&&!locked&&<details><summary>Change approval</summary><small>Keep all versions and return this image to review.</small> <button disabled={busy} onClick={()=>decide('pending')}>Undo approval</button></details>}
         {v.note&&<details><summary>Revision note</summary><p>{v.note}</p></details>}
         {active&&slide.src&&<a href={slide.src} download={item.name.replace(/[^a-zA-Z0-9_-]/g,'-')+'-v'+(index+1)+'.png'}><Download size={16}/>Download approved PNG</a>}
         {active&&index<item.versions.length-1&&<small>Newer versions are available in the version list.</small>}
         {!locked&&<div className="art-actions">
           <button disabled={busy||active||!slide.src} onClick={()=>decide('approved')}>{active?'Approved':accepted>=0?'Approve V'+(index+1):'Approve'}</button>
           <button disabled={busy} aria-expanded={note!==undefined} aria-pressed={note!==undefined} onClick={()=>changeNote(key,note===undefined?'':undefined)}>Revise</button>
           <button disabled={busy||item.decision==='approved'} onClick={()=>decide(item.decision==='skip'?'pending':'skip')}>{item.decision==='skip'?'Undo skip':'Skip'}</button>
         </div>}
         {note!==undefined&&!locked&&<>
           <label>Changes for {item.name} · V{index+1}
             <textarea value={note} maxLength={2000} disabled={busy} onChange={e=>changeNote(key,e.target.value)} placeholder="What should stay? What should change?"/>
           </label>
           <div className="art-line">
             <small>{saved?'Draft saved on this device':'Draft could not be saved'}</small>
             <button disabled={busy} onClick={()=>changeNote(key)}>Cancel revision</button>
           </div>
           <button disabled={busy||!generation||!note.trim()&& !draft.shared.trim()||!!firstPending&&item!==batch.items[0]} onClick={()=>revise(cards.filter(c=>c.item===item))}>Ask {author} to revise · uses Codex</button>
         </>}
       </>}
       {!v&&!locked&&!batch.menu&&<button disabled={busy} onClick={()=>decide(item.decision==='skip'?'pending':'skip')}>{item.decision==='skip'?'Undo skip':'Skip'}</button>}
       {!locked&&<details open={!v}><summary>{v?'Import another version':'Import PNG'}</summary>
         <input type="file" accept="image/png" aria-label={'Import PNG for '+item.name} disabled={disabled} onChange={async e=>{
           const file=e.target.files?.[0]; e.target.value=''
           if(!file)return
           try{
             if(await run('import',{item:item.id,data:await readPNG(file)})){
               const next={...versions};delete next[item.id];pick(next)
             }
           }catch(error){fail((error as Error).message)}
         }}/>
       </details>}
     </article>
   })}
   {!!revisions.length&&!locked&&<div className="art-stack art-summary">
     <strong>Revise {revisions.length} · {author}</strong>
     <small>{revisions.map(c=>c.item.name).join(' · ')}</small>
     <label>Shared changes (optional)<textarea value={draft.shared} disabled={busy} maxLength={1000} onChange={e=>store({...draft,shared:e.target.value})}/></label>
     <small>Only marked versions are sent. Previous approvals stay in place until you approve a replacement.</small>
     <button className="primary" disabled={busy||!generation||revisions.some(c=>!c.note?.trim()&&!draft.shared.trim()||!!firstPending&&c.item!==batch.items[0])} onClick={()=>revise(revisions)}>Request revisions · uses Codex</button>
   </div>}
   {!locked&&!firstPending&&pending.length>1&&pending.every(c=>c.v&&c.v===c.item.versions.at(-1)&&c.slide.src&&c.note===undefined)&&
     <button disabled={busy} onClick={()=>run('approveRemaining')}>Approve remaining {pending.length} previews</button>}
   {studio.game&&!locked&&batch.menu&&!ready&&cards.some(c=>c.item.decision==='skip')&&<small>Three scenes are needed for this menu. Undo a skip or import another version to continue.</small>}
   {chat?(ready||locked)&&<button disabled={busy} onClick={handoff} className="primary">Review in chat</button>:studio.game&&(ready||locked)&&<>
     {!locked&&<small>Preparing a plan locks this collection with the following approved versions. Finish revisions before linking.</small>}
     {!locked&&<small>{approved.map(c=>c.item.name+' V'+(c.item.versions.findIndex(x=>x.id===c.item.selected)+1)).join(' · ')}</small>}
     <button className="primary" disabled={busy} onClick={handoff}>{locked?'Open integration plan':'Prepare Unity integration'}</button>
     <small>Only approved versions are linked. Review the integration plan before any game changes.</small></>}
   {proposal&&<ArtModal name="Artwork permission" close={()=>propose(undefined)}>
     <div className="art-stack art-warning">
       <strong><TriangleAlert/>Allow {author} to generate {proposal.length} {proposal.length===1?'image':'images'}?</strong>
       {batch.pixel&&<small>Planned Codex requests · {pixelGroups(proposal.map(req=>({item:batch.items.find(i=>i.id===req.item)!,version:req.version})),batch.pixel).length}. Related sprites can share colors and layers. Revisions run individually.</small>}
       <p>Generation uses your Codex allowance. The creative brief, style, selected images, notes and references will be sent to Codex. Results stay in your private gallery. Original files and existing approvals stay unchanged.</p>
       {batch.menu&&proposal.some(req=>req.item!==batch.items[0].id)&&<small>The approved first scene is sent with the project references to keep the remaining scenes consistent.</small>}
       {proposal.map(req=>{
         const card=cards.find(c=>c.item.id===req.item)!
         return <div key={req.item}><b>{card.item.name}{req.version?' · V'+(card.index+1):''}</b>{req.note&&<p>{req.note}</p>}</div>
       })}
       <details><summary>Brief and project style</summary><p>{batch.brief}</p><p>{batch.style}</p></details>
       {!!refs.length&&<><b>Reference images</b><div className="art-refs">{refs.map(({name,src},i)=><button key={i} disabled={!src} onClick={()=>expand({slides:refs.filter(r=>r.src),initial:refs.slice(0,i).filter(r=>r.src).length})}>{src&&<img src={src} alt=""/>}{name.split('/').pop()}</button>)}</div></>}
       <small>Decline to keep your draft and return without generating anything.</small>
       <button className="primary" disabled={busy} onClick={confirm}>Approve and proceed</button>
       <button onClick={()=>propose(undefined)}>Decline</button>
     </div>
   </ArtModal>}
   {viewer&&<ArtViewer {...viewer} close={()=>expand(undefined)}/>}
 </>
}

export default function ArtStudio({pixel,project,initial,task,tasks,action,inspect}:Props){
 const [studio,set]=useState<ArtStudioState>()
 const [switching,toggle]=useState<boolean>()
 const [current,select]=useState(initial)
 const [busy,wait]=useState(false),[error,fail]=useState('')
 const [generating,setGenerating]=useState(false)
 const working=useRef(false),panel=useRef<HTMLDivElement>(null)
 const batch=studio?.batches.find(b=>b.id===current||b.task===current)??(initial?undefined:studio?.batches[0])
 const conversation=tasks.find(t=>t.chatId&&t.id===batch?.task)
 const running=studio?.batches.some(b=>b.items.some(i=>i.busy))
 const linked=studio?.batches.find(b=>b.task===task?.id&&!!task)
 async function run(mode:string,args:object={}){
   if(working.current)return
   working.current=true
   if(mode==='generate')setGenerating(true)
   wait(true); fail('')
   try{
     const next:ArtStudioState=await action('art',{project,mode,...(mode==='status'||mode==='enable'?{task:task?.id}:mode==='preferences'||mode==='create'?{}:{batch:batch?.id,revision:batch?.revision}),...args})
     if(mode==='pixelEnable')return await action('art',{project,mode:'status'}).then((s:ArtStudioState)=>{set({...s,batches:s.batches.filter(b=>b.pixel)});return s})
     if(pixel)next.batches=next.batches.filter(b=>b.pixel)
     if(mode==='create')select(next.batches[0]?.id)
     set(next)
     return next
   }catch(e){fail((e as Error).message);panel.current?.scrollIntoView({block:'start'})}
   finally{working.current=false;wait(false);setGenerating(false)}
 }
 async function handoff(){
   if(working.current||!batch)return
   if(conversation)return inspect(conversation)
   working.current=true;wait(true);fail('')
   try{await inspect(await action('art',{project,mode:'integrate',batch:batch.id,revision:batch.revision}))}
   catch(e){fail((e as Error).message);panel.current?.scrollIntoView({block:'start'})}
   finally{working.current=false;wait(false)}
 }
 useEffect(()=>{void run('status')},[project,initial])
 useEffect(()=>{
   if(!generating&&(!running||busy))return
   const controller=new AbortController()
   let pending=false
   const timer=setInterval(async()=>{
     if(pending)return
     pending=true
     try{
       const next:ArtStudioState=await request('art',{mode:'status',project},controller.signal)
       if(controller.signal.aborted||generating&&!working.current)return
       if(pixel)next.batches=next.batches.filter(b=>b.pixel)
       set(next)
     }catch{/* Keep the saved gallery visible while disconnected. */}
     finally{pending=false}
   },2000)
   return ()=>{clearInterval(timer);controller.abort()}
 },[running,busy,generating,project,pixel])
 return <div className="art-studio art-stack" ref={panel}>
   <div className="art-line"><strong><Images/>{batch?'Review artwork':'Create artwork'}</strong><button aria-label="Refresh gallery" disabled={busy} onClick={()=>run('status')}><RefreshCw/></button></div>
   {error&&<div role="alert">{error}</div>}
   {(busy||running)&&<small role="status">Working on the office PC…</small>}
   {studio&&<>
     <details open={!studio.enabled||!batch||!!pixel&&!studio.pixels}>
     <summary>Studio settings and new batch</summary>
     <div className="art-stack">
     <label className="art-enable">Enable for this project<input type="checkbox" checked={switching??(pixel?!!studio.pixels&&studio.enabled:studio.enabled)} disabled={busy||running} onChange={e=>{
       const enabled=e.target.checked
       toggle(enabled)
       void run(pixel?'pixelEnable':'enable',{enabled}).finally(()=>toggle(undefined))
     }}/></label>
     {pixel?studio.enabled&&studio.pixels&&<PixelSettings studio={studio} busy={busy} run={run}/>:studio.enabled&&<>
       <small>{studio.verified?'Image delivery verified':studio.ready?'Codex detected · first generation checks image delivery':'Codex unavailable · import PNGs locally'}. Approvals save privately. Installation is separate.</small>
       <Preferences key={studio.style} studio={studio} busy={busy} run={run}/>
       <details open={!batch||!!task&&!linked}>
         <summary>{task&&!linked?'Create artwork for this task':'New batch'}</summary>
         <NewBatch project={project} task={linked?undefined:task} busy={busy} run={run}/>
       </details>
     </>}
     </div></details>
     {studio.enabled&&(!pixel||studio.pixels)&&<>
       {!batch&&initial&&!task&&<small>This batch could not be found. <button onClick={()=>select(studio.batches[0]?.id)}>Browse gallery</button></small>}
       {batch&&<>
         <select aria-label="Artwork batch" value={batch.id} disabled={busy} onChange={e=>select(e.target.value)}>
           {studio.batches.map((b,i)=><option key={b.id} value={b.id}>#{studio.batches.length-i} · {b.items[0]?.name} · {b.items.length} images</option>)}
         </select>
         {conversation&&<button disabled={busy} onClick={handoff}>Return to chat</button>}
         <Review key={batch.id} {...{project,batch,studio,run,handoff,fail}} chat={!!conversation} busy={busy||!!running}/>
       </>}
     </>}
   </>}
 </div>
}
