import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ArrowDown,Pause,Play,Square,Volume2} from 'lucide-react'
import type {Action} from './client'
import type {Chat,ChatMessage} from './chatTypes'
import type {Project,Task} from './domain'
import type {Role} from './roles'
import type {useVoices} from './VoicePlayer'
import {displayStatus} from './blockers'
import {Markdown,MarkdownEditor} from './Markdown'
import {Portrait} from './Projects'
import Dictation from './Dictation'
import ConversationComposer,{useConversationDraft} from './ConversationComposer'
import {chatState,ChatOptions} from './ConversationHistory'

type Player=ReturnType<typeof useVoices>
type Controls={busy:boolean;run:(op:string,fields?:Record<string,unknown>)=>Promise<void>}
type Props={
  chat:Chat;project:Project;tasks:Task[];action:Action;roles:Role[]
  back:()=>void;inspect:(chat:Chat)=>void;taskId?:string;mic:boolean;player:Player
  media:(type:'art'|'audio',id:string)=>void
}

const answers=new Map<string,Map<string,string>>()
const plans=new Map<string,string>()
const researchChoices=new Map<string,boolean>()
function Questions({question,run,busy,mic,player}:Controls&{question:NonNullable<Chat['question']>;mic:boolean;player:Player}){
  const [values,setValues]=useConversationDraft(question.id,new Map<string,string>(),answers)
  function select(id:string,value:string){setValues(new Map(values).set(id,value))}
  const complete=question.questions.every(q=>values.get(q.id)?.trim())
  return <div role="region" aria-label="Questions" className="chat-card chat-questions">
    <strong>{question.by} · {question.questions.length===1?'One question':question.questions.length+' questions'}</strong>
    {question.questions.map(q=>{
      const value=values.get(q.id)??''
      return <fieldset key={q.id} disabled={busy}>
        <legend>{q.header&&<small>{q.header}</small>}{q.question}</legend>
        {q.options?.map((option,i)=><label key={i} className="chat-choice">
          <input type="radio" name={q.id} value={option.label} checked={value===option.label} onChange={()=>select(q.id,option.label)}/>
          <span>{option.label}{option.description&&<small>{option.description}</small>}</span>
        </label>)}
        <Dictation mic={mic} label={'Your answer · '+q.question} current sending={busy} draft={value}
          write={next=>select(q.id,typeof next==='function'?next(value):next)} recording={player.record}
          message={{placeholder:q.options?.length?'Choose or write your own answer…':'Write your answer…',send:'Apply answer',hideSend:true}}
          submit={()=>{}}/>
      </fieldset>
    })}
    <button className="primary" disabled={busy||!complete} onClick={()=>void run('chatAnswer',{questionId:question.id,answers:Object.fromEntries(values)})}>
      {question.questions.length===1?'Send answer':'Send answers'}
    </button>
  </div>
}

function Proposal({proposal,run,busy}:Controls&{proposal:NonNullable<Chat['proposal']>}){
  const [body,write]=useConversationDraft(proposal.id,proposal.body,plans)
  const [research,choose]=useConversationDraft(proposal.id,!!proposal.research,researchChoices)
  return <div className="chat-card proposal" role="region" aria-label="Review plan">
    <MarkdownEditor label="Proposed plan" value={body} update={write} rows={10}/>
    {body!==proposal.body&&<button disabled={busy} onClick={()=>write(proposal.body)}>Reset edits</button>}
    <label>Research only · no file changes
      <input type="checkbox" checked={research} disabled={busy} onChange={e=>choose(e.target.checked)}/>
    </label>
    <small>{research?'Approval starts read-only research and a report.':'Approval starts implementation and testing in this project. Commits are separate.'}</small>
    <div className="row">
      <button disabled={busy||!body.trim()} className="primary" onClick={()=>void run('chatApprove',{proposalId:proposal.id,body,research})}>{research?'Approve research':'Approve and build'}</button>
      <button disabled={busy} onClick={()=>void run('chatDismiss',{proposalId:proposal.id})}>Decline plan</button>
    </div>
  </div>
}

