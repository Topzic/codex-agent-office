import type {Project} from '../src/domain.ts'
import type {ArtBatch,ArtStudioState} from '../src/artTypes.ts'
import type {Batch} from '../src/soundTypes.ts'
import {art} from './art.ts'
import {pixelSize} from './pixels.ts'
import {digest} from './artFiles.ts'
import {attachment as illustrations,applyArt} from './artTransfer.ts'
import type {Generate} from './artCodex.ts'
import {attachment as takes,checkAssets,prepare,transfer,type Asset} from './audioTransfer.ts'
import {sounds} from './sounds.ts'
import type {RecordTask} from './store.ts'
import {text,type Work} from './work.ts'

type Media='art'|'audio'
type Request={type:Media;brief:string;names:string[]}
type Delivery={assets:Asset[];summary:string}

// Each desk saves its collection as one record. Serialize production on the
// same project without holding the writer or blocking conversations elsewhere.
const queues=new WeakMap<Work,Map<string,Promise<void>>>()
function validate(work:Work,p:Project,task:RecordTask){
  const saved=work.db.task(task.id)
  if(!task.chatId||saved.chatId!==task.chatId||task.project!==p.id||saved.project!==p.id||
    work.db.project(p.id).root!==p.root||saved.trashed||['cancelled','rejected'].includes(saved.status))
    throw Error('Reopen the original conversation for this project.')
}
const key=(p:Project,task:RecordTask,type:Media)=>'chat-media:'+p.id+':'+task.id+':'+type

export async function produce(work:Work,p:Project,task:RecordTask,controller:AbortController,input:Request,render?:Generate):Promise<{batch:string;summary:string}>{
  const {type}=input
  if(!['art','audio'].includes(type)||!Array.isArray(input.names)||!input.names.length||input.names.length>12)
    throw Error('Name 1–12 previews for the art or audio desk.')
  const names=input.names.map(name=>text(name,type==='art'?100:64))
  if(new Set(names).size!==names.length)throw Error('Use a different name for each preview.')
  const brief=text(input.brief,type==='art'?4000:1600)
  const requests=queues.get(work)??new Map<string,Promise<void>>()
  queues.set(work,requests)
  const previous=requests.get(p.id)
  let done!:()=>void
  const lock=new Promise<void>(resolve=>{done=resolve})
  requests.set(p.id,lock)
  try{
    await previous
    controller.signal.throwIfAborted()
    validate(work,p,task)
    const project=p.id,db=work.db
    const request=key(p,task,type)
    const prior=db.get(request,'')
    if(prior)return {batch:prior,summary:'These previews already have a review batch. Open the '+(type==='art'?'gallery':'audio desk')+' to review or revise.'}
    if(type==='art'){
      const context={task:task.id,stop:controller}
      const studio=await art(work,{mode:'status',project}) as ArtStudioState
      if(!studio.enabled||!studio.artist||!studio.ready)throw Error('Enable Artwork production, assign an artist and check Codex.')
      controller.signal.throwIfAborted()
      const pixel=pixelSize(brief)??pixelSize(task.request)
      const created=await art(work,{mode:'create',project,brief,names,pixel},render,context) as ArtStudioState
      const group=created.batches[0],batch=group.id
      // An interrupted paid run must return to this collection, never repeat.
      db.put(request,batch)
      controller.signal.throwIfAborted()
      const generated=await art(work,{mode:'generate',project,batch,revision:group.revision,
        items:(group.pixel?group.items.slice(0,1):group.items).map(i=>({item:i.id})),confirm:true},render,context) as ArtStudioState
      const items=generated.batches.find(b=>b.id===batch)!.items
      const count=items.filter(i=>i.versions.length).length
      return {batch,summary:count+' of '+items.length+' art previews ready. '+(items.find(i=>i.error)?.error??'')+(group.pixel?' Review the sample in Pixel Art Studio before generating the rest.':' Review the versions in Artwork production.')}
    }
    const studio=await sounds(work,{mode:'render',project,brief,designer:true},controller,{id:task.id,count:names.length,names})
    if(typeof studio==='string')throw Error('No audio previews returned.')
    const batch=studio.batches[0].id
    db.put(request,batch)
    return {batch,summary:names.length+' audio previews ready. Listen and export your approved takes in Audio production.'}
  }finally{
    done()
    if(requests.get(p.id)===lock)requests.delete(p.id)
  }
}

