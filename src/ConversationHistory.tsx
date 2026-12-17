import {useState} from 'react'
import {Archive,ArchiveRestore,Check,ChevronRight,MessageCircle,PenLine,Pin,Star,X} from 'lucide-react'
import type {Chat} from './chatTypes'
import type {Action} from './client'

export function chatState(chat:Chat){
  if(chat.question)return chat.question.by+' needs an answer'
  if(chat.archived)return 'Archived'
  if(chat.error)return 'Needs attention'
  if(chat.phase==='idle'){
    if(chat.proposal)return 'Plan ready for review'
    if(chat.lastTaskStatus==='implemented'||chat.lastTaskStatus==='decision')return 'Ready to test'
    if(chat.lastTaskStatus==='completed')return 'Completed'
  }
  return ({idle:'Conversation',thinking:'Thinking',working:'Working',paused:'Paused',queued:'Queued',reviewing:'Reviewing',waiting:'Waiting for you'})[chat.phase]
}

type Props={chats:Chat[];inspect:(chat:Chat)=>void;action:Action}

export function ChatOptions({chat,action,done}:{chat:Chat;action:Action;done?:()=>void}){
  const [editing,edit]=useState(false)
  const [title,rename]=useState(chat.title)
  const [busy,wait]=useState(false)
  async function update(fields:Partial<Pick<Chat,'title'|'pin'|'favorite'|'archived'>>){
    if(busy)return
    wait(true)
    try{
      await action('chatMeta',{id:chat.id,project:chat.project,...fields})
      edit(false)
      if(fields.archived)done?.()
    }catch{/* The office shows action failures. */}finally{wait(false)}
  }
  if(editing)return <form className="chat-rename" onSubmit={e=>{e.preventDefault();if(title.trim())void update({title:title.trim()})}}>
    <input autoFocus aria-label="Chat title" value={title} maxLength={100} disabled={busy} onChange={e=>rename(e.target.value)}/>
    <button disabled={busy||!title.trim()} aria-label="Save chat title"><Check/></button>
    <button type="button" disabled={busy} aria-label="Cancel rename" onClick={()=>edit(false)}><X/></button>
  </form>
  const canArchive=chat.archived||(['idle','paused'].includes(chat.phase)&&!chat.question&&!chat.proposal)
  return <div className="chat-options">
    <button title="Rename chat" aria-label="Rename chat" disabled={busy} onClick={()=>{rename(chat.title);edit(true)}}><PenLine/></button>
    <button title="Pin chat" aria-label="Pin chat" aria-pressed={!!chat.pin} disabled={busy} onClick={()=>void update({pin:!chat.pin})}><Pin/></button>
    <button title="Favourite chat" aria-label="Favourite chat" aria-pressed={!!chat.favorite} disabled={busy} onClick={()=>void update({favorite:!chat.favorite})}><Star/></button>
    <button title={chat.archived?'Restore chat':'Archive chat'} aria-label={chat.archived?'Restore chat':'Archive chat'} disabled={busy||!canArchive}
      onClick={()=>void update({archived:!chat.archived})}>{chat.archived?<ArchiveRestore/>:<Archive/>}</button>
  </div>
}

export function ConversationHistory({chats,inspect,action}:Props){
  const [query,find]=useState('')
  const [filter,choose]=useState('recent')
  const needle=query.trim().toLocaleLowerCase()
  const rows=chats.filter(c=>{
    if(filter==='archived'?!c.archived:c.archived)return false
    if(filter==='pin'&&!c.pin||filter==='favorite'&&!c.favorite)return false
    if(filter==='waiting'&&!c.question&&!c.proposal&&!c.error&&c.phase!=='paused')return false
    if(filter==='questions'&&c.tasks.length)return false
    if(filter==='plans'&&!c.messages.some(m=>m.kind==='plan'))return false
    if(filter==='working'&&!['thinking','working','reviewing','queued'].includes(c.phase))return false
    if(filter==='ready'&&chatState(c)!=='Ready to test')return false
    if(filter==='completed'&&chatState(c)!=='Completed')return false
    return !needle||c.title.toLocaleLowerCase().includes(needle)||c.messages.some(m=>m.text.toLocaleLowerCase().includes(needle))
  }).sort((a,b)=>Number(!!b.pin)-Number(!!a.pin)||b.updated-a.updated)
  return <div className="chat-history" role="region" aria-label="Chat history">
    <div className="chat-search">
      <input type="search" aria-label="Search chats" placeholder="Search chats…" value={query} onChange={e=>find(e.target.value)}/>
      <select value={filter} aria-label="Filter chats" onChange={e=>choose(e.target.value)}>
        <option value="recent">All chats</option><option value="questions">Conversations</option>
        <option value="plans">Plans</option><option value="working">Working</option>
        <option value="waiting">Needs input</option><option value="ready">Ready to test</option>
        <option value="completed">Completed</option>
        <option value="pin">Pinned</option><option value="favorite">Favourites</option><option value="archived">Archived</option>
      </select>
    </div>
    {!rows.length&&<small>{chats.length?'No conversations match this view.':'Your conversations with Rowan will appear here.'}</small>}
    {rows.map(c=><div key={c.id} className="chat-item">
      <button className="chat-link" onClick={()=>inspect(c)}>
        <MessageCircle/>
        <span><strong>{c.title}</strong>
          <small className={c.question||c.proposal?'needs-answer':''}>{chatState(c)} · {new Date(c.updated).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</small>
        </span><ChevronRight/>
      </button>
      <ChatOptions chat={c} action={action}/>
    </div>)}
  </div>
}
