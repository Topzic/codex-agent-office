import {useEffect,useRef,useState} from 'react'
import {planOf,running,type Task,type Plan} from './domain'
import {artImportReview,failureReason} from './blockers'
import {request} from './client'
import {describeError,type Recovery} from './recovery'
import './managerRecovery.css'

export type Recover=(task:Task,action:string,target?:string)=>void

// Retain unsent text across in-app navigation only. Never put project text in browser storage.
const drafts=new Map<string,{comment:string;evidence:string;edited?:Plan}>()
const draftKey=(t:Task)=>JSON.stringify([t.project,t.id,t.plans.length,planOf(t),t.status])
const editableStatuses:Task['status'][]=['draft','paused','blocked','deferred']
export const canEditPlan=(t:Task)=>!t.trashed&&!t.patch&&editableStatuses.includes(t.status)
const docsRevised=(t:Task)=>t.log.findLast(e=>e.by==='Office')?.text.startsWith('Kept documentation read-only for plan '+t.plans.length+'.')
export function hasPlanEdits(t:Task){
 const edited=drafts.get(draftKey(t))?.edited
 return !!edited&&JSON.stringify(edited)!==JSON.stringify(planOf(t))
}
export function useReviewDraft(t:Task){
 const plan=planOf(t)
 const key=draftKey(t)
 const cached=drafts.get(key)
 // Carry only the unsent comment across a docs-only revision. The new plan comes from Office.
 const [prior]=useState(()=>!cached&&docsRevised(t)?editableStatuses
   .map(status=>draftKey({...t,status,plans:t.plans.slice(0,-1)})).find(k=>drafts.has(k)):undefined)
 const [edited,edit]=useState(cached?.edited??plan)
 const [comment,write]=useState(cached?.comment??(prior&&drafts.get(prior)?.comment)??'')
 const [evidence,setEvidence]=useState(cached?.evidence??'')
 useEffect(()=>{
   if(prior)drafts.delete(prior)
   drafts.delete(key)
   if(!running(t.status)&&(comment||evidence||JSON.stringify(edited)!==JSON.stringify(plan))){
     drafts.set(key,{comment,evidence,edited})
     if(drafts.size>50)drafts.delete(drafts.keys().next().value!)
   }
 },[key,edited,comment,evidence])
 return {edited,edit,comment,write,evidence,setEvidence}
}

export function useReadiness(t?:Task,saved=true,recover?:Recover){
 const enabled=!!t&&saved&&canEditPlan(t)&&planOf(t)?.kind==='implementation'
 const [attempt,recheck]=useState(0)
 const [result,set]=useState<{key:string;issue?:Recovery}>()
 const key=enabled?JSON.stringify([t.project,t.id,t.revision,attempt]):''
 const callback=useRef(recover)
 useEffect(()=>{callback.current=recover})
 useEffect(()=>{
   if(!key||!t){set(undefined);return}
   const controller=new AbortController()
   const done=(issue?:Recovery)=>{
     if(controller.signal.aborted)return
     set({key,issue})
     callback.current?.(t,'readiness',JSON.stringify(issue??null))
   }
   request('readiness',{id:t.id,revision:t.revision},controller.signal)
     .then(data=>done(data.issue)).catch(err=>done(err.issue??describeError(err.message)))
   return ()=>controller.abort()
 },[key])
 const checking=enabled&&result?.key!==key
 const issue=enabled&&result?.key===key?result.issue:undefined
 const docs=issue?.actions.includes('deferDocs')&&issue.files.length?issue.files:undefined
 return {enabled,issue,docs,checking,locked:checking||!!issue,recheck:()=>recheck(n=>n+1)}
}

type Guidance={t:Task;check:ReturnType<typeof useReadiness>;pending:boolean;deferDocs:()=>Promise<void>}
function DocPaths({files}:{files:string[]}){
 return <ul className="readonly-paths">{files.map(file=><li key={file}><code>{file}</code></li>)}</ul>
}

export function DocGuidance({t,check,pending,deferDocs,help}:{help?:()=>void}&Guidance){
 const [saving,setSaving]=useState(false)
 const {issue,docs,recheck}=check
 if(!issue||!docs)return null
 const dirty=hasPlanEdits(t)
 async function save(){
   if(saving||pending||dirty)return
   setSaving(true)
   try{await deferDocs()}finally{setSaving(false)}
 }
 return <section className="blocker task-guidance" aria-label="Approval requirements">
   <strong>{issue.title}</strong>
   <div>Pinewater couldn’t match the local edits in these documents to an approved task.</div>
   <DocPaths files={docs}/>
   <div>{issue.next}</div>
   <small>Save a draft that excludes these files from edits. {t.audio&&'Approved sounds stay attached. '}No AI tokens or project edits. Work starts only after you approve the revised plan.</small>
   {dirty&&<small className="field-error">Save your plan edits in Manager first.</small>}
   <button className="primary" disabled={pending||dirty||saving} onClick={save}>{saving?'Checking files…':'Keep docs read-only'}</button>
   <div className="row">
     <button disabled={pending} onClick={recheck}>Check again</button>
     {help&&<button disabled={pending} onClick={help}>Ask Rowan for help</button>}
   </div>
   <details><summary>Technical details</summary><small>{issue.detail}</small></details>
 </section>
}