function Result({task:t,busy,run,media}:Controls&{task:Task;media:Props['media']}){
  const [message,write]=useState(t.request.split('\n')[0].slice(0,100))
  const ready=['decision','implemented'].includes(t.status)
  const tests=t.log.filter(entry=>entry.by==='Unity QA'||entry.by==='Checks'||entry.metrics?.stage==='review')
  return <div className="chat-card chat-result" role="region" aria-label="Assignment details">
    <strong>{t.directorApproved?'Accepted':t.chatMedia?.length?'Choose your previews':ready?'Ready for testing':displayStatus(t)}</strong>
    <span>{t.request.slice(0,160)}</span>
    {t.summary&&<details><summary>Report and checks</summary><Markdown text={t.summary}/></details>}
    {tests.length>0&&<details><summary>Test and review log</summary>{tests.map((entry,i)=><div className="record" key={i}><b>{entry.by}</b><Markdown text={entry.text}/></div>)}</details>}
    {t.patch&&<details><summary>File changes</summary><pre className="diff">{t.patch}</pre></details>}
    {t.chatMedia?.length?<div className="column">
      {t.chatMedia.map(type=><button key={type} onClick={()=>media(type,t.id)}>{type==='art'?'Review artwork':'Review audio'}</button>)}
      {ready&&<>
        <small>Choose artwork or export approved audio first. This installs your selections and resumes the build.</small>
        <button className="primary" disabled={busy} onClick={()=>void run('chatIntegrate',{taskId:t.id})}>Install approved assets and continue</button>
      </>}
    </div>:null}
    {ready&&!t.chatMedia?.length&&<>
      <small>{t.verified?'Checks passed.':'Check the report for anything left to verify.'} Try it now or come back later. Send feedback below for another pass.</small>
      <button disabled={busy} onClick={()=>void run('chatFinish',{taskId:t.id})}>Accept without committing</button>
    </>}
    {t.commit?<small>Committed · {t.commit}</small>:t.chatCanCommit&&<details>
      <summary>Commit locally</summary>
      <label className="column">Commit message<input value={message} maxLength={140} onChange={e=>write(e.target.value)}/></label>
      <button disabled={busy||!message.trim()} onClick={()=>{
        if(confirm('Commit the reviewed changes to this local project?'))void run('chatCommit',{taskId:t.id,revision:t.revision,message:message.trim()})
      }}>Approve local commit</button>
    </details>}
  </div>
}

function say(player:Player,message:ChatMessage){
  // Spoken lines use the same local 500-character limit as task help.
  const text=message.text.trim().slice(0,500)
  if(text)player.say({name:message.by,text})
}

function Message({message,roles,player}:{message:ChatMessage;roles:Role[];player:Player}){
  const own=message.by==='Director'
  const speaker=roles.find(r=>r.name===message.by)
  if(message.kind==='progress')return <small className="chat-progress"><b>{message.by}</b> · {message.text}</small>
  const content=<Markdown text={message.text}/>
  return <article className={'chat-message'+(own?' mine':'')}>
    <div className="chat-speaker">
      {speaker&&<Portrait {...speaker}/>}
      <strong>{own?'You':message.by}</strong>
      <small>{new Date(message.at).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}</small>
      {speaker&&player.config.enabled&&!player.config.muted&&<button title="Read reply aloud" aria-label="Read reply aloud" onClick={()=>{player.stop();say(player,message)}}><Volume2/></button>}
    </div>
    {message.image&&<img className="chat-image" loading="lazy" alt="Shared screenshot" src={message.image}/>}
    {own?<div className="chat-director">{message.text}</div>:message.kind==='plan'?<details><summary>Proposed plan</summary>{content}</details>:content}
  </article>
}