function choices(work:Work,p:Project,task:RecordTask,type:Media,batch:string){
  validate(work,p,task)
  const db=work.db
  if(p.preset!=='game')throw Error('Automatic asset installation requires a Unity game project.')
  if(!batch||db.get(key(p,task,type),'')!==batch)throw Error('Open the review batch from this assignment.')
  if(type==='art'){
    const collections=db.get<ArtBatch[]>('art:'+p.id,[])
    const group=collections.find(b=>b.id===batch)
    if(!group||group.task!==task.id||group.integration||work.jobs.has('art:'+p.id))
      throw Error('Open this conversation’s artwork collection.')
    return {type,collections,group,art:illustrations(group)} as const
  }
  const batches=db.get<Batch[]>('sounds:'+p.id,[])
  let current=batches.find(b=>b.id===batch)
  if(!current||current.chatTask!==task.id||work.jobs.has('audio:'+p.id))
    throw Error('Open this conversation’s audio batch.')
  // A revision can replace the whole preview or just the remaining takes
  // after a partial export. Only follow explicit parent links, never forks.
  const exports:Batch[]=[]
  const seen=new Set<string>()
  while(current){
    if(current.chatTask!==task.id||seen.has(current.id))throw Error('Invalid audio revision history.')
    seen.add(current.id)
    if(current.folder)exports.push(current)
    const id:string=current.id
    const child=batches.find(b=>b.parent===id)
    if(!child&&!current.dismissed&&(!current.folder||current.clips.some(c=>c.decision==='revise')))
      throw Error('Finish the pending revisions and export your approved takes.')
    current=child
  }
  if(!exports.length)throw Error('Export at least one approved take.')
  return {type,batches:exports.map(b=>({b,selection:takes(db,p,b.id)}))} as const
}

export function selected(work:Work,p:Project,task:RecordTask,type:Media,batch:string):boolean{
  try{
    validate(work,p,task)
    if(work.db.get(key(p,task,type)+':installed:'+batch,null))return true
    choices(work,p,task,type,batch)
    return true
  }catch{return false}
}

export function installSelection(work:Work,p:Project,task:RecordTask,type:Media,batch:string):string{
  validate(work,p,task)
  const db=work.db,receipt=key(p,task,type)+':installed:'+batch
  const previous=db.get<Delivery|undefined>(receipt,undefined)
  if(previous){checkAssets(p.root,previous.assets);return previous.summary}
  const approved=choices(work,p,task,type,batch)
  const mapping:string[]=[]
  let summary=''
  // Persist inside the transfer's rollback boundary, so a failed receipt
  // write cannot silently orphan newly installed files.
  const save=(assets:Asset[])=>{
    summary='Installed approved '+type+' assets. Use these exact references.\n'+mapping.join('\n')
    db.put(receipt,{assets,summary})
    return {}
  }
  db.transaction(()=>{
    if(approved.type==='art'){
      const {collections,group,art}=approved
      group.integration=task.id
      group.revision++
      db.put('art:'+p.id,collections)
      for(const f of art.files)mapping.push(group.items.find(i=>i.id===f.item)!.name+' · '+f.path+' · GUID '+f.guid+' · sprite fileID 21300000')
      applyArt(db,p,{...task,art,priorWork:undefined},save)
    }else{
      const files=new Map<string,ReturnType<typeof prepare>[number]>()
      for(const {selection,b} of approved.batches){
        for(const f of prepare(db,p,selection)){
          const prior=files.get(f.path)
          if(prior&&!prior.data.equals(f.data))throw Error('Inconsistent Unity metadata.')
          files.set(f.path,f)
        }
        for(const c of selection.clips)mapping.push(b.clips.find(i=>i.file===c.file)!.recipe.name+' · '+c.path+' · GUID '+digest(c.path).slice(0,32)+' · Resources key '+c.path.split('/').pop()!.slice(0,-4))
      }
      transfer(p.root,[...files.values()],save)
    }
  })
  work.emit()
  return summary
}