function DocNotice({t}:{t:Task}){
 const plan=planOf(t),number=t.plans.length
 if(!plan||!docsRevised(t))return null
 const files=t.plans.at(-2)?.files.filter(file=>!plan.files.includes(file))
 if(!files?.length)return null
 return <section className="playtest" role="status">
   <strong>Plan {number} keeps these docs read-only</strong>
   <DocPaths files={files}/>
   <div>Review the revised plan before approving. No project files changed and work has not started.</div>
 </section>
}

type Resolve=(op:'declineScope'|'resolveScope',fields:Record<string,unknown>)=>Promise<void>
export function ScopePrompt({issue,t,pending,resolve}:{issue:Recovery;t:Task;pending:boolean;resolve:Resolve}){
 const [note,write]=useState('')
 const [show,open]=useState(!issue.declined)
 const [runCheck,allow]=useState(!!issue.check)
 const files=issue.files,extra=!!files.length,dirty=hasPlanEdits(t)
 if(!show)return <div className="column"><small>Declined · No new work started. You can edit the saved plan or reconsider this request.</small><button disabled={pending} onClick={()=>open(true)}>Review request</button></div>
 return <div className="scope-request" aria-label="Permission request">
   {extra&&<DocPaths files={files}/>}
   {issue.report&&<div><b>Employee report</b><p>{issue.report}</p></div>}
   {issue.check&&<>
     <DocPaths files={issue.check.paths}/>
     <details open><summary>Proposed local JavaScript</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{issue.check.script}</pre></details>
     <small>One isolated calculation. No disk changes, shell or network access. Its result goes to the writer on resume.</small>
     <label><input type="checkbox" checked={runCheck} onChange={e=>allow(e.target.checked)}/> Include this check</label>
   </>}
   {!extra&&!runCheck&&<label>What changed or what should the team try?
     <textarea maxLength={1600} disabled={pending} value={note} onChange={e=>write(e.target.value)} placeholder="Add new information for the same assignment…"/>
   </label>}
   <details><summary>Current approved scope</summary><DocPaths files={planOf(t)?.files??[]}/></details>
   <small>Approval uses Codex and lets the writer apply changes to the listed files in your project. Independent checks follow. Declining keeps the assignment and earlier work without starting a new plan.</small>
   {dirty&&<small className="field-error">Save your plan edits in Manager first.</small>}
   <div className="row">
     <button className="primary" disabled={pending||dirty||!extra&&!runCheck&&!note.trim()} onClick={()=>resolve('resolveScope',{requestKey:issue.requestKey,confirm:true,files,...(runCheck?{runCheck}:{}),note:note.trim()})}>Approve and proceed</button>
     <button disabled={pending||dirty} onClick={()=>issue.declined?open(false):resolve('declineScope',{requestKey:issue.requestKey})}>Decline</button>
   </div>
 </div>
}

export function PlanProgress({t,check,tasks,recover,pending,deferDocs,resolve}:Guidance&{resolve:Resolve;tasks:Task[];recover:Recover}){
 const plan=planOf(t)
 const {enabled,issue,checking,recheck}=check
 const complete=t.status==='completed'
 const reviewing=t.status==='reviewing'||t.status==='blocked'&&!!t.patch
 const test=['implemented','decision'].includes(t.status)
 const stages=plan?.kind==='audio'?['Planning','Approval','Production','Complete']:plan?.kind==='research'?['Planning','Approval','Research','Review','Complete']:['Planning','Approval','Implementation','Review','Playtest','Complete']
 const index=complete?stages.length-1:test?4:reviewing?3:t.status==='working'?2:plan&&t.status!=='planning'?1:0
 const owner=t.active.join(', ')||(complete?plan?.agents[0]??'Team':'You')
 const tip=complete?t.productionBatch?'Audition the batch at the sound desk.':'Work complete.':test?'Try the result and approve or request changes.':running(t.status)?'Follow progress in the run log.':reviewing&&artImportReview(t)?'Check the import, then continue review.':reviewing?'Review outstanding checks before deciding.':t.canRestoreReview?'Return to your saved changes.':plan?'Review the plan and its scope.':'Review the planning feedback.'
 const help=()=>recover(t,'help')
 const advice=t.status==='blocked'&&!issue?describeError(failureReason(t)):undefined
 if(['cancelled','rejected'].includes(t.status))return null
 return <>
  <section className="task-steps" aria-label="Assignment progress">
   <ol>{stages.map((label,i)=><li key={label} aria-current={i===index?'step':undefined} className={i<index?'passed':''}>{label}</li>)}</ol>
   <small aria-live="polite">{checking?'Checking approved files…':issue?'You · '+issue.title:owner+' · '+tip}</small>
  </section>
  {enabled&&<DocNotice t={t}/>}
  {check.docs?<DocGuidance t={t} check={check} pending={pending} deferDocs={deferDocs} help={help}/>:issue&&<section className="blocker task-guidance" aria-label="Approval requirements">
   <strong>{issue.title}</strong>
   <div>{issue.why}</div>
   <small>{t.canRestoreReview?'Earlier edits retained · New attempt paused':'Plan saved · No new work started'}</small>
   <div><b>Next step</b><br/>{issue.next}</div>
   {issue.actions.includes('art')&&<button className="primary" disabled={pending} onClick={()=>recover(t,'art')}>Open Artwork</button>}
   {issue.actions.includes('resolveScope')&&<ScopePrompt key={issue.requestKey} issue={issue} t={t} pending={pending} resolve={resolve}/>}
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
   <details><summary>{issue.files.length&&!issue.actions.includes('resolveScope')&&!issue.actions.includes('art')?'View '+issue.files.length+' protected file'+(issue.files.length===1?'':'s'):'Technical details'}</summary>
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
