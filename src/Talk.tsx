import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {displayStatus} from './blockers'
import {ScopePrompt,DocGuidance,hasPlanEdits,useReadiness} from './ManagerRecovery'
import type {Task} from './domain'
import type {Action} from './client'
import {request} from './client'
import Dictation from './Dictation'
import type {useVoices} from './VoicePlayer'
import './talk.css'

type Message={speaker:'Director'|'Rowan';message:string}
export default function Talk({mic,project,player,plugins,back,startListening,help,openArt}:{openArt?:(task:string)=>void;help?:{initial?:string;tasks:Task[];action:Action;inspect:(task:Task)=>void};mic:boolean;startListening:boolean;project:string;player:ReturnType<typeof useVoices>;plugins:()=>void;back:()=>void}){
 const [proposal,preview]=useState<{id:string;patch:string;report:string;task:string;revision:number}>()
 const [saved,setSaved]=useState(false)
 async function fix(apply=false){
   if(!help||!task||pending||!canRepair||apply&&!currentProposal)return
   if(apply&&!confirm('Apply this exact patch to Pinewater source on the office PC? Review every change first. A rebuild and restart are separate.'))return
   wait(true);fail('')
   try{
     const result=await help.action(apply?'applyOfficeFix':'previewOfficeFix',{project,id:task.id,revision:task.revision,proposal:proposal?.id,patch:proposal?.patch,confirm:apply})
     preview(apply?undefined:{...result,task:task.id,revision:task.revision});setSaved(apply)
   }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 const [chosen,pick]=useState(()=>help?.initial??help?.tasks.find(t=>t.status==='blocked')?.id??help?.tasks[0]?.id)
 const task=help?.tasks.find(t=>t.id===chosen)
 const check=useReadiness(task)
 const earlier=task?.log.findLast(e=>e.by==='Rowan help')
 const canRepair=!!earlier&&task?.log.at(-1)===earlier&&!saved&&!check.checking&&!check.docs
 const currentProposal=task&&proposal?.task===task.id&&proposal.revision===task.revision?proposal:undefined
 const latest=useRef(task)
 useLayoutEffect(()=>{latest.current=task;return ()=>{latest.current=undefined}},[task])
 const [history,update]=useState<Message[]>([])
 const [draft,write]=useState('')
 const [pending,wait]=useState(false)
 const [error,fail]=useState('')
 const [direct,enable]=useState(false)
 const active=useRef<AbortController|null>(null)
 const end=useRef<HTMLDivElement>(null)
 useEffect(()=>()=>{active.current?.abort();player.stop()},[])
 useEffect(()=>{if(history.length||active.current)end.current?.scrollIntoView({block:'nearest'})},[history,pending])
 async function deferDocs(){
   if(!help||!task||pending||!check.docs||hasPlanEdits(task))return
   wait(true);fail('');player.stop();preview(undefined)
   try{
     const next:Task=await help.action('deferDocs',{id:task.id,revision:task.revision,files:check.docs})
     // The state refresh can deliver the new revision before this call returns.
     const current=latest.current
     if(current?.id===next.id&&current.project===next.project&&current.revision<=next.revision)help.inspect(next)
   }catch(e){
     if(latest.current?.id===task.id){fail((e as Error).message);check.recheck()}
   }finally{wait(false)}
 }
 async function ask(question=draft){
   if(pending||check.checking||(help&&!task)||!question.trim()||active.current)return
   if(question.length>2400){write(question);fail('Keep each question under 2,400 characters.');return}
   preview(undefined);setSaved(false);player.stop()
   const controller=new AbortController()
   active.current=controller
   wait(true);fail('');write('')
   try{
     const message=await request('talk',{project,question,taskId:task?.id,history:history.slice(-6)},controller.signal)
     if(controller.signal.aborted)return
     update(old=>[...old,{speaker:'Director',message:question},{speaker:'Rowan',message}])
     player.say({name:'Rowan',text:message})
   }catch(e){
     write(question)
     if(!controller.signal.aborted)fail((e as Error).message)
   }finally{active.current=null;wait(false)}
 }
 return <section className="talk">
   <button onClick={back}>← Manager</button>
   {help?<><small>Rowan reads the selected plan and recent log. Questions use Codex. Diagnoses are saved on idle tasks. You choose what runs.</small>
    <select aria-label="Task to diagnose" value={chosen??''} disabled={pending} onChange={e=>{preview(undefined);setSaved(false);pick(e.target.value);update([]);write('');fail('');player.stop()}}>
     {help.tasks.map(t=><option key={t.id} value={t.id}>{displayStatus(t)} · {t.request.slice(0,95)}</option>)}
    </select>
    {task?<><div className="bubble">{task.request.slice(0,450)}</div>
      {check.checking?<small role="status">Checking the saved plan · No AI tokens</small>:
       check.docs?<DocGuidance t={task} check={check} pending={pending} deferDocs={deferDocs}/>:
       check.issue?<section className="blocker task-guidance" aria-label="Approval requirements">
         <strong>{check.issue.title}</strong>
         <div>{check.issue.why}</div>
         <div>{check.issue.next}</div>
         {check.issue.actions.includes('art')&&openArt&&<button className="primary" disabled={pending} onClick={()=>openArt(task.id)}>Open Artwork</button>}
         {check.issue.actions.includes('resolveScope')&&<ScopePrompt key={check.issue.requestKey} t={task} issue={check.issue} pending={pending} resolve={async(op,fields)=>{
           if(pending||hasPlanEdits(task))return
           wait(true);fail('');preview(undefined)
           try{
             const next:Task=await help.action(op,{id:task.id,revision:task.revision,...fields})
             if(op==='resolveScope'&&latest.current?.id===next.id)help.inspect(next)
           }catch(e){fail((e as Error).message);check.recheck()}finally{wait(false)}
         }}/>}
         <button disabled={pending} onClick={check.recheck}>Check again · No AI tokens</button>
       </section>:check.enabled&&<small>File checks passed for the saved plan. Open it in Manager to review it.</small>}
      <button disabled={pending||check.checking} onClick={()=>void ask('What happened, what should I do next, and how can we prevent this next time?')}>Diagnose this task</button>
      {task.canRestoreReview&&<button disabled={pending} onClick={async()=>{wait(true);try{help.inspect(await help.action('restoreReview',{id:task.id,revision:task.revision}))}catch(e){fail((e as Error).message)}finally{wait(false)}}}>Restore saved review</button>}
      <button disabled={pending} onClick={()=>help.inspect(task)}>Open task in Manager</button>
      {!history.length&&earlier&&<details><summary>Earlier advice from Rowan</summary><div className="bubble">{earlier.text}</div></details>}
      {canRepair&&<><button disabled={pending} onClick={()=>void fix()}>Preview app fix · uses Codex</button>
       <small>Rowan inspects a copy of Pinewater source. Review the exact patch before applying. No project edits.</small></>}
      {canRepair&&currentProposal&&<><p>{currentProposal.report}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'40vh',overflow:'auto'}}>{currentProposal.patch}</pre><button disabled={pending} onClick={()=>void fix(true)}>Apply reviewed app fix</button></>}
      {saved&&<strong>Source updated. Test, rebuild and restart Pinewater to activate.</strong>}
    </>:<small>No tasks available in this project.</small>}</>:<small>Only Rowan replies. Each question uses Codex and a short project status summary. No assignments or changes. Closing clears the conversation.</small>}
   {(!player.config.enabled||player.config.muted)&&<button onClick={plugins}>Enable spoken replies in Plugins</button>}
   <div className="talk-log" aria-live="polite">
     {history.map((m,i)=><div className="bubble" key={i}><strong>{m.speaker==='Rowan'?'Rowan':'You'}</strong><p>{m.message}</p></div>)}
     {pending&&active.current&&<button onClick={()=>active.current?.abort()}>Rowan is thinking · Cancel</button>}
     <div ref={end}/>
   </div>
   {error&&<small role="alert">{error}</small>}
   <Dictation mic={mic} startListening={startListening} current sending={pending||check.checking} draft={draft} write={write} submit={()=>void ask()} chat
     recording={player.record} direct={direct&&!draft.trim()?q=>void ask(q):undefined}/>
   {mic&&document.querySelector('meta[name=local-speech]')&&<label>Send speech when I stop recording
     <input type="checkbox" checked={direct} disabled={pending||player.quiet} onChange={e=>enable(e.target.checked)}/>
   </label>}
   {mic&&<small>Tap the mic to interrupt a spoken reply. {direct?'Start with an empty box to send on stop.':'Review the text and tap the arrow to ask.'}</small>}
 </section>
}
