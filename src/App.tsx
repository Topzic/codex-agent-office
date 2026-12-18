import {PreviewDraft,useSubmit} from './RequestDraft'
import {useInbox} from './InboxHost'
import PluginList,{type PluginPage} from './PluginList'
import ArtStudio from './ArtStudio'
import SoundStudio from './SoundStudio'
import {useDeskMusic} from './DeskMusic'
import {useAmbience} from './Ambience'
import Plugins from './Plugins'
import Onboarding from './Onboarding'
import Talk from './Talk'
import type {Chat} from './chatTypes'
import Conversation from './Conversation'
import ConversationComposer from './ConversationComposer'
import {ConversationHistory,chatState as chatStateLabel} from './ConversationHistory'
import {useVoices} from './VoicePlayer'
import {TeamEditor} from './TeamEditor'
import Dictation from './Dictation'
import {Notice} from './Notice'
import type {Recovery} from './recovery'
import {displayStatus,playtest,reviewReady} from './blockers'
import Usage from './Usage'
import {ChartColumn,ChevronLeft,ChevronRight,SquarePen} from 'lucide-react'
import {useState,useEffect,useRef,useMemo,lazy,Suspense} from 'react'
import {ListChecks,Expand,Focus,FolderKanban,House,MessageCircle,Minus,MoonStar,Pause,Play,Plus,Settings2,Sun,Trophy,Users,X} from 'lucide-react'
import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-600.css'
import '@fontsource/dm-sans/latin-700.css'
import '@fontsource/pixelify-sans/latin-600.css'
import './style.css'
import './office.css'
import {spaces,type Panel,type View} from './view'
import {type Task,type Snapshot,running,planOf} from './domain'
import {rolesFor,teamFor} from './roles'
import {useOffice,type Action} from './client'
import {deskCast} from './deskCast'
import Assignment,{RecordButton} from './Manager'
import {EmployeeDetails,Portrait,Projects} from './Projects'
import Archive from './Archive'
import Progress,{levelOf} from './Progress'

const Room=lazy(()=>import('./Room'))
const menu=[['Office',House],['Manager',MessageCircle],['Projects',FolderKanban],['Tasks',ListChecks],['Team',Users]] as const
const defaults:View & {progress:boolean}={night:false,period:'auto',weather:'clear',performance:false,space:'Studio',labels:true,zoom:1,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,strength:1,working:false,progress:true}
export default function App(){
 const [stopped,stop]=useState(false)
 return stopped?<div role="status">Studio Office stopped. Double-click Start Office.bat to reopen.</div>:<Connected stop={()=>stop(true)}/>
}
function Connected({stop}:{stop:()=>void}){
 const office=useOffice()
 if(!office.state)return <div role="status">{office.error||'Connecting to Pinewater…'}</div>
 if(!document.querySelector('meta[name="office-api"][content="2"]'))return <main className="sheet">
   <h1>Restart Pinewater to finish updating</h1>
   <p>This page is newer than the running office. Reopen Start Office.bat after stopping the old service, then reload any other tabs.</p>
   {office.state.busy?<p>Wait for active work to finish before restarting.</p>:
     <button className="primary" onClick={()=>{if(confirm('Stop the local office for all tabs?'))office.action('shutdown',{confirm:true}).then(stop).catch(()=>{})}}>Stop local office</button>}
   {office.error&&<p role="alert">{office.error}</p>}
 </main>
 return <Dashboard {...office} state={office.state} stop={stop}/>
}

