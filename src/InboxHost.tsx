import {useState,useMemo} from 'react'
import {planOf,type Snapshot,type Task} from './domain'
import {blocker,displayStatus,playtest} from './blockers'
import type {Filter,Item,Source} from './inboxTypes'
import {inbox} from './inbox'
import ActionInbox from './ActionInbox'
import './inboxHost.css'

export function InboxGlyph({size=21}:{size?:number}){
 return <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" fill="currentColor" shapeRendering="crispEdges">
  <path fillRule="evenodd" d="M4 2h12v2h1v3h1v3h1v8H1v-8h1V7h1V4h1Zm1 2v3H4v3h4v2h4v-2h4V7h-1V4Zm-2 8v4h14v-4h-3v2H6v-2Z"/>
  <path d="M7 6h6v2H7z"/>
 </svg>
}

export function taskSource(t:Task):Source{
 const plan=planOf(t),problem=blocker(t)
 const dependency=t.recovery?.code==='dependency'||(!t.art&&t.status==='draft'&&!!plan?.files.some(f=>/\.png$/i.test(f)))
 const needsPlaytest=!!playtest(t)||t.status==='implemented'
 const owner=plan?.agents[0]??'Rowan'
 const reason=t.recovery?.why??(dependency?'Complete the missing handoff before starting.':needsPlaytest?'Try the saved changes and share your decision.':problem?.why??displayStatus(t))
 const subject=t.audio&&plan?plan.body.replace(/^#*\s*(?:objective|goal)\s*[—:–-]?\s*/i,'').split('\n')[0].trim()||t.request:t.request
 return {id:t.id,project:t.project,status:t.status,trashed:t.trashed,dependency,needsPlaytest,updated:t.updated,owner,
   title:subject.length>105?subject.slice(0,102)+'…':subject,reason:reason.length>165?reason.slice(0,162)+'…':reason}
}

const key='office.action-inbox'
export function useInbox(state:Snapshot,onOpen:(item:Item)=>Promise<void>,show:()=>void,restore:(item:Item)=>Promise<void>){
 const [enabled,set]=useState(()=>localStorage.getItem(key)==='true')
 const [archived,setArchived]=useState(false)
 const [project,pick]=useState('')
 const [filter,choose]=useState<Filter>('all')
 const [busy,wait]=useState(false)
 const projectId=state.projects.some(p=>p.id===project)?project:''
 const projects=state.projects.map(({id,name})=>({id,name}))
 const queues=useMemo(()=>{
   const active:Source[]=[],saved:Source[]=[]
   const activeArt=[],savedArt=[]
   if(enabled){
     const linked=new Set<string>()
     for(const art of state.pendingArt??[]){
       const task=state.tasks.find(t=>t.project===art.project&&t.id===art.task)
       if(task?.trashed)continue
       if(task&&art.pending)linked.add(task.id)
       if(task?.archived)savedArt.push(art)
       else activeArt.push(art)
     }
     for(const task of state.tasks){
       if(task.status==='draft'&&linked.has(task.id))continue
       if(task.archived)saved.push(taskSource(task))
       else active.push(taskSource(task))
     }
     for(const c of state.chats??[])if(c.question&&!c.archived)active.push({
       project:c.project,id:c.id,title:c.title,status:'question',reason:c.question.questions[0].question,
       owner:c.question.by,updated:c.updated})
   }
   return {active,saved,activeArt,savedArt}
 },[state.tasks,state.pendingArt,state.chats,enabled])
 const audio=state.pendingAudio??[]
 const items=archived?inbox(queues.saved,state.archivedAudio??[],projectId,filter,queues.savedArt)
   :inbox(queues.active,audio,projectId,filter,queues.activeArt)
 const count=enabled?inbox(queues.active,audio,'','all',queues.activeArt).length:0
 function enable(value:boolean){localStorage.setItem(key,String(value));set(value)}
 async function follow(item:Item){
   if(busy||!enabled)return
   wait(true)
   try{await (archived?restore:onOpen)(item)}catch{/* The office notice explains a failed navigation. */}finally{wait(false)}
 }
 return {enabled,enable,count,
   shortcut:enabled&&<button className="inbox-jump" aria-label={'Action Inbox · '+count+' pending'} title="Action Inbox" onClick={()=>{setArchived(false);show()}}>
     <InboxGlyph size={24}/>{count>0&&<b>{count>99?'99+':count}</b>}
   </button>,
   controls:<label>Show Action Inbox<input type="checkbox" checked={enabled} onChange={e=>enable(e.target.checked)}/></label>,
   content:enabled&&<div className="inbox-host" aria-busy={busy}>
     <ActionInbox archived={archived} onArchiveView={setArchived} items={items} projects={projects} project={projectId} filter={filter} onProject={pick} onFilter={choose} onOpen={follow}/>
   </div>
 }
}
