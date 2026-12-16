import {useEffect,useRef} from 'react'
import type {Task} from './domain'
import {describeError,type Recovery} from './recovery'
import './notice.css'

export function Notice({message,issue,task,tasks,dismiss,go}:{message:string;issue?:Recovery;task?:Task;tasks:Task[];dismiss:()=>void;go:(action:string,id?:string)=>void}){
 const info=issue??describeError(message)
 const box=useRef<HTMLElement>(null)
 useEffect(()=>{box.current?.scrollIntoView({block:'nearest'})},[message])
 const actions=info.actions
 return <section className="alert recovery-notice" role="alert" ref={box}>
   <div className="notice-title"><strong>{info.title}</strong><button aria-label="Dismiss message" onClick={dismiss}>×</button></div>
   <span>{info.why}</span>
   {task&&<small>{task.patch?'Saved changes remain available for review.':task.plans.length?'Your saved plan is still available.':'Open the task log to check the last saved step.'}</small>}
   <span>{info.next}</span>
   {actions.includes('task')&&info.related.map(id=>{
     const t=tasks.find(x=>x.id===id)
     return t&&<button key={id} onClick={()=>go('task',id)}>Open {t.request.slice(0,76)}</button>
   })}
   {actions.includes('connection')&&<button onClick={()=>go('connection')}>Check Codex sign-in</button>}
   {actions.includes('team')&&<button onClick={()=>go('team')}>Open Team</button>}
   {actions.includes('plugins')&&<button onClick={()=>go('plugins')}>Open Plugins</button>}
   {actions.includes('check')&&task&&!task.patch&&task.plans.at(-1)?.kind==='implementation'&&<button onClick={()=>go('check')}>Check again · No AI tokens</button>}
   {actions.includes('refresh')&&<button onClick={()=>go('refresh')}>Refresh status</button>}
   {actions.includes('help')&&tasks.length>0&&<button onClick={()=>go('help')}>Ask Rowan for help</button>}
   <details><summary>Technical details</summary><small>{info.detail}</small></details>
 </section>
}