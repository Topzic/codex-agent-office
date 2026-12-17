import {Markdown} from './Markdown'
import {displayStatus} from './blockers'
import {Scene} from './Scene'
import {Blocker} from './Blocker'
import {useEffect, useRef, useState} from 'react'
import {Trash2, FolderOpen, Undo2, ArrowLeft, ArrowRight, Bookmark, Check, ChevronRight, Download, Filter, Pin, Printer, Star} from 'lucide-react'
import {diffLines} from 'diff'
import {awarded, reportText, planOf, running, type Plan, type Snapshot, type Task} from './domain'
import {rolesFor, type Role} from './roles'
import {Recommendations} from './Manager'
import {ConversationHistory} from './ConversationHistory'
import type {Chat} from './chatTypes'
import './archive.css'

type Props = {
  state: Snapshot
  action: (op: string, data?: Record<string,unknown>) => Promise<any>
  inspect: (task: Task) => void
  inspectChat:(chat:Chat)=>void
}
type NameOf = (task: Task) => string
type Period = 'Weekly' | 'Monthly'
const categories = ['All records','Completed','Research','Audio production','Plans','Deferred','Rejected','Cancelled','Releases']
const statuses = ['Waiting for your approval','Ready to resume','Changes requested','Saved review available','Waiting for Unity','Waiting for another assignment','Needs your attention','Ready for your approval','Playtest received','Ready to playtest','planning','working','reviewing','blocked','completed','deferred','cancelled','rejected']
const unique = (items:string[])=>[...new Set(items)]
const format = (at:number)=>new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const localDay = (at:number)=>{
  const d = new Date(at)
  return new Date(at - d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
const activity = (task:Task)=>task.finished ?? task.log.at(-1)?.at ?? task.created
const agents = (task:Task)=>unique(task.plans.flatMap(p=>p.agents))
const matchesCategory = (task:Task, category:string)=>{
  switch(category) {
    case 'All records': return true
    case 'Audio production': return planOf(task)?.kind === 'audio'
    case 'Research': return planOf(task)?.kind === 'research'
    case 'Plans': return task.plans.length > 0
    case 'Releases': return task.tags.some(tag=>tag.toLowerCase()==='release')
    default: return task.status === category.toLowerCase()
  }
}

function elapsed(t:Task) {
  const seconds = Math.floor(Math.max(0,activity(t)-t.created)/1000)
  return [seconds>=3600 && Math.floor(seconds/3600)+'h',seconds>=60 && Math.floor(seconds/60)%60+'m',seconds%60+'s'].filter(Boolean).join(' ')
}

function describePlan(p:Plan) {
  if(!p.agents.length)return p.body
  const mode=p.kind==='audio'?p.count+' private previews · Director audition':p.combined?'Combined review and testing · One independent reviewer · Local summary':p.discovery?'One researcher, then Rowan':p.kind==='implementation'?'Two independent checks · Rowan handles exceptions':'Two independent checks and Rowan’s report'
  return [p.kind, 'Team · '+p.agents.join(', '),mode,p.files.length ? 'Files · '+p.files.join(', ') : '', '',p.body].join('\n')
}

function references(t:Task) {
  const texts = [...t.plans.map(p=>p.body), ...t.log.map(e=>e.text), t.summary??'']
  return unique(texts.flatMap(text=>(text.match(/https?:\/\/[^\s<>"\]]+/gi)??[]).map(link=>link.replace(/[).,;]+$/,''))))
}

function record(t:Task, name:NameOf) {
  const links = references(t)
  return [
    '# '+name(t)+' · '+displayStatus(t), t.request, 'Record '+t.id, t.parent && 'Source record '+t.parent,
    'Requested '+format(t.created), (t.finished?'Finished ':'Last activity ')+format(activity(t))+' · '+elapsed(t)+' elapsed',
    t.tags.length && 'Tags · '+t.tags.join(', '),
    t.summary && (planOf(t)?.combined?'## Local summary\n\n':'## Manager report\n\n')+t.summary,
    t.directorApproved?'Director approved completion'+(t.verified?'':' · Release checks separate'):awarded(t)?'Verification passed':'No verified completion recorded',
    ...t.plans.map((p,i)=>'## Plan '+(i+1)+'\n\n'+describePlan(p)),
    '## Conversation, decisions and reports',
    ...t.log.map(e=>'### '+e.by+' · '+format(e.at)+'\n\n'+e.text),
    links.length && '## Sources\n\n'+links.join('\n\n'),
    t.commit && 'Commit '+t.commit,
    t.patch && '## Saved changes\n\n'+t.patch.split('\n').map(line=>'    '+line).join('\n')
  ].filter(Boolean).join('\n\n')
}

function summarize(period:Period, rows:Task[], name:NameOf) {
  const end = new Date()
  const start = new Date(end)
  start.setHours(0,0,0,0)
  if(period === 'Weekly') start.setDate(start.getDate()-6)
  else {
    // Clamp day 29–31 when the previous month is shorter.
    start.setDate(1)
    start.setMonth(start.getMonth()-1)
    const days = new Date(start.getFullYear(), start.getMonth()+1,0).getDate()
    start.setDate(Math.min(days,end.getDate())+1)
  }
  const tasks = rows.filter(t=>activity(t)>=start.getTime() && activity(t)<=end.getTime()).sort((a,b)=>activity(b)-activity(a))
  const count = (status:string)=>tasks.filter(t=>displayStatus(t)===status).length
  const details = tasks.map(t=>[
    format(activity(t))+' · '+name(t)+' · '+displayStatus(t),
    t.request, t.summary, agents(t).join(', '), t.commit && 'Commit '+t.commit
  ].filter(Boolean).join('\n'))
  return [
    period+' studio summary', start.toLocaleDateString()+' – '+end.toLocaleDateString()+' · current filters',
    tasks.length+' records · '+count('completed')+' completed · '+tasks.filter(awarded).length+' verified · '+tasks.filter(t=>t.status==='blocked').length+' blocked · '+count('Ready to playtest')+' ready to playtest',
    ...details
  ].join('\n\n')
}

function Export({report,filename}:{report:()=>string;filename:string}) {
  const [blocked,setBlocked] = useState(false)
  function markdown() {
    const href = URL.createObjectURL(new Blob([report()],{type:'text/markdown;charset=utf-8'}))
    const link = document.createElement('a')
    link.href=href
    link.download=filename+'.md'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(href),30000)
  }
  function pdf() {
    const page = window.open('','_blank')
    setBlocked(!page)
    if(!page) return
    page.opener=null
    page.document.title=filename
    const body = page.document.createElement('pre')
    Object.assign(body.style,{font:'11pt/1.5 system-ui', whiteSpace:'pre-wrap',overflowWrap:'anywhere',margin:'2em'})
    body.textContent = report()
    page.document.body.append(body)
    page.focus()
    page.print()
  }
  return <div className="ar-row">
    <button onClick={markdown}><Download/>Markdown</button>
    <button onClick={pdf} title="Choose Save as PDF in the print dialog"><Printer/>Print / PDF</button>
    {blocked && <small role="alert">Allow a print window for this site to save a PDF.</small>}
  </div>
}

function Versions({plans}:{plans:Plan[]}) {
  const [from,setFrom] = useState(Math.max(0,plans.length-2))
  const [to,setTo] = useState(plans.length-1)
  if(!plans.length)return null
  const options = plans.map((_,i)=><option key={i} value={i}>Plan {i+1}</option>)
  return <details><summary>Plan history · {plans.length}</summary>
    {plans.length>1 && <>
      <div className="ar-compare">
        <select aria-label="Earlier plan" value={from} onChange={e=>setFrom(Number(e.target.value))}>{options}</select>
        <ArrowRight size={16}/>
        <select aria-label="Later plan" value={to} onChange={e=>setTo(Number(e.target.value))}>{options}</select>
      </div>
      <pre>{diffLines(describePlan(plans[from])+'\n',describePlan(plans[to])+'\n').map((part,i)=>
        <span key={i} className={part.added?'ar-added':part.removed?'ar-removed':''}>{part.value}</span>
      )}</pre>
    </>}
    {plans.map((p,i)=><details key={i} open={plans.length===1}><summary>Plan {i+1} · {p.kind}</summary><Markdown source text={describePlan(p)}/></details>)}
  </details>
}

function Marks({task,action,open}:{task:Task;action:Props['action'];open?:()=>void}) {
  return <div className={open?'ar-actions':'ar-row'}>
    {!task.trashed&&<button className="move-task" disabled={running(task.status)} onClick={()=>void action('archiveTask',{id:task.id,revision:task.revision,archived:!task.archived}).catch(()=>{})}>{task.archived?'Unarchive':'Archive'}</button>}
    {open&&<button title="Open task" aria-label="Open task" onClick={open}><FolderOpen/></button>}
    <button disabled={running(task.status)} aria-label="Pin" title="Pin" aria-pressed={task.pin} onClick={()=>void action('mark',{id:task.id,pin:!task.pin}).catch(()=>{})}><Pin/></button>
    <button disabled={running(task.status)} aria-label="Favourite" title="Favourite" aria-pressed={task.favorite} onClick={()=>void action('mark',{id:task.id,favorite:!task.favorite}).catch(()=>{})}><Star/></button>
    {open&&<button className="ar-delete" disabled={running(task.status)} title={running(task.status)?'Wait for work to finish':'Delete task'} aria-label="Delete task" onClick={()=>{
      if(confirm('Move this task to Trash? You can restore it later. Project files and usage history stay unchanged.'))void action('trash',{id:task.id,revision:task.revision,trashed:true}).catch(()=>{})
    }}><Trash2/></button>}
  </div>
}

function RecordView({task:t, tasks, action, inspect, name, open, back}:{task:Task;tasks:Task[];name:NameOf;open:(id:string)=>void;back:()=>void}&Pick<Props,'action'|'inspect'>) {
  const [tags,setTags] = useState(t.tags.join(', '))
  const [pending,setPending] = useState(false)
  const [error,setError] = useState('')
  const links = references(t)
  const ids = unique(tags.split(',').map(tag=>tag.trim()).filter(Boolean))
  async function duplicate(mode:'reopen'|'copy') {
    setPending(true)
    try {
      const result = await action('duplicate',{id:t.id,mode})
      if(result?.id) inspect(result)
    } catch(err) { setError(String(err)) }
    finally {setPending(false)}
  }
  return <>
    <div className="ar-bar"><button onClick={back}><ArrowLeft/>Records</button><Marks task={t} action={action}/></div>
    <div className="ar-sheet">
      <small>{name(t)} · {displayStatus(t)}{awarded(t)?' · verified':''}</small>
      <h3>{t.request}</h3>
      <small>Requested {format(t.created)}</small>
      <small>{t.finished?'Finished':'Last activity'} {format(activity(t))} · {elapsed(t)} elapsed</small>
      {t.parent && <button onClick={()=>open(t.parent!)}>View source record <ChevronRight/></button>}
      {!t.chatId&&<Blocker task={t} action={action} inspect={inspect}/>}
      {!t.chatId&&<Recommendations t={t} tasks={tasks} inspect={inspect} action={action}/>}
      {reportText(t) && <Markdown source text={reportText(t)}/>}
      {t.commit && <small>Commit <code>{t.commit}</code></small>}
      <div className="ar-row">
        {t.chatId?<button className="primary" onClick={()=>inspect(t)}>Open conversation</button>:<>
        {t.status!=='blocked'&&t.recovery?.code!=='dependency'&&<button className="primary" onClick={()=>inspect(t)}>Open in Manager</button>}
        <button disabled={pending} onClick={()=>void duplicate('reopen')}>Reopen</button>
        <button disabled={!t.plans.length||pending} onClick={()=>void duplicate('copy')}>Duplicate plan</button>
        </>}
      </div>
      {!t.chatId&&<small>Reopening or copying creates a draft for fresh approval.</small>}
      {error&&<small role="alert">{error}</small>}
    </div>
    <div>
      <div className="ar-row">
        <input aria-label="Tags" placeholder="Tags, separated by commas" value={tags} onChange={e=>setTags(e.target.value)}/>
        <button disabled={running(t.status)||JSON.stringify(ids)===JSON.stringify(t.tags)} onClick={()=>void action('mark',{id:t.id,tags:ids}).catch(()=>{})}><Check/>Save tags</button>
      </div>
      <small>Use the tag “release” to include this work in Releases.</small>
    </div>
    <Versions key={t.plans.length} plans={t.plans}/>
    <details><summary>Conversation, decisions and reports · {t.log.length}</summary>
      {t.log.map((entry,i)=><div key={i} className="ar-log"><small>{entry.by} · {format(entry.at)}</small>{['System','Earlier diff','Unity QA'].includes(entry.by)||entry.text.startsWith('Approved plan ')?<p>{entry.text}</p>:<Markdown text={entry.text}/>}{entry.frame&&<Scene key={entry.frame} id={t.id} frame={entry.frame} action={action}/>}</div>)}
    </details>
    {links.length>0 && <details><summary>Sources · {links.length}</summary>
      {links.map(url=><a key={url} href={url} target="_blank" rel="noopener noreferrer">{url}</a>)}
    </details>}
    {t.patch && <details><summary>Saved changes</summary><pre>{t.patch}</pre></details>}
    {t.image && <details><summary>Milestone image</summary><img alt="Milestone" src={t.image}/></details>}
    <Export report={()=>record(t,name)} filename={'studio-'+t.id}/>
  </>
}

function useMatches(search:string, action:Props['action']) {
  const current = useRef(action)
  const [result,setResult] = useState<{query:string;ids?:Set<string>}>()
  useEffect(()=>{current.current=action},[action])
  useEffect(()=>{
    if(!search) { setResult(undefined); return }
    let active = true
    const timer = window.setTimeout(async()=>{
      try {
        const ids = await current.current('search',{q:search})
        if(active)setResult({query:search,ids:Array.isArray(ids)?new Set(ids):undefined})
      } catch {if(active)setResult({query:search})}
    },220)
    return ()=>{active=false;window.clearTimeout(timer)}
  },[search])
  return result?.query===search ? result : undefined
}

const presets = {game:rolesFor('game'),general:rolesFor('general')}

export default function Archive({state,action,inspect,inspectChat}:Props) {
  const [chats,showChats]=useState(false)
  const initial = {project:state.current, category:categories[0], query:'', employee:'',department:'',role:'',tag:'',status:'',from:'',to:'',favorite:false,pin:false}
  const [trash,setTrash]=useState(false)
  const [archived,setArchived]=useState(false)
  const [filter,setFilter] = useState(initial)
  const [selected,select] = useState('')
  const [period,report] = useState<Period>()
  const top = useRef<HTMLDivElement>(null)
  const change = (update:Partial<typeof initial>)=>setFilter(f=>({...f,...update}))
  const search = filter.query.trim()
  const result = useMatches(search,action)
  const waiting = Boolean(search && !result)
  const failed = Boolean(search && result && !result.ids)
  const selectedTask = state.tasks.find(t=>t.id===selected)
  const projectOf = (t:Task)=>state.projects.find(p=>p.id===t.project)
  const name:NameOf = t=>projectOf(t)?.name||'Archived project'
  const team = (p:Role)=>(!filter.employee||p.name===filter.employee)&&(!filter.role||p.role===filter.role)&&(!filter.department||p.department===filter.department)
  const scoped = state.tasks.filter(t=>!filter.project||t.project===filter.project)
  const people = state.projects.filter(p=>!filter.project||p.id===filter.project).flatMap(p=>[...presets[p.preset],...p.team?.custom??[]])
  const tags = unique(scoped.flatMap(t=>t.tags)).sort()
  const rows = scoped.filter(t=>{
    if(Boolean(t.trashed)!==trash||(!trash&&Boolean(t.archived)!==archived))return false
    if(search&&!result?.ids?.has(t.id))return false
    if((filter.favorite&&!t.favorite)||(filter.pin&&!t.pin))return false
    if((filter.status&&displayStatus(t)!==filter.status&&t.status!==filter.status)||!matchesCategory(t,filter.category))return false
    if(filter.tag&&!t.tags.includes(filter.tag))return false
    const day = localDay(activity(t))
    if((filter.from&&day<filter.from)||(filter.to&&day>filter.to))return false
    if(!filter.employee&&!filter.role&&!filter.department)return true
    const staff = [...presets[projectOf(t)?.preset??'game'],...projectOf(t)?.team?.custom??[]]
    const names = new Set(['Rowan',...agents(t),...t.log.map(entry=>entry.by)])
    return staff.some(p=>names.has(p.name)&&team(p))
  }).sort((a,b)=>Number(b.pin)-Number(a.pin)||activity(b)-activity(a))
  const active = Object.keys(initial).some(key=>filter[key as keyof typeof initial]!==initial[key as keyof typeof initial])
  function choice(key:'role'|'employee'|'department'|'status'|'tag',label:string,values:string[]) {
    return <select aria-label={label} value={filter[key]} onChange={e=>change({[key]:e.target.value})}>
      <option value="">{label}</option>
      {values.map(value=><option key={value} value={value}>{value}</option>)}
    </select>
  }
  function reset() {setFilter(initial);report(undefined)}
  useEffect(()=>{if(selected)top.current?.scrollIntoView({block:'start'})},[selected])
  return <div className="archive" ref={top}>
    {!selectedTask&&<div className="row chat-tabs">
      <button aria-pressed={!chats&&!archived&&!trash} onClick={()=>{showChats(false);setArchived(false);setTrash(false)}}>Assignments</button>
      <button aria-pressed={!chats&&archived&&!trash} onClick={()=>{showChats(false);setArchived(true);setTrash(false)}}>Archives ({scoped.filter(t=>t.archived&&!t.trashed).length})</button>
      <button aria-pressed={chats} onClick={()=>showChats(true)}>Chats</button>
    </div>}
    {chats?<>
      <select aria-label="Project" value={filter.project} onChange={e=>change({project:e.target.value})}>
        <option value="">All projects</option>
        {state.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <ConversationHistory chats={(state.chats??[]).filter(c=>!filter.project||c.project===filter.project)} action={action} inspect={inspectChat}/>
    </>:selectedTask?<RecordView key={selected} task={selectedTask} tasks={state.tasks} action={action} inspect={inspect} name={name} open={select} back={()=>select('')}/>:<>
      <input type="search" aria-label="Search tasks" value={filter.query} placeholder="Search requests, decisions and reports…" onChange={e=>change({query:e.target.value})}/>
      <div className="ar-grid">
        <select aria-label="Project" value={filter.project} onChange={e=>change({project:e.target.value,role:'',employee:'',department:'',tag:''})}>
          <option value="">All projects</option>
          {state.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="Category" value={filter.category} onChange={e=>change({category:e.target.value})}>
          {categories.map(c=><option key={c}>{c}</option>)}
        </select>
      </div>
      <details>
        <summary><Filter size={15}/> More filters</summary>
        <div className="ar-grid">
          {choice('employee','All employees',unique(people.map(p=>p.name)).sort())}
          {choice('department','All departments',unique(people.map(p=>p.department)).sort())}
          {choice('role','All roles',unique(people.map(p=>p.role)).sort())}
          {choice('status','All statuses',statuses)}
          {choice('tag','All tags',tags)}
          <div className="ar-row">
            <button aria-pressed={filter.favorite} title="Favourites only" aria-label="Favourites only" onClick={()=>change({favorite:!filter.favorite})}><Star/></button>
            <button aria-pressed={filter.pin} title="Pinned only" aria-label="Pinned only" onClick={()=>change({pin:!filter.pin})}><Pin/></button>
          </div>
          <label>Activity from<input type="date" value={filter.from} max={filter.to} onChange={e=>change({from:e.target.value})}/></label>
          <label>Through<input type="date" value={filter.to} min={filter.from} onChange={e=>change({to:e.target.value})}/></label>
        </div>
      </details>
      <div className="ar-bar">
        <small aria-live="polite">{waiting?'Searching…':failed?'Search unavailable':rows.length+(rows.length===1?' record':' records')}</small>
        <button aria-pressed={trash} onClick={()=>{setTrash(!trash);report(undefined)}}>{trash?(archived?'Back to archives':'Back to tasks'):'Trash ('+scoped.filter(t=>t.trashed).length+')'}</button>
        {active && <button onClick={reset}>Reset filters</button>}
      </div>
      {state.tasks.length>0 && !waiting && !failed && <>
        <div className="ar-row">
          <small>Summaries</small>
          {(['Weekly','Monthly'] as const).map(value=><button key={value} aria-pressed={period===value} onClick={()=>report(value===period?undefined:value)}>{value}</button>)}
        </div>
        {period && <div className="ar-sheet"><p>{summarize(period,rows,name)}</p><Export report={()=>summarize(period,rows,name)} filename={'studio-'+period.toLowerCase()}/></div>}
      </>}
      {!waiting&&!failed&&!rows.length && <div className="ar-sheet">
        <Bookmark/>
        <p>{state.tasks.length?'No work matches these filters.':'Plans, decisions and finished work will appear here after your first request.'}</p>
      </div>}
      {rows.map(t=><div key={t.id} className="ar-sheet ar-record">
        <button className="ar-open" onClick={()=>select(t.id)}>
          <small>{name(t)} · {displayStatus(t)}{awarded(t)?' · verified':''}</small>
          <strong>{t.request}</strong>
          <small>{format(activity(t))} · {t.plans.length} {t.plans.length===1?'plan':'plans'}{t.tags.length?' · '+t.tags.join(', '):''}</small>
        </button>
        {trash?<button className="ar-restore" onClick={()=>void action('trash',{id:t.id,revision:t.revision,trashed:false}).catch(()=>{})}><Undo2/> Restore</button>:<Marks action={action} task={t} open={()=>select(t.id)}/>}
      </div>)}
    </>}
  </div>
}