export default function Conversation({chat,project,tasks,roles,action,back,inspect,taskId,player,mic,media}:Props){
  const [busy,wait]=useState(false)
  const [chosen,pick]=useState(taskId)
  const [scrolled,setScrolled]=useState(false)
  const latest=useRef<HTMLDivElement>(null)
  const end=useRef<HTMLDivElement>(null)
  const sticky=useRef(true)
  const last=chat.messages.at(-1)
  const spoken=useRef(last?.id)
  const assigned=chat.tasks.map(id=>tasks.find(t=>t.id===id&&!t.trashed)).filter((t):t is Task=>!!t)
  const delivered=assigned.filter(t=>t.id!==chat.proposal?.task)
  const selected=delivered.find(t=>t.id===chosen)??delivered.at(-1)
  const active=['working','thinking','reviewing','queued'].includes(chat.phase)
  const canSend=!chat.archived&&!chat.question&&chat.phase!=='queued'&&chat.phase!=='paused'
  async function run(op:string,fields:Record<string,unknown>={}){
    if(busy)return
    wait(true);player.stop()
    try{await action(op,{project:chat.project,id:chat.id,...fields})}
    catch{/* The shared notice keeps the original action error. */}
    finally{wait(false)}
  }
  useEffect(()=>{
    if(!last||last.id===spoken.current)return
    spoken.current=last.id
    if(['message','question','report'].includes(last.kind)&&roles.some(r=>r.name===last.by)&&player.config.enabled&&!player.quiet)say(player,last)
  },[last,player,roles])
  useEffect(()=>()=>player.stop(),[player.stop])
  useEffect(()=>{
    const dialog=end.current?.closest('dialog')
    if(!dialog)return
    const track=()=>{
      sticky.current=dialog.scrollHeight-dialog.scrollTop-dialog.clientHeight<120
      setScrolled(!sticky.current)
    }
    dialog.addEventListener('scroll',track)
    return ()=>dialog.removeEventListener('scroll',track)
  },[])
  useLayoutEffect(()=>{
    if(!sticky.current)return
    const frame=requestAnimationFrame(()=>{
      if(chat.question||chat.proposal)latest.current?.scrollIntoView({block:'start'})
      else end.current?.scrollIntoView({block:'end'})
    })
    return ()=>cancelAnimationFrame(frame)
  },[chat.question?.id,chat.proposal?.id,last?.id,chat.live])
  const controls={busy,run}
  return <div className="conversation">
    <div className="chat-header">
      <strong>{chat.title}</strong>
      <small>{project.name} · {chat.plan?'Plan on':'Plan off'} · {chatState(chat)}</small>
      <ChatOptions chat={chat} action={action} done={back}/>
    </div>
    <div role="log" aria-label="Conversation with Rowan" className="chat-transcript">
      {chat.messages.map(m=>m===last&&(chat.proposal&&m.kind==='plan'||chat.question&&m.kind==='question')?null:<Message key={m.id} message={m} roles={roles} player={player}/>)}
      {chat.live&&<div className="chat-live"><Markdown text={chat.live}/></div>}
    </div>
    <div className="chat-latest" ref={latest}>
      {!canSend&&!chat.archived&&<button type="button" className="mode-switch" disabled={busy}
        aria-label="Plan mode" aria-pressed={chat.plan} onClick={()=>void run('setPlanMode',{plan:!chat.plan})}>
        Next turn · Plan {chat.plan?'on':'off'}
      </button>}
      {chat.error&&<p role="alert">{chat.error}</p>}
      {(active||chat.phase==='paused'||chat.phase==='waiting')&&<div className="chat-run">
        <span role="status">{chat.active.length>0&&<b>{chat.active.join(' · ')} · </b>}{chat.status||chatState(chat)}</span>
        {chat.phase==='paused'?<button disabled={busy} onClick={()=>void run('chatResume')}><Play/>Resume</button>:
        <button disabled={busy} onClick={()=>void run('chatPause')}><Pause/>Pause</button>}
        <button disabled={busy} onClick={()=>void run('chatStop')}><Square/>Stop</button>
      </div>}
      {chat.question&&<Questions key={chat.question.id} {...controls} question={chat.question} mic={mic} player={player}/>}
      {chat.proposal&&chat.phase==='idle'&&<Proposal key={chat.proposal.id} {...controls} proposal={chat.proposal}/>}
      {chat.phase==='idle'&&selected&&<>
        {delivered.length>1&&<label className="column">Linked tasks
          <select aria-label="Linked tasks" value={selected.id} onChange={e=>pick(e.target.value)}>
            {delivered.map((t,i)=><option key={t.id} value={t.id}>{i+1} · {t.request.slice(0,80)}</option>)}
          </select>
        </label>}
        <Result key={selected.id} task={selected} busy={busy||!!chat.archived} run={run} media={media}/>
      </>}
      {chat.archived&&<button className="primary" disabled={busy} onClick={()=>void run('chatMeta',{archived:false})}>Restore to continue</button>}
    </div>
    {scrolled&&canSend&&!chat.proposal&&<button className="chat-bottom" onClick={()=>end.current?.scrollIntoView({block:'end'})}><ArrowDown/>Latest</button>}
    {canSend&&<ConversationComposer project={project} chat={chat} player={player} mic={mic} action={action} inspect={inspect} disabled={busy}/>}
    <div ref={end}/>
  </div>
}