function Dashboard({state:snapshot,action,error,issue,fail,stop}:{issue?:Recovery;state:Snapshot;action:Action;error:string;fail:(s:string)=>void;stop:()=>void}){
 const [panel,open]=useState<Panel|null>(()=>!snapshot.projects.length&&!localStorage.getItem('office.setup.done')?'Office setup':null)
 const [chatDrafts,setChatDrafts]=useState<Record<string,string>>({})
 const draft=chatDrafts[snapshot.current]??''
 function write(value:string|((prev:string)=>string)){
   setChatDrafts(old=>({...old,[snapshot.current]:typeof value==='function'?value(old[snapshot.current]??''):value}))
 }
 const [parent,continueFrom]=useState('')
 const [selected,select]=useState('')
 const [query,find]=useState('')
 const {sending,submit:submitDraft}=useSubmit(action,inspect)
 const [view,set]=useState({...defaults,...snapshot.settings})
 const [feedback,notify]=useState('')
 const [backup,choose]=useState('')
 const [now,tick]=useState(Date.now())
 const dialog=useRef<HTMLDialogElement>(null)
 const [focus,focusMode]=useState(false)
 const current=snapshot.projects.find(p=>p.id===snapshot.current)
 const roles=useMemo(()=>current?teamFor(current):rolesFor('general'),[current?.preset,JSON.stringify(current?.team)])
 const teamName=current?.team?.mode==='custom'?'Custom team':(current?.team?.mode??current?.preset)==='game'?'Game studio':'Core team'
 const [helpTask,selectHelp]=useState('')
 const [trail,setTrail]=useState<string[]>([])
 const [checks,cache]=useState<Record<string,{revision:number;issue:Recovery}>>({})
 const [recheck,refreshPlan]=useState(0)
 const state=useMemo(()=>({...snapshot,tasks:snapshot.tasks.map(t=>{
   const check=checks[t.id]
   return check&&check.revision===t.revision?{...t,recovery:check.issue}:t
 })}),[snapshot,checks])
 const tasks=state.tasks.filter(t=>t.project===state.current)
 const source=tasks.find(t=>t.id===parent&&!t.trashed&&!t.chatId)
 const task=tasks.find(t=>t.id===selected)
 const chats=(state.chats??[]).filter(c=>c.project===state.current)
 const chat=chats.find(c=>c.id===(task?.chatId??selected))
 const previous=tasks.find(t=>t.id===trail.at(-1))
 function recover(source:Task|undefined,kind:string,target?:string){
   if(kind==='readiness'&&source){
     const info:Recovery|null=JSON.parse(target??'null')
     cache(old=>{
       const copy={...old}
       if(info)copy[source.id]={issue:info,revision:source.revision}
       else delete copy[source.id]
       return copy
     })
     return
   }
   fail('')
   if(kind==='check'){refreshPlan(v=>v+1);return}
   if(kind==='refresh'){void action('state').catch(()=>{});return}
   if(source)setTrail(old=>[...old.filter(id=>id!==source.id&&id!==target),source.id])
   if(kind==='task'){
     const other=tasks.find(t=>t.id===target)
     if(other)void inspect(other)
   }else if(kind==='help'){selectHelp(source?.id??'');open('Task help')}
   else if(kind==='connection'){setDetail(undefined);open('Office setup')}
   else if(kind==='art')openArt(source?.id)
   else if(kind==='plugins')open('Plugins')
   else if(kind==='team')navigate('Team')
 }

 const player=useVoices(state.current,roles,tasks,panel==='Task help'||panel==='Manager'&&!!chat||panel==='Plugins'||panel==='Staff voices'||panel==='Office setup')
 const music=useDeskMusic(player.quiet)
 const [mic,setMic]=useState(()=>localStorage.getItem('office.mic')==='true'||(localStorage.getItem('office.mic')===null&&!!localStorage.getItem('pinewater.voices.v1')))
 const [detail,setDetail]=useState<PluginPage>()
 const setup=panel==='Office setup'
 const page=setup?detail:panel
 useEffect(()=>{if(localStorage.getItem('office.mic')===null)localStorage.setItem('office.mic',String(mic))},[mic])
 const openChats=chats.filter(c=>['thinking','working','reviewing'].includes(c.phase))
 const active=tasks.filter(t=>!t.chatId&&running(t.status))
 const activeCount=active.length+openChats.length
 const ambience=useAmbience({weather:view.weather,working:activeCount>0,quiet:player.quiet,settings:page==='Office ambience'})
 const [artTarget,setArtTarget]=useState('')
 useEffect(()=>{if(panel!=='Artwork production')setArtTarget('')},[panel])
 useEffect(()=>{
   function route(){
     const id=location.hash.match(/^#artwork\/([a-f0-9-]{36})$/i)?.[1]
     if(id&&tasks.some(t=>t.id===id&&!t.trashed)){select(id);setTrail([id]);openArt(id)}
   }
   route()
   window.addEventListener('hashchange',route)
   return ()=>window.removeEventListener('hashchange',route)
 },[state.current])
 function openArt(id=''){setArtTarget(id);open('Artwork production')}
 const [soundBatch,setSoundBatch]=useState('')
 useEffect(()=>{if(panel!=='Audio production')setSoundBatch('')},[panel])
 const [returnInbox,goingBack]=useState(false)
 const box=useInbox(state,async item=>{
   if(item.category==='question'){
     const target=state.chats?.find(c=>c.project===item.project&&c.id===item.id)
     if(!target)return
     await inspectChat(target)
   }else if(item.category==='art'){
     if(!state.pendingArt?.some(b=>b.project===item.project&&b.id===item.id&&b.pending))return
     if(state.current!==item.project)await action('switch',{id:item.project})
     openArt(item.id)
   }else if(item.category==='audio'){
     if(!state.pendingAudio?.some(b=>b.project===item.project&&b.id===item.id&&b.pending))return
     if(state.current!==item.project)await action('switch',{id:item.project})
     setSoundBatch(item.id);open('Audio production')
   }else{
     const target=state.tasks.find(t=>t.project===item.project&&t.id===item.id&&!t.trashed)
     if(!target)return
     await inspect(target)
   }
   goingBack(true)
 },()=>open('Action Inbox'),async item=>{
   if(item.category==='audio'){
     const batch=state.archivedAudio?.find(b=>b.project===item.project&&b.id===item.id)
     if(batch)await action('sounds',{mode:'archive',project:item.project,batch:item.id,revision:batch.revision,archived:false})
   }else{
     const id=item.category==='art'?state.pendingArt?.find(b=>b.project===item.project&&b.id===item.id)?.task:item.id
     const task=state.tasks.find(t=>t.id===id&&t.project===item.project&&t.archived&&!t.trashed)
     if(task)await action('archiveTask',{id:task.id,revision:task.revision,archived:false})
   }
 })
 const enabled={'Pixel Art Studio':!!state.artDesk?.pixels,'Artwork production':!!state.artDesk,'Action Inbox':box.enabled,'Audio production':!!state.soundDesk,'Desk music':music.enabled,'Staff voices':player.config.enabled,'Dictation':mic,'Office ambience':ambience.enabled}
 function choosePlugin(name:PluginPage){
   if(setup){setDetail(name);dialog.current?.scrollTo(0,0)}
   else navigate(name)
 }
 async function togglePlugin(name:PluginPage){
   const next=!enabled[name]
   try{
     if(name==='Action Inbox')box.enable(next)
     if(name==='Pixel Art Studio')await action('art',{project:state.current,mode:'pixelEnable',enabled:next})
     if(name==='Artwork production')await action('art',{project:state.current,mode:'enable',enabled:next})
     if(name==='Audio production'){
       const status=await action('sounds',{project:state.current,mode:'enable',enabled:next})
       if(next&&!status.ready)choosePlugin(name)
     }
     if(name==='Desk music')music.setEnabled(next)
     if(name==='Office ambience')ambience.enable(next)
     if(name==='Dictation'){localStorage.setItem('office.mic',String(next));setMic(next)}
     if(name==='Staff voices'){
       if(next&&!(await action('voiceStatus')).installed){choosePlugin(name);return}
       player.save({...player.config,enabled:next})
     }
   }catch(e){fail((e as Error).message)}
 }
 const list=<PluginList project={!!current} pending={state.soundDesk?.pending??0} choose={choosePlugin} enabled={enabled} toggle={togglePlugin}/>
 const pluginPage=<>
   <button className="back" onClick={()=>{if(setup)setDetail(undefined);else open('Plugins')}}>← Plugins</button>
   {page==='Action Inbox'&&<>{box.controls}{!setup&&box.content}</>}
   {page==='Pixel Art Studio'&&current&&<ArtStudio pixel project={current.id} tasks={tasks} key={'pixel'+current.id} action={action} inspect={inspect}/>}
   {page==='Artwork production'&&current&&<ArtStudio project={current.id} initial={artTarget} tasks={tasks} task={tasks.find(t=>t.id===artTarget&&!t.chatId)} key={current.id+artTarget} action={action} inspect={inspect}/>}
   {page==='Audio production'&&current&&<SoundStudio initial={soundBatch} tasks={tasks} action={action} inspect={inspect} key={current.id} project={current.id}/>}
   {page==='Desk music'&&music.controls}
   {page==='Dictation'&&<label>Enable dictation and voice chat<input type="checkbox" checked={mic} onChange={()=>togglePlugin('Dictation')}/></label>}
   {(page==='Staff voices'||page==='Dictation')&&<Plugins key={page} page={page} action={action} roles={roles} config={player.config} save={player.save}/>}
   {ambience.controls}
 </>
 function close(){
   goingBack(false);setTrail([])
   setDetail(undefined)
   if(panel==='Office setup')localStorage.setItem('office.setup.done','1')
   open(null)
 }
 const waiting=tasks.filter(t=>!t.archived&&!t.trashed&&['decision','implemented','draft','blocked'].includes(t.status))
 const answering=chats.filter(c=>c.question)
 const employee=roles.find(r=>'person:'+r.name===panel)
 const level=view.progress?levelOf(tasks):0
 const deskScenes=openChats.map(chat=>({
   chat,cast:deskCast(chat,roles,tasks.find(t=>t.chatId===chat.id&&t.id===chat.tasks.at(-1)),now)
 }))
 const employees=roles.map(r=>{
   const job=active.find(t=>t.active.includes(r.name))
   const actual=openChats.find(c=>c.active.includes(r.name))
   const visual=!actual&&!job?deskScenes.find(scene=>scene.cast.has(r.name))?.chat:undefined
   const conversation=actual??visual
   const latest=tasks.find(t=>!t.archived&&!t.trashed&&(t.status==='blocked'||t.recovery?.code==='dependency'||t.recovery?.code==='art')&&!playtest(t)&&!reviewReady(t)&&[...(planOf(t)?.agents??[]),'Rowan'].includes(r.name))
   const done=tasks.find(t=>t.verified&&t.finished&&now-t.finished<5000&&(r.name==='Rowan'||planOf(t)?.agents.includes(r.name)))
   const status=conversation?(conversation.phase==='thinking'?'planning':conversation.phase==='reviewing'?'reviewing':'working'):
     job?(job.status==='working'&&planOf(job)?.kind==='research'?'researching':job.status):done?'completed':latest?'blocked':'idle'
   return {...r,state:status,caption:visual?'Desk animation · '+status:conversation?chatStateLabel(conversation):latest?displayStatus(latest):status}
 })
 useEffect(()=>{
   const id=setInterval(()=>tick(Date.now()),2000)
   return ()=>clearInterval(id)
 },[])
 useEffect(()=>{
   if(view===undefined)return
   const id=setTimeout(()=>action('settings',{value:view}).catch(()=>{}),400)
   return ()=>clearTimeout(id)
 },[view,action])
 useEffect(()=>{
   if(panel){dialog.current?.showModal();if(!chat||panel!=='Manager')dialog.current?.scrollTo(0,0)}
   else dialog.current?.close()
   fail('')
 },[panel,selected])
 const roomIndex=Math.max(0,spaces.indexOf(view.space??''))
 function moveRoom(step:number){
   set(old=>{
     const space=spaces[Math.max(0,spaces.indexOf(old.space??''))+step]
     return space?{...old,space}:old
   })
 }
 useEffect(()=>{
   function escape(e:KeyboardEvent){
     if(panel||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
     if(e.key==='Escape')focusMode(false)
     if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
     if(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]'))return
     e.preventDefault()
     if(!e.repeat)moveRoom(e.key==='ArrowLeft'?-1:1)
   }
   window.addEventListener('keydown',escape)
   return ()=>window.removeEventListener('keydown',escape)
 },[panel])
 const patch=(props:Partial<typeof view>)=>set(old=>({...old,...props}))
 const zoom=(step:number)=>set(old=>({...old,zoom:Math.min(2,Math.max(1,Math.round((old.zoom+step)*10)/10))}))
 function navigate(name:Panel|null){
   if(name==='Manager'){select('');continueFrom('')}
   if(name==='Team')find('')
   open(name)
 }
 async function inspect(t:Task){
   if(state.current!==t.project)await action('switch',{id:t.project})
   continueFrom('');select(t.id);open('Manager')
 }
 async function inspectChat(c:Chat){
   if(state.current!==c.project)await action('switch',{id:c.project})
   continueFrom('');select(c.id);open('Manager')
 }
 function chatHome(newChat:boolean){
   navigate('Manager')
   requestAnimationFrame(()=>dialog.current?.querySelector<HTMLElement>(newChat?'.chat-compose textarea':'.chat-search input')?.focus())
 }
 async function submit(){
   if(!current){open('Projects');return}
   if(!draft.trim()){navigate('Manager');return}
   if(await submitDraft(current.id,draft))write(previous=>previous===draft?'':previous)
 }
 const compose=current?<ConversationComposer action={action} project={current} mic={mic} player={player} inspect={inspectChat} parent={source}/>:null
 const classic=<Dictation label="Classic request" mic={mic} key={state.current} recording={player.record} current={!!current} draft={draft} write={write} sending={sending} submit={submit}/>
 const warning=error&&<Notice issue={issue} message={error} task={panel==='Manager'?task:undefined} tasks={tasks} dismiss={()=>fail('')} go={(kind,id)=>recover(panel==='Manager'?task:undefined,kind,id)}/>
 return <div className={focus?'studio focus':'studio'}>
  <header>
   <div className="wordmark"><svg viewBox="0 0 40 36" width="42" aria-hidden="true" shapeRendering="crispEdges">
    <path fill="#ffc76b" d="M21 2h8v2h4v4h2v8h-2v4h-4v2h-8v-2h-4v-4h-2V8h2V4h4z"/>
    <path fill="#4c9d7c" d="M29 9h2v4h2v3h2v3h-2v2h3v3h2v3H23v-4h2v-4h-2v-3h3v-3h3z"/>
    <path fill="#91d4a0" stroke="#142624" strokeWidth="1.5" d="M11 1h4v5h2v4h3v4h-3v2h4v4h2v3h-4v2h5v4H2v-4h4v-2H3v-3h2v-4h4v-2H6v-4h3V6h2z"/>
    <path fill="#82cdb6" d="M2 31h14v2H2zm18 0h18v2H20zm-9 4h17v1H11z"/>
   </svg>Pinewater</div>
   <nav>{menu.map(([name,Icon])=><button key={name} aria-label={name} aria-current={(panel??'Office')===name?'page':undefined} onClick={()=>navigate(name==='Office'?null:name)}><Icon/><span>{name}</span></button>)}</nav>

   <div className="end">{box.shortcut}<button className="live" onClick={()=>navigate('Manager')}><i/>{answering.length?answering.length+' to answer':waiting.length?waiting.length+' to review':activeCount?activeCount+' active':'Available'}</button><button aria-label="Settings" title="Settings" onClick={()=>open('Settings')}><Settings2/></button></div>
  </header>
  <main>
   <Suspense fallback={<div role="status">Opening the studio…</div>}><Room art={state.artDesk} studio={state.soundDesk?.ready?state.soundDesk:undefined} music={music} onSpace={space=>patch({space})} view={{...view,level,employees,working:activeCount>0}} select={navigate} scale={zoom}/></Suspense>
   <div className="tools lighting">
     <button title="Afternoon" aria-pressed={view.period==='afternoon'} onClick={()=>patch({period:'afternoon'})}><Sun/>Day</button>
     <button aria-pressed={view.period==='night'} onClick={()=>patch({period:'night'})}><MoonStar/>Night</button>
   </div>
   <div className="tools spaces">
     <button aria-label="Previous room" title={spaces[roomIndex-1]??'Previous room'} disabled={!roomIndex} onClick={()=>moveRoom(-1)}><ChevronLeft/></button>
     <select aria-label="Room" value={view.space} onChange={e=>patch({space:e.target.value})}>{spaces.map(s=><option key={s}>{s}</option>)}</select>
     <button aria-label="Next room" title={spaces[roomIndex+1]??'Next room'} disabled={roomIndex===spaces.length-1} onClick={()=>moveRoom(1)}><ChevronRight/></button>
   </div>
    <div className="tools camera">
     <button aria-label={view.motion?'Pause animation':'Play animation'} title={view.motion?'Pause animation':'Play animation'} onClick={()=>patch({motion:!view.motion})}>{view.motion?<Pause/>:<Play/>}</button>
     <b/><button aria-label="Zoom out" disabled={view.zoom<=1} onClick={()=>zoom(-.2)}><Minus/></button>
     <button aria-label="Reset zoom" title="Reset zoom" onClick={()=>patch({zoom:1})}>{Math.round(view.zoom*100)}%</button>
     <button aria-label="Zoom in" disabled={view.zoom>=2} onClick={()=>zoom(.2)}><Plus/></button>
     <b/><button aria-label="Focus mode" title="Focus mode" aria-pressed={focus} onClick={()=>focusMode(!focus)}>{focus?<Focus/>:<Expand/>}</button>
    </div>

   {!panel&&warning}
   {!panel&&player.controls}
  </main>
  <footer>
    <button className="identity" onClick={()=>navigate('Manager')}><Portrait/><span>Rowan<small>Studio manager</small></span></button>
    {current?!panel&&<ConversationComposer compact action={action} project={current} chat={chat} parent={source} mic={mic} player={player} inspect={inspectChat}/>:<button className="primary" onClick={()=>open('Projects')}>Add a project to start chatting</button>}
    <button className="demo" onClick={()=>open('Projects')}><span>{current?.name??'Add project'}<small>{current?teamName:'Choose a folder'}</small></span></button>
  </footer>
  <dialog className={panel==='Manager'&&chat?'chat-open':undefined} ref={dialog} aria-label={employee?.name??panel??'Office'} onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}>
   <section className="sheet"><div className="title">
     {panel==='Manager'&&chat?<><button onClick={()=>chatHome(false)}><ChevronLeft/>Chats</button>
       <button onClick={()=>chatHome(true)}><SquarePen/>New chat</button></>:<h1>{employee?.name??panel}</h1>}
     <button aria-label="Close" onClick={close}><X/></button>
   </div>
   {warning}
   {box.enabled&&returnInbox&&panel!=='Action Inbox'&&<button className="back" onClick={()=>{goingBack(false);setTrail([]);open('Action Inbox')}}>← Return to Action Inbox</button>}
   {previous&&!(panel==='Manager'&&task?.id===previous.id)&&<button className="back" onClick={()=>{setTrail(old=>old.slice(0,-1));void inspect(previous)}}>← Return to previous task</button>}
   {panel==='Plugins'&&<>
     <button className="back" onClick={()=>open('Settings')}>← Settings</button>
     {list}
   </>}
   {panel&&['Action Inbox','Pixel Art Studio','Artwork production','Audio production','Desk music','Staff voices','Dictation','Office ambience'].includes(panel)&&pluginPage}
   {panel==='Office setup'&&<Onboarding state={state} action={action} finish={close} plugins={detail?pluginPage:list}/>}
   {panel==='Task help'&&current&&<Talk openArt={openArt} key={current.id} mic={mic} project={current.id} player={player} startListening={false} plugins={()=>open('Plugins')} back={()=>navigate('Manager')} help={{initial:helpTask||undefined,tasks:tasks.filter(t=>!t.archived&&!t.trashed&&!t.chatId),action,inspect}}/>}
   {panel==='Manager'&&(chat&&current?<Conversation key={chat.id} chat={chat} taskId={task?.id} project={current} tasks={tasks} roles={roles} player={player} mic={mic} action={action} inspect={inspectChat} back={()=>navigate('Manager')}
       media={(type,id)=>{if(type==='art')openArt(id);else{setSoundBatch(id);open('Audio production')}}}/>:
     task?<Assignment recover={recover} audition={id=>{setSoundBatch(id);open('Audio production')}} key={task.id+'-'+task.plans.length+'-'+recheck} t={task} tasks={tasks} inspect={inspect} roles={roles} action={action} back={()=>select('')} continueChat={()=>{continueFrom(task.id);select('')}}/>:<>
      <div className="entry"><Portrait/><span>Rowan<small>{current?.name??'Studio manager'}</small></span></div>
      {source&&<div className="bubble">Continue from “{source.request.slice(0,110)}” <button onClick={()=>continueFrom('')}>Remove context</button></div>}
      {current?<>{compose}
        <ConversationHistory key={current.id} chats={chats} inspect={inspectChat} action={action}/>
      </>:<button className="primary" onClick={()=>open('Projects')}>Connect a project</button>}
      {current&&<details><summary>Classic assignment</summary>
        {classic}
        <small>Use the original workflow with an exact file list and assigned reviewers.</small>
      </details>}
      {current&&state.soundDesk&&roles.some(r=>r.department==='Audio')&&<PreviewDraft key={current.id} project={current.id} action={action} inspect={inspect} artist={roles.find(r=>r.department==='Audio')!.name}/>}
      <div className="row">
        <button onClick={()=>open('Token usage')}><ChartColumn/>Token usage</button>
        <button onClick={()=>open('person:Rowan')}>Manager instructions</button>
        {tasks.some(t=>!t.archived&&!t.trashed&&!t.chatId)&&<button onClick={()=>{selectHelp('');open('Task help')}}>Task help</button>}
      </div>
      {[...waiting,...active,...tasks.filter(t=>!t.archived&&!t.trashed&&['deferred','paused'].includes(t.status))].filter(t=>!t.chatId).map(t=><RecordButton key={t.id} task={t} select={inspect}/>)}
      <button onClick={()=>open('Tasks')}>Browse previous work</button>
   </>)}
   {panel==='Projects'&&<Projects state={state} action={action} done={()=>navigate('Manager')}/>}
   {panel==='Tasks'&&<Archive state={state} action={action} inspect={inspect} inspectChat={inspectChat}/>}
   {panel==='Progress'&&<Progress tasks={tasks} roles={roles} action={action} inspect={inspect}/>}
   {panel==='Team'&&<>
     <div className="team-buttons"><button className="primary" onClick={()=>open('Progress')}><Trophy/>{level?'Studio level '+level:'Studio progress'}</button>
     {current&&<TeamEditor key={current.id+JSON.stringify(current.team)} project={current} action={action}/>}</div>
     <h2>{teamName} · {roles.length} people</h2>
     <input value={query} placeholder="Find people, departments or specialties" onChange={e=>find(e.target.value)}/>
     <div className={roles.length>5?'roster compact':'roster'}>
       {employees.filter(r=>[r.name,r.role,r.department,...r.specialties].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(r=>
         <button className="entry" key={r.name} onClick={()=>open(('person:'+r.name) as Panel)}>
           <Portrait {...r}/><span>{r.name} · {r.role}<small>{r.department} · {r.caption}</small>{current?.models?.[r.name]&&<small>{current.models[r.name]}</small>}</span>
         </button>)}
     </div>
   </>}
   {employee&&<><button className="back" onClick={()=>navigate('Team')}>← Team</button><EmployeeDetails key={state.current+employee.name} role={employee} model={current?.models?.[employee.name]??''} project={state.current} tasks={tasks} action={action} inspect={inspect}/></>}
   {panel==='Token usage'&&<Usage state={state}/>}
   {panel==='Settings'&&<>
     <button onClick={()=>open('Plugins')}>Plugins</button>
     <button onClick={()=>open('Office setup')}>Office setup</button>
     <button onClick={()=>open('Token usage')}><ChartColumn/>Token usage</button>
     <label>Time of day<select value={view.period} onChange={e=>patch({period:e.target.value as View['period']})}>{['auto','morning','afternoon','sunset','evening','night'].map(s=><option key={s}>{s}</option>)}</select></label>
     <label>Weather<select value={view.weather} onChange={e=>patch({weather:e.target.value as View['weather']})}>{['clear','rain','snow'].map(s=><option key={s}>{s}</option>)}</select></label>
     {(['labels','motion','performance','progress'] as const).map((key,i)=><label key={key}>{['Show names','Animate studio','Performance mode','Decorations and levels'][i]}<input type="checkbox" checked={view[key]} onChange={()=>patch({[key]:!view[key]})}/></label>)}
     <label>Lamp glow<input type="range" min={0} max={1.6} step=".1" value={view.strength} onChange={e=>patch({strength:+e.target.value})}/></label>
     <small>Drag to pan and scroll to zoom. Use the filing cabinet for records or the trophy for milestones.</small>
     <details><summary>Backup and recovery</summary><p>Backups contain project profiles, settings, assignments and private history. Project files are separate.</p>
      <button disabled={state.busy} onClick={()=>action('backup').then(path=>notify('Saved '+path)).catch(()=>{})}>Create backup</button>
      <select aria-label="Backup" value={backup} onChange={e=>choose(e.target.value)}><option value="">Choose backup</option>{state.backups.map(b=><option key={b}>{b}</option>)}</select>
      <button disabled={state.busy||!backup} onClick={()=>{if(confirm('Restore this snapshot? A backup of current records will be saved first.'))action('restore',{id:backup,confirm:true}).then(()=>location.reload()).catch(()=>{})}}>Restore backup</button>
      <small>{feedback}</small>
     </details>
     <button disabled={state.busy} onClick={()=>{
       if(confirm('Stop the local office for all tabs?'))action('shutdown',{confirm:true}).then(stop).catch(()=>{})
     }}>Stop local office</button>
   </>}
   {panel&&player.controls}
   </section>
  </dialog>
 </div>
}
