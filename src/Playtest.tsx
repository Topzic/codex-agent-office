import {useState} from 'react'
import type {Task} from './domain'
import {outstanding,savedQA,needsResults} from './blockers'

export function Playtest({task,busy,send,later}:{task:Task;busy:boolean;send:(notes:string)=>void;later:()=>void}){
 const qa=savedQA(task)!
 const key='playtest:'+task.id+':'+qa.at
 const [notes,set]=useState(()=>{try{return localStorage.getItem(key)||''}catch{return ''}})
 const [saved,mark]=useState(false)
 const [open,start]=useState(!!notes)
 const remaining=outstanding(task.summary).filter(item=>!/(compilation|edit mode)/i.test(item)||/play mode/i.test(item))
 return <section className="playtest">
   <strong>✓ Automated checks passed</strong>
   <div>Project checks passed. Your changes are saved and uncommitted.</div>
   {!open?<><div>Check the change in your project.</div>
     <button className="primary" onClick={()=>start(true)}>Show playtest steps</button>
     <button onClick={later}>Come back later</button></>:<>
     <b>In Unity Play Mode</b>
     <ol>{remaining.map(item=><li key={item}>{item}</li>)}</ol>
     <label className="column">What happened?
       <textarea rows={4} maxLength={12000} value={notes} placeholder="Describe what you tried, results, measurements and anything still untested." onChange={e=>{
         const value=e.target.value;set(value)
         try{localStorage.setItem(key,value);mark(true)}catch{mark(false)}
       }}/>
     </label>
     <small>{saved?'Draft saved on this device. ':''}The automated results are attached. Send when the checks are complete. Review uses tokens and leaves the code untouched.</small>
     <button className="primary" disabled={busy||needsResults(task,notes)} onClick={()=>send(notes.trim())}>Send results for review</button>
     <button onClick={()=>start(false)}>Back</button>
   </>}
   <details><summary>Automated test details</summary><div style={{whiteSpace:'pre-wrap'}}>{qa.text}</div></details>
 </section>
}
