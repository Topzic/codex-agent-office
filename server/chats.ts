import {randomUUID,createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {relative} from 'node:path'
import type {Chat,ChatMessage} from '../src/chatTypes.ts'
import type {Project,Status} from '../src/domain.ts'
import type {RecordTask,Store} from './store.ts'
import {text,type Work} from './work.ts'
import {visible} from './visible.ts'
import {agentTurn} from './agentSession.ts'
import {ChatRun} from './chatRun.ts'
import {commitReviewed} from './changes.ts'
import {liveReceipt,type LiveEdits} from './liveEdits.ts'
import {selected} from './chatCreative.ts'

export type Pending={
  mode:'plan'|'default'
  prompt:string
  message:string
  task?:string
  parent?:string
  approved?:string
  resume?:boolean
  research?:boolean
  risky?:boolean
  recovery?:string
  pass?:number
  media?:{type:'art'|'audio';batch:string}[]
  integrate?:boolean
}
export type SavedChat=Chat & {
  internal:{
    thread?:string
    turn?:Pending
    parent?:string
    submissions:Record<string,string>
  }
}

export function message(chat:Chat,by:string,body:string,kind:ChatMessage['kind']='message',task?:string,image?:string){
  const msg:ChatMessage={id:randomUUID(),by,at:Date.now(),text:body,kind,task,image}
  chat.messages.push(msg)
  return msg
}

export function newTask(chat:SavedChat,request:string,parent?:string){
  const task:RecordTask={id:randomUUID(),project:chat.project,chatId:chat.id,parent,request,
    created:Date.now(),updated:Date.now(),status:'working',active:['Rowan'],plans:[],
    revision:0,log:[{at:Date.now(),by:'Director',text:request}],tags:[],pin:false,favorite:false}
  chat.tasks.push(task.id)
  return task
}

const key=(id:string)=>'rowan:'+id
export const liveKey=(id:string)=>'chat-edits:'+id
const display=({internal,...chat}:SavedChat):Chat=>structuredClone(chat)
const turnOps=new Set(['chatSend','chatMeta','chatApprove','chatAnswer','chatDismiss','chatPause','chatResume','chatStop','chatSteer','chatFinish','chatCommit','setPlanMode','chatIntegrate'])
export const isChatCommand=(op:string)=>turnOps.has(op)

// A thread is durable, a server request is not. Reloaded turns need a new
// question handshake and explicit resume before any further tool call.
export class Chats {
  work:Work
  db:Store
  runs=new Map<string,ChatRun>()
  writers=new Map<string,string[]>()
  turn=agentTurn
  constructor(work:Work){
    this.work=work
    this.db=work.db
    this.recover()
  }
  private records(){
    return this.db.db.prepare("SELECT value FROM kv WHERE id GLOB 'rowan:*'").all().map(row=>JSON.parse(String(row.value)) as SavedChat)
  }
  recover(restored=false){
    for(const c of this.records()){
      // A restored office backup may predate later turns in the Codex session.
      if(restored)delete c.internal.thread
      if(c.phase==='idle'&&!restored)continue
      if(c.phase!=='idle'){
        if(c.question && c.internal.turn)c.internal.turn.recovery=c.question.questions.map(q=>q.question).join('\n')
        c.phase='paused'
        c.live=undefined;c.question=undefined;c.active=[]
        c.status='Interrupted. Resume to check the workspace and continue.'
      }
      this.db.put(key(c.id),c)
    }
  }
  list(tasks?:RecordTask[]){
    const rows=this.records().map(c=>display(this.runs.get(c.id)?.chat??c))
    const status=new Map<string,Status>()
    if(rows.some(c=>c.tasks.length))for(const task of tasks??this.db.tasks())if(task.chatId&&!task.trashed)status.set(task.id,task.status)
    for(const row of rows){
      const last=row.tasks.findLast(id=>status.has(id))
      row.lastTaskStatus=last?status.get(last):undefined
    }
    return rows.sort((a,b)=>b.updated-a.updated)
  }
  save(chat:SavedChat){
    chat.updated=Date.now()
    this.db.put(key(chat.id),chat)
    this.work.emit()
    return display(chat)
  }
  launch(chat:SavedChat,p:Project,turn:Pending){
    if(this.runs.has(chat.id))throw Error('Rowan is already responding in this chat.')
    if(relative(realpathSync.native(p.root),p.root))throw Error('The selected project folder changed.')
    if(turn.task){
      const task=this.db.task(turn.task)
      if(task.trashed||task.project!==p.id||task.chatId!==chat.id||!['draft','paused','working','implemented'].includes(task.status))
        throw Error('Restore this assignment before continuing.')
    }
    chat.internal.turn=turn
    chat.phase=turn.approved||turn.task?'working':'thinking'
    chat.active=['Rowan'];chat.error=undefined;chat.status=undefined;chat.archived=false
    const run=new ChatRun(this,chat,p,turn)
    this.runs.set(chat.id,run)
    const job='thread:'+chat.id
    this.work.jobs.set(job,{project:p.id,stop:run.controller})
    const result=this.save(chat)
    void run.start().finally(()=>{
      this.runs.delete(chat.id)
      this.work.jobs.delete(job)
      this.work.emit()
    })
    return result
  }

  command(op:string,b:Record<string,any>){
    const p=this.db.project(text(b.project))
    const setDefault=(value:boolean)=>{
      if(typeof value!=='boolean')throw Error('Select a conversation mode.')
      if(p.planMode!==value)this.db.put('projects',this.db.projects().map(row=>row.id===p.id?{...row,planMode:value}:row))
      p.planMode=value
    }
    if(op==='setPlanMode'&&!b.id){setDefault(b.plan);return true}
    if(op==='chatSend'){
      const prompt=text(b.message,60000)
      const image=b.image===undefined?undefined:text(b.image,6000000)
      if(image&&(!/^data:image\/(?:png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(image)||!visible(image)))throw Error('Attach a visible PNG or JPEG image.')
      const ticket=text(b.submissionId,96)
      if(!/^[a-zA-Z0-9_-]{8,96}$/.test(ticket))throw Error('Invalid message ID.')
      const digest=createHash('sha256').update(JSON.stringify([p.id,b.id??'',b.parent,b.plan,prompt,image])).digest('hex')
      const sent=this.records().find(c=>c.project===p.id&&Object.hasOwn(c.internal.submissions,ticket))
      if(sent){
        if(sent.internal.submissions[ticket]!==digest)throw Error('The submitted message changed.')
        return display(this.runs.get(sent.id)?.chat??sent)
      }
      const chat:SavedChat=b.id?this.get(p,b.id):{id:randomUUID(),project:p.id,title:prompt.replace(/\s+/g,' ').slice(0,78),
        phase:'idle',plan:b.plan??p.planMode??true,messages:[],tasks:[],updated:Date.now(),active:[],internal:{submissions:{}}}
      if(chat.phase!=='idle')throw Error('Continue the current turn first.')
      if(b.parent){
        const parent=this.db.task(text(b.parent))
        if(b.id||parent.project!==p.id||parent.trashed)throw Error('Choose an available assignment in this project.')
        chat.internal.parent=parent.id
      }
      if(b.plan!==undefined&&typeof b.plan!=='boolean')throw Error('Invalid conversation mode.')
      chat.plan=b.plan??chat.plan
      setDefault(chat.plan)
      Object.defineProperty(chat.internal.submissions,ticket,{value:digest,enumerable:true})
      const msg=message(chat,'Director',prompt,'message',undefined,image)
      return this.launch(chat,p,{mode:chat.plan?'plan':'default',prompt,message:msg.id,parent:chat.internal.parent})
    }

    const c=this.get(p,b.id),run=this.runs.get(c.id)
    if(op==='setPlanMode'){
      setDefault(b.plan)
      c.plan=b.plan
      return this.save(c)
    }
    if(op==='chatMeta'){
      if(b.archived===true&&(c.question||c.proposal||run))throw Error('Resolve the current request before archiving.')
      if(b.title!==undefined)c.title=text(b.title,160)
      for(const k of ['pin','favorite','archived'] as const)if(typeof b[k]==='boolean')c[k]=b[k]
      return this.save(c)
    }
    if(op==='chatAnswer'&&run){
      run.answer(text(b.questionId),b.answers)
      return display(c)
    }
    if(op==='chatSteer'&&run)return run.steer(text(b.message,60000)).then(()=>display(c))
    if(op==='chatPause'||op==='chatStop'){
      if(run){run.interrupt(op==='chatStop');return display(c)}
      if(op==='chatStop'&&c.phase==='paused'){
        const id=c.internal.turn?.task
        if(id){
          const t=this.db.task(id)
          t.status='cancelled';t.active=[]
          this.work.persist(t)
        }
        c.phase='idle';c.status=undefined;c.internal.turn=undefined
        return this.save(c)
      }
      throw Error('The run has already finished.')
    }
    if(run)throw Error('Wait for the current turn or answer the pending question.')
    if(op==='chatResume'&&c.phase==='paused'&&c.internal.turn){
      return this.launch(c,p,{...c.internal.turn,resume:true})
    }
    if(c.phase!=='idle')throw Error('Resume or stop the interrupted turn first.')
    if(op==='chatApprove'||op==='chatDismiss'){
      const draft=c.proposal
      if(!draft||draft.id!==b.proposalId)throw Error('This plan was already used or replaced.')
      const task=this.db.task(draft.task)
      if(task.chatId!==c.id||task.status!=='draft'||task.trashed)throw Error('This draft is unavailable.')
      if(op==='chatDismiss'){
        task.status='rejected';task.active=[];c.proposal=undefined
        this.work.persist(task)
        message(c,'Office','Plan dismissed. The conversation and plan history are saved.','progress',task.id)
        return this.save(c)
      }
      const body=text(b.body,120000)
      if(relative(realpathSync.native(p.root),p.root))throw Error('The selected project folder changed.')
      const research=b.research===undefined?!!draft.research:b.research
      if(typeof research!=='boolean')throw Error('Choose a plan type.')
      if(body!==draft.body||research!==!!draft.research){
        task.plans.push({...task.plans.at(-1)!,body,kind:research?'research':'implementation'})
        message(c,'Director',body,'plan',task.id)
      }
      const msg=message(c,'Director',research?'Approved read-only research.':'Approved the plan.','message',task.id)
      task.log.push({by:'Director',at:msg.at,text:'Approved plan '+task.plans.length+' · '+body})
      task.status='working';task.active=['Rowan']
      this.work.persist(task)
      c.proposal=undefined
      return this.launch(c,p,{mode:'default',prompt:task.request,message:msg.id,approved:body,task:task.id,research})
    }
    if(op==='chatIntegrate'){
      const t=this.db.task(text(b.taskId))
      if(t.chatId!==c.id||t.project!==p.id||t.trashed||!t.chatMedia?.length||t.status!=='implemented')throw Error('Open a delivered task with pending previews.')
      const media=this.db.get<NonNullable<Pending['media']>>('chat-media:'+t.id,[])
      if(!media.length||!media.every(m=>selected(this.work,p,t,m.type,m.batch)))throw Error('Finish selecting the previews in the studio before integrating them.')
      const msg=message(c,'Director','Use the selected versions in this assignment.','message',t.id)
      return this.launch(c,p,{mode:'default',task:t.id,message:msg.id,prompt:t.request,approved:t.plans.at(-1)?.body,media,integrate:true})
    }
    if(op==='chatFinish'||op==='chatCommit'){
      const t=this.db.task(text(b.taskId))
      if(t.chatId!==c.id||t.project!==p.id||t.trashed||!['implemented','decision'].includes(t.status))throw Error('Choose a delivered assignment in this chat.')
      if(op==='chatCommit'){
        if(this.writers.has(p.root)||[...this.work.jobs.values()].some(job=>job.project===p.id))throw Error('Wait for this project to finish before committing.')
        const edits=this.db.get<LiveEdits|undefined>(liveKey(t.id),undefined)
        if(!edits||!t.verified||!t.chatCanCommit||t.revision!==b.revision)throw Error('Review the latest verified changes before committing.')
        const receipt=liveReceipt(p.root,edits)
        if(receipt.patch!==t.patch)throw Error('The reviewed diff changed.')
        t.commit=commitReviewed(p.root,receipt,text(b.message,2000))
      }
      t.directorApproved=true;t.status='completed';t.finished=Date.now();t.chatCanCommit=false
      this.work.persist(t)
      message(c,'Office',t.commit?'Committed '+t.commit:('Accepted locally. Changes remain uncommitted.'+(t.verified?'':' Remaining checks are still unverified.')),'progress',t.id)
      return this.save(c)
    }
    throw Error('The conversation changed. Reopen it and try again.')
  }
  private get(p:Project,id:string){
    const c=this.runs.get(id)?.chat??this.db.get<SavedChat|undefined>(key(text(id,96)),undefined)
    if(!c||c.project!==p.id)throw Error('Choose a conversation from this project.')
    return c
  }
}
