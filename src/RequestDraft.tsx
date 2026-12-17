import {useRef,useState} from 'react'
import type {Action} from './client'
import type {Task} from './domain'

// Keep only a digest and random id in the tab while a submission is unacknowledged.
// Non-secure HTTP and browsers without session storage still deduplicate across remounts.
const pendingTickets=new Map<string,string>()
export async function submission(key:string){
 let slot=''
 try{
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
   slot='office.pending.'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
 }catch{/* HTTP outside localhost */}
 let id=pendingTickets.get(key)
 try{if(slot&&!id)id=sessionStorage.getItem(slot)??undefined}catch{/* storage unavailable */}
 if(!id||!/^\w{32}$/.test(id))id=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
 pendingTickets.set(key,id)
 if(pendingTickets.size>24)pendingTickets.delete(pendingTickets.keys().next().value!)
 try{if(slot)sessionStorage.setItem(slot,id)}catch{/* use memory */}
 return {id,acknowledge(){
   pendingTickets.delete(key)
   try{if(slot&&sessionStorage.getItem(slot)===id)sessionStorage.removeItem(slot)}catch{/* unavailable */}
 }}
}

export function useSubmit(action:Action,inspect:(task:Task)=>Promise<void>){
 const busy=useRef(false)
 const [sending,send]=useState(false)
 async function submit(project:string,request:string,previewCount?:number){
   if(busy.current||!request.trim())return false
   busy.current=true;send(true)
   try{
     const ticket=await submission(JSON.stringify([project,request,previewCount]))
     await inspect(await action('request',{project,request,previewCount,submissionId:ticket.id}))
     ticket.acknowledge()
     return true
   }catch{return false}finally{busy.current=false;send(false)}
 }
 return {sending,submit}
}

const drafts=new Map<string,{brief:string;count:number}>()
export function PreviewDraft({project,action,inspect,artist}:{project:string;action:Action;inspect:(task:Task)=>Promise<void>;artist:string}){
 const [state,update]=useState(()=>drafts.get(project)??{brief:'',count:3})
 const {sending,submit}=useSubmit(action,inspect)
 function change(next:typeof state){drafts.set(project,next);update(next)}
 return <details className="review-resume">
   <summary>Quick audio plan · no planning tokens</summary>
   <div className="column">
     <small>For a known set of private previews. Use Rowan for research or game integration.</small>
     <label>Previews<select value={state.count} onChange={e=>change({...state,count:Number(e.target.value)})}>
       {Array.from({length:12},(_,i)=><option key={i}>{i+1}</option>)}
     </select></label>
     <label className="column">Production brief<textarea rows={3} maxLength={1600} value={state.brief} onChange={e=>change({...state,brief:e.target.value})} placeholder="List the cues, variations, timing and style…"/></label>
     <button disabled={sending||!state.brief.trim()} onClick={async()=>{
       if(await submit(project,state.brief.trim(),state.count))drafts.delete(project)
     }}>Draft locally for {artist}</button>
     <small>Review and edit before approval. Rendering with {artist} uses Codex.</small>
   </div>
 </details>
}
