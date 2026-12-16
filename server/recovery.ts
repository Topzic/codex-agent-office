import {describeError,type Recovery} from '../src/recovery.ts'
import {running,planOf,validatePlan,reviewersFor,type Project,type Plan} from '../src/domain.ts'
import {teamFor} from '../src/roles.ts'
import type {Store,RecordTask} from './store.ts'
import {captureContinuation,captureRevision,checkPendingAssets,cleanAudio,matchingPendingPaths} from './changes.ts'
import {prepare} from './audioTransfer.ts'

export class Stop extends Error{
 issue:Recovery
 constructor(issue:Recovery){super(issue.detail);this.issue=issue}
}
export const why=(e:unknown)=>e instanceof Stop?e.issue:describeError(e instanceof Error?e.message:'Invalid request')
export function checkAudio(db:Store,p:Project,t:RecordTask,plan:Plan){
 if(!t.audio)return
 if(plan.kind!=='implementation')throw Error('Use an implementation plan for approved sounds.')
 if(!t.previous){
   const files=prepare(db,p,t.audio)
   cleanAudio(p.root,files.map(f=>f.path))
   if(plan.files.some(path=>files.some(f=>f.path.toLowerCase()===path.toLowerCase())))throw Error('Keep attached sounds separate from code edits.')
 }
}
type Office={db:Store;jobs:Map<string,{project:string}>}
export function inspectImplementation(work:Office,t:RecordTask,p:Project,plan:Plan){
 const marker=' stopped before applying edits. Scope review needed for '
 const stop=t.log.findLast(e=>e.by==='Office'&&e.text.includes(marker))
 const requested=t.scopeStop?.missing??stop?.text.split(marker)[1]?.split(', ')??[]
 const filesNeeded=requested.filter(f=>!plan.files.includes(f))
 if(filesNeeded.length){
   throw new Stop({code:'writer-scope',title:'The writer needs a revised plan',why:'The writer reported missing edit permissions for '+filesNeeded.join(', ')+'. No edits were applied.',next:'Review these files and add the required paths to the plan, or ask Rowan to revise it before starting again.',detail:'Scope review needed for '+filesNeeded.join(', ')+'. '+(t.scopeStop?.report||stop?.text||''),files:filesNeeded,related:[],actions:['help']})
 }
 const all=work.db.tasks()
 const peers=all.filter(x=>x.project===p.id&&x.id!==t.id)
 const active=peers.filter(x=>work.jobs.has(x.id)||running(x.status))
 if(active.length||[...work.jobs.values()].some(j=>j.project===p.id)||all.some(x=>x.id!==t.id&&running(x.status)&&planOf(x)?.kind==='implementation')){
   const issue=describeError('Wait for other project work to finish.')
   issue.related=active.map(x=>x.id)
   if(issue.related.length)issue.actions.unshift('task')
   throw new Stop(issue)
 }
 if(t.previous){
   checkPendingAssets(p.root,t.previous)
   return {baseline:captureRevision(p.root,t.previous,plan.files),base:undefined,writers:[]}
 }
 const accepted=peers.filter(x=>x.status==='completed'&&x.directorApproved&&!x.commit&&x.receipt&&x.patch)
   .sort((a,b)=>(b.finished??b.updated)-(a.finished??a.updated))
 const unfinished=peers.filter(x=>!x.commit&&!x.directorApproved&&(x.receipt||x.previous))
 const related:string[]=[],files=new Set<string>()
 for(const task of unfinished){
   const matches=matchingPendingPaths(p.root,plan.files,(task.receipt??task.previous)!)
   if(matches.length){related.push(task.id);matches.forEach(f=>files.add(f))}
 }
 if(related.length){
   const review=unfinished.filter(x=>related.includes(x.id)).every(x=>['decision','implemented'].includes(x.status)||x.status==='blocked'&&x.patch&&x.summary)
   const count=files.size
   throw new Stop({code:'dependency',title:review?'Waiting for your approval on earlier work':'Waiting for another assignment',
     why:(count===1?'One file has':count+' files have')+' saved edits from unfinished work. Starting now could overwrite those changes.',
     next:review?'Open the earlier work and review it. Approve only if satisfied, or request changes. Return here to check again.':'Open the related task and resolve its next step. Return here to check again. No replanning needed.',
     detail:'Protected pending changes. No edits applied. Other file checks run again after the dependencies clear.',files:[...files],related,actions:['task','check','help']})
 }
 const result=captureContinuation(p.root,plan.files,accepted.map(x=>x.receipt!))
 return {baseline:result.baseline,base:result.base,writers:accepted.filter(x=>result.sources.includes(x.receipt!)).flatMap(x=>x.writers??[])}
}

export function readiness(work:Office,t:RecordTask,revision:number):{issue?:Recovery}{
 try{
   if(t.revision!==revision||t.trashed||t.receipt||!['draft','blocked','paused','deferred'].includes(t.status))throw Error('Reload the current task before checking approval.')
   const plan=planOf(t),p=work.db.project(t.project)
   if(!plan||plan.kind!=='implementation')throw Error('Choose an implementation plan.')
   validatePlan(plan,teamFor(p).slice(1).map(a=>a.name))
   if(!reviewersFor(plan,teamFor(p)).length)throw Error('Leave a specialist available for review.')
   checkAudio(work.db,p,t,plan)
   inspectImplementation(work,t,p,plan)
   return {}
 }catch(e){return {issue:why(e)}}
}

type Event={id:string;at:number;code:string;resolved?:string}
export function incidents(db:Store,project:string){return db.get<Event[]>('recovery:'+project,[])}
export function remember(db:Store,t:RecordTask,issue?:Recovery,resolution?:string){
 const entries=incidents(db,t.project)
 const last=entries.findLast(x=>x.id===t.id&&!x.resolved)
 if(issue){
   if(last?.code===issue.code)return
   entries.push({id:t.id,at:Date.now(),code:issue.code})
 }else if(last&&resolution){
   for(const entry of entries)if(entry.id===t.id&&!entry.resolved)entry.resolved=resolution
 }else return
 db.put('recovery:'+t.project,entries.slice(-100))
}
