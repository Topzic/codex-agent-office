import {useEffect,useRef,useState} from 'react'
import {FileText,X} from 'lucide-react'
import Dictation from './Dictation'
import {readFrame} from './Progress'
import {submission} from './RequestDraft'
import type {Action} from './client'
import type {Chat} from './chatTypes'
import type {Project,Task} from './domain'
import type {useVoices} from './VoicePlayer'
import './Conversation.css'

type Attachment={name:string;image?:string;text?:string}
type Draft={text:string;attachment?:Attachment}
type Props={
  project:Project
  chat?:Chat
  parent?:Task
  action:Action
  inspect:(chat:Chat)=>void
  mic:boolean
  player:ReturnType<typeof useVoices>
  compact?:boolean
  disabled?:boolean
}

// Retain unsent content through drawer and project changes, never in web storage.
const drafts=new Map<string,Draft>()
export function useConversationDraft<T>(key:string,initial:T,cache:Map<string,T>){
  const [value,update]=useState(()=>cache.get(key)??initial)
  function change(next:T){
    cache.set(key,next)
    if(cache.size>30)cache.delete(cache.keys().next().value!)
    update(next)
  }
  return [value,change] as const
}

async function attachment(file:File):Promise<Attachment>{
  if(!file.size)throw Error('Choose a file with content.')
  if(file.type.startsWith('image/')){
    if(file.size>20_000_000)throw Error('Choose a screenshot under 20 MB.')
    return {name:file.name,image:await readFrame(file,true)}
  }
  if(file.size>60_000)throw Error('Choose a UTF-8 text file under 60 KB or paste a shorter excerpt.')
  let text=''
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}catch{/* binary file */}
  if(!text.trim()||text.includes('\0'))throw Error('Choose a readable text file or screenshot.')
  return {name:file.name,text}
}

const steering=(chat?:Chat)=>!!chat&&['thinking','working','reviewing'].includes(chat.phase)

export default function ConversationComposer(props:Props){
  const key=JSON.stringify([props.project.id,props.chat?.id,props.parent?.id])
  return <Editor key={key} {...props} slot={key}/>
}

function Editor({project,chat,action,inspect,mic,player,compact,parent,slot,disabled}:Props&{slot:string}){
  const [draft,setDraft]=useConversationDraft<Draft>(slot,{text:''},drafts)
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const [direct,enable]=useState(false)
  const locked=useRef(false)
  const mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  const plan=chat?.plan??project.planMode??true
  const steer=steering(chat)
  const pause=chat?.phase==='paused',queued=chat?.phase==='queued'
  const blocked=!!(chat?.question||pause||queued||chat?.archived||disabled)
  const file=draft.attachment
  const target={project:project.id,id:chat?.id}
  function write(value:string|((prev:string)=>string)){
    const current=drafts.get(slot)??draft
    setDraft({...current,text:typeof value==='string'?value:value(current.text)})
    fail('')
  }
  async function run(work:()=>Promise<void>,local=false){
    if(locked.current)return
    locked.current=true;wait(true);fail('')
    // The shared office notice handles service failures. Only local validation
    // and attachment errors belong in this composer.
    try{await work()}catch(err){if(local)fail((err as Error).message)}
    finally{locked.current=false;wait(false)}
  }
  function attach(file:File){
    void run(async()=>{
      const prepared=await attachment(file)
      if(mounted.current)setDraft({...draft,attachment:prepared})
    },true)
  }
  async function send(input=draft.text){
    if(blocked)return
    const note=input.trim()
    if(!note&&!file){fail('Write a message for Rowan.');return}
    if(steer&&file){fail('Remove the attachment or wait for the next turn.');return}
    const message=[note||'Please inspect the attachment.',file?.text&&'Attached text file · '+file.name+'\n'+file.text].filter(Boolean).join('\n\n')
    if(message.length>60000){fail('Shorten the message and attachment to 60,000 characters.');return}
    player.stop()
    await run(async()=>{
      const body={...target,message,plan,image:file?.image,parent:parent?.id}
      const ticket=await submission(JSON.stringify(body))
      const result:Chat=steer
        ?await action('chatSteer',{...target,message})
        :await action('chatSend',{...body,submissionId:ticket.id})
      ticket.acknowledge()
      if(!drafts.has(slot)||drafts.get(slot)===draft||drafts.get(slot)?.text===input&&drafts.get(slot)?.attachment===file){
        setDraft({text:''})
        drafts.delete(slot)
      }
      if(mounted.current&&(!chat||compact))inspect(result)
    })
  }
  if(compact&&blocked&&chat)return <button className="entry chat-jump" onClick={()=>inspect(chat)}>{chat.title}<small>{chat.question?'Answer a question':pause?'Resume conversation':'Open conversation'}</small></button>
  const placeholder=steer?'Guide the current work…':chat?.proposal&&plan?'Ask for changes to the plan…':plan?'Ask Rowan or plan something…':'Ask Rowan or give an instruction…'
  return <div className={'chat-editor'+(compact?' compact':'')}>
    {file&&<div className="chat-file">
      {file.image?<img alt="Attached screenshot" src={file.image}/>:<FileText size={20}/>}
      <span>{file.name}<small>{file.text?file.text.length+' characters':'Screenshot'} · Sent with this message</small></span>
      <button disabled={busy} aria-label="Remove attachment" onClick={()=>setDraft({text:draft.text})}><X/></button>
    </div>}
    {error&&<small role="alert">{error}</small>}
    <Dictation mic={mic} current sending={busy||blocked} recording={player.record}
      draft={draft.text} write={write} submit={()=>void send()}
      direct={direct&&!draft.text.trim()?text=>{write(text);void send(text)}:undefined}
      message={{compact,placeholder,shortHint:!steer&&!chat?.proposal?(plan?'Plan with Rowan…':'Ask Rowan…'):undefined,send:steer?'Send guidance':'Send message',plan,
        attach:!steer&&!file?attach:undefined,blocked:!draft.text.trim()&&!file,
        setPlan:next=>void run(async()=>{await action('setPlanMode',{...target,plan:next})})}}/>
    {!compact&&<small>{steer?'Guidance goes to the active run. Plan changes apply to your next turn.':!plan?'Plan is off. Work requests can change project files immediately.':chat?.proposal?'Send feedback to revise the proposal.':'Rowan will ask before making changes.'}</small>}
    {!compact&&mic&&document.querySelector('meta[name=local-speech]')&&<label className="chat-direct">
      Send speech when recording stops<input type="checkbox" checked={direct} disabled={busy||player.quiet||blocked} onChange={e=>enable(e.target.checked)}/>
    </label>}
  </div>
}
