import {useState} from 'react'
import {CircleAlert,Plug} from 'lucide-react'
import type {Task} from './domain'
import type {Action} from './client'
import {blocker,failureReason,outstanding,playtest,reviewReady} from './blockers'

function Connection({task,action}:{task:Task;action:Action}){
 const [busy,setBusy]=useState(false)
 const [result,show]=useState('')
 async function check(){
   setBusy(true)
   try{
     const state=await action('unityStatus',{id:task.id})
     const mode=state.compiling?'Compiling':state.updating?'Updating':state.playing?'Play Mode':'Edit Mode'
     show('Connected to this project · '+mode+' · '+new Date().toLocaleTimeString()+'. This check did not run tests.')
   }catch(e){
     show((e as Error).message+' Check that the Unity MCP Server bridge is running in Unity’s Project Settings.')
   }finally{setBusy(false)}
 }
 return <>
   <button disabled={busy} onClick={check}><Plug size={16}/>{busy?'Checking…':'Check Unity connection'}</button>
   <small role="status">{result||'Read-only check · No AI tokens'}</small>
 </>
}

export function Blocker({task,action,inspect}:{task:Task;action?:Action;inspect?:(task:Task)=>void}){
 const info=blocker(task)
 if(!info)return null
 if(reviewReady(task))return <section className="playtest"><strong>Playtest received</strong><div>{task.request}</div><small>Automated tests passed. Your observations are saved.</small>{inspect&&<button onClick={()=>inspect(task)}>Open in Manager</button>}</section>
 if(playtest(task))return <section className="playtest">
   <strong>Ready to playtest</strong><div>{task.request}</div>
   <small>Automated checks passed. In-game checks are still open.</small>
   {inspect&&<button onClick={()=>inspect(task)}>Open playtest</button>}
 </section>
 const items=info.unity?outstanding(task.summary):[]
 return <section className="blocker" aria-label="Why this is blocked">
   <strong><CircleAlert size={18}/>{info.title}</strong>
   {inspect&&<b>{task.request.slice(0,120)}</b>}
   <div>{info.why}</div>
   <small>{task.patch?'Changes saved · Awaiting verification':task.canRestoreReview?'Earlier edits retained':task.audio?'Approved sounds remain attached.':task.plans.length?'Plan saved · Check the log for the last completed step.':'Your request is saved.'}</small>
   {!!failureReason(task)&&<details><summary>Technical details</summary><div style={{whiteSpace:'pre-wrap'}}>{failureReason(task)}</div></details>}
   <div><b>Next step</b><br/>{info.next.replace('results below','results in Manager')}</div>
   {items.length>0&&<details className="checks" open={!inspect}><summary>Outstanding checks ({items.length})</summary>
     <ol>{items.map((item,i)=><li key={i}>{item}</li>)}</ol>
   </details>}
   {inspect?<button onClick={()=>inspect(task)}>Open in Manager</button>:info.unity&&action&&<Connection task={task} action={action}/>}
 </section>
}
