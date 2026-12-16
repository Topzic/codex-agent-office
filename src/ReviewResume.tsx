import {useState,useEffect} from 'react'
import type {Task} from './domain'
import {request} from './client'

type Preview={reuse:string[];run:string[];reason:string}
export function ReviewResume({task,pending,needsEvidence,newInput,run}:{task:Task;pending:boolean;needsEvidence:boolean;newInput:boolean;run:(full:boolean,expectedChecks?:string[])=>void}){
 const [result,set]=useState<Preview>()
 const [error,fail]=useState('')
 const [attempt,recheck]=useState(0)
 useEffect(()=>{
   const c=new AbortController()
   request('reviewPreview',{id:task.id,revision:task.revision},c.signal)
    .then(data=>{if(!c.signal.aborted)set(data)})
    .catch(e=>{if(!c.signal.aborted)fail(e.message)})
   return ()=>c.abort()
 },[task.id,task.revision,attempt])
 const start=task.log.findLastIndex(e=>e.by==='Director'&&/^(Approved plan |Requested changes · )/.test(e.text))
 const reports=task.log.slice(start+1).filter(e=>!e.frame&&!['Director','System','Office','Rowan help','Earlier diff','Verification evidence'].includes(e.by))
 const reuse=result?.reuse?.length&&!newInput
 return <section className="column review-resume">
   <strong>Independent review</strong>
   {error?<div role="alert"><small>{error}</small> <button disabled={pending} onClick={()=>{fail('');recheck(n=>n+1)}}>Check again · no tokens</button></div>:!result?<small>Checking previous work…</small>:<>
     <small>{newInput?'New evidence requires fresh checks.':result.reason}</small>
     {!!reuse&&<small>Eligible to reuse · {result.reuse.join(', ')}<br/>Remaining · {result.run.join(', ')||'Final report'}</small>}
   </>}
   {reports.length>0&&<details><summary>View previous findings</summary>{reports.map((e,i)=><div key={i}><strong>{e.by}</strong><p>{e.text}</p></div>)}</details>}
   <div className="row">
     {!!reuse&&<button className="primary" disabled={pending||needsEvidence} onClick={()=>run(false,result?.run)}>Resume missing checks</button>}
     <button disabled={pending||needsEvidence||!result} onClick={()=>run(true)}>Run full review</button>
   </div>
   <small>{needsEvidence?'Add the missing test results before starting another review. ':''}Reviews use Codex. Pinewater checks the files and evidence again before starting.</small>
 </section>
}
