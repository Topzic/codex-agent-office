import {useEffect,useRef,useState} from 'react'
import {planOf,running,type Task,type Plan} from './domain'
import {failureReason} from './blockers'
import {request} from './client'
import {describeError,type Recovery} from './recovery'
import './managerRecovery.css'

export type Recover=(task:Task,action:string,target?:string)=>void

// Retain unsent text across in-app navigation only. Never put project text in browser storage.
const drafts=new Map<string,{comment:string;evidence:string;edited?:Plan}>()
export function useReviewDraft(t:Task){
 const plan=planOf(t)
 const key=JSON.stringify([t.project,t.id,t.plans.length,plan,t.status])
 const cached=drafts.get(key)
 const [edited,edit]=useState(cached?.edited??plan)
 const [comment,write]=useState(cached?.comment??'')
 const [evidence,setEvidence]=useState(cached?.evidence??'')
 useEffect(()=>{
   drafts.delete(key)
   if(!running(t.status)&&(comment||evidence||JSON.stringify(edited)!==JSON.stringify(plan))){
     drafts.set(key,{comment,evidence,edited})
     if(drafts.size>50)drafts.delete(drafts.keys().next().value!)
   }
 },[key,edited,comment,evidence])
 return {edited,edit,comment,write,evidence,setEvidence}
}

export function useReadiness(t:Task,enabled:boolean,recover:Recover){
 const [attempt,recheck]=useState(0)
 const [result,set]=useState<{key:string;issue?:Recovery}>()
 const key=enabled?JSON.stringify([t.id,t.revision,attempt]):''
 const callback=useRef(recover)
 useEffect(()=>{callback.current=recover})
 useEffect(()=>{
   if(!key){set(undefined);return}
   const controller=new AbortController()
   const done=(issue?:Recovery)=>{
     if(controller.signal.aborted)return
     set({key,issue})
     callback.current(t,'readiness',JSON.stringify(issue??null))
   }
   request('readiness',{id:t.id,revision:t.revision},controller.signal)
     .then(data=>done(data.issue)).catch(err=>done(err.issue??describeError(err.message)))
   return ()=>controller.abort()
 },[key])
 const checking=enabled&&result?.key!==key
 const issue=enabled&&result?.key===key?result.issue:undefined
 return {enabled,issue,checking,locked:checking||!!issue,recheck:()=>recheck(n=>n+1)}
}

export function PlanProgress({t,check,tasks,recover}:{t:Task;check:ReturnType<typeof useReadiness>;tasks:Task[];recover:Recover}){
 const plan=planOf(t)
 const {enabled,issue,checking,recheck}=check
 const complete=t.status==='completed'
 const reviewing=t.status==='reviewing'||t.status==='blocked'&&!!t.patch
 const test=['implemented','decision'].includes(t.status)
 const stages=plan?.kind==='audio'?['Planning','Approval','Production','Complete']:plan?.kind==='research'?['Planning','Approval','Research','Review','Complete']:['Planning','Approval','Implementation','Review','Playtest','Complete']
 const index=complete?stages.length-1:test?4:reviewing?3:t.status==='working'?2:plan&&t.status!=='planning'?1:0
 const owner=t.active.join(', ')||(complete?plan?.agents[0]??'Team':'You')
 const tip=complete?t.productionBatch?'Audition the batch at the sound desk.':'Work complete.':test?'Try the result and approve or request changes.':running(t.status)?'Follow progress in the run log.':reviewing?'Review outstanding checks before deciding.':t.canRestoreReview?'Return to your saved changes.':plan?'Review the plan and its scope.':'Review the planning feedback.'
 const help=()=>recover(t,'help')
 const advice=t.status==='blocked'&&!issue?describeError(failureReason(t)):undefined
 if(['cancelled','rejected'].includes(t.status))return null
 return <>
  <section className="task-steps" aria-label="Assignment progress">
   <ol>{stages.map((label,i)=><li key={label} aria-current={i===index?'step':undefined} className={i<index?'passed':''}>{label}</li>)}</ol>
   <small aria-live="polite">{checking?'Checking approved files…':issue?'You · '+issue.title:owner+' · '+tip}</small>
  </section>
  {issue&&<section className="blocker task-guidance" aria-label="Approval requirements">
   <strong>{issue.title}</strong>
   <div>{issue.why}</div>
   <small>{t.canRestoreReview?'Earlier edits retained · New attempt paused':'Plan saved · No new work started'}</small>
   <div><b>Next step</b><br/>{issue.next}</div>
   {issue.related.map(id=>{
     const other=tasks.find(task=>task.id===id)
     return other&&issue.actions.includes('task')?<div className="dependency-link" key={id}>
       {other.audio&&<small>{planOf(other)?.body.split('\n')[0].replace(/^#+ */,'').slice(0,155)}</small>}
       <button className="primary" onClick={()=>recover(t,'task',id)}>Open {other.request.replace(/^Integrate approved Unity sounds · (?:\d+-)?/,'').split('.wav')[0].replaceAll('-',' ').slice(0,80)}</button></div>:null
   })}
   {issue.actions.includes('team')&&<button onClick={()=>recover(t,'team')}>Open team</button>}
   {issue.actions.includes('plugins')&&<button onClick={()=>recover(t,'plugins')}>Open plugins</button>}
   {issue.actions.includes('connection')&&<button onClick={()=>recover(t,'connection')}>Check connection</button>}
   <button onClick={recheck}>Check again</button>
   <small>Read-only · No AI tokens</small>
   <button onClick={help}>Ask Rowan for help</button>
   <details><summary>{issue.files.length?'View '+issue.files.length+' protected file'+(issue.files.length===1?'':'s'):'Technical details'}</summary>
    {issue.files.map(file=><div key={file}>{file}</div>)}
    <small>{issue.detail}</small>
   </details>
  </section>}
  {advice?.actions.includes('plugins')&&<button onClick={()=>recover(t,'plugins')}>Open plugins</button>}
  {advice?.actions.includes('connection')&&<button onClick={()=>recover(t,'connection')}>Check Codex sign-in</button>}
  {!issue&&t.status==='blocked'&&<button onClick={help}>Ask Rowan for help</button>}
  {enabled&&!checking&&!issue&&!t.canRestoreReview&&<small>File checks passed. Approval starts work and uses Codex.</small>}
 </>
}

export function validateFields(plan:Plan|undefined,reviewers:string[],issue?:Recovery){
 const errors:Record<string,string>={}
 if(!plan)return errors
 if(!plan.body.trim())errors.body='Describe the proposed work.'
 if(!plan.agents.length)errors.agents='Choose a specialist.'
 else if(plan.kind!=='audio'&&!reviewers.length)errors.agents='Leave a specialist free for independent review.'
 if(plan.kind==='audio'){
   if(!Number.isInteger(plan.count)||plan.count!<1||plan.count!>12)errors.count='Choose 1 to 12 previews.'
   if(plan.body.length>1600)errors.body='Shorten the brief to 1,600 characters.'
 }
 if(plan.kind==='implementation'){
   const paths=plan.files.map(f=>f.trim().replaceAll('\\','/').toLowerCase()).filter(Boolean)
   if(!paths.length)errors.files='Enter the project files to change.'
   else if(new Set(paths).size!==paths.length)errors.files='List each file once.'
   else if(paths.some(f=>f.startsWith('/')||f.split('/').includes('..')||/[*?:]/.test(f)))errors.files='Use project-relative paths without wildcards.'
 }
 if(issue?.field)errors[issue.field]=issue.next
 return errors
}
