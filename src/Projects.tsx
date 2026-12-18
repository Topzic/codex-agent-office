import {rolesFor} from './roles'
import {Markdown,MarkdownEditor} from './Markdown'
import {Blocker} from './Blocker'
import {useEffect,useState} from 'react'
import {diffLines} from 'diff'
import {ChevronRight,FolderPlus} from 'lucide-react'
import type {Action} from './client'
import type {Snapshot,Task} from './domain'
import type {Role} from './roles'
import {RecordButton} from './Manager'
import {sheetPath,wardrobe} from './wardrobe'
import {asset} from './asset'

export function Portrait({name='Rowan',avatar,color}:{name?:string;avatar?:string;color?:number}){
 const {rig,poses}=wardrobe(avatar??(rolesFor('game').some(r=>r.name===name)?name:'Rowan'))
 return <span className={'portrait'+(rig==='theo'?' ochre':'')} style={color?{backgroundColor:'#'+color.toString(16).padStart(6,'0')}:undefined}>
   <img alt="" src={asset(sheetPath(poses))}/>
 </span>
}

function Readme({id,action}:{id:string;action:Action}){
 const [body,set]=useState<string>()
 return <details onToggle={e=>{
   if(e.currentTarget.open)action('readme',{project:id}).then(set).catch(()=>set('Could not read the project README.'))
 }}><summary>README.md</summary>
   <Markdown source text={body===undefined?'Loading…':body||'No README content in this project folder.'}/>
 </details>
}

export function Projects({state,action,done}:{state:Snapshot;action:Action;done:()=>void}){
 const [path,setPath]=useState('')
 const [preference,choose]=useState('general')
 const root=path.trim().replace(/^"|"$/g,'')
 const preset=preference
 const [profile,preview]=useState<string>()
 const [result,show]=useState('')
 const [busy,setBusy]=useState(false)
 const current=state.projects.find(p=>p.id===state.current)
 async function apply(op:string,payload:Record<string,unknown>){
   setBusy(true)
   try{
     const res=await action(op,payload)
     if(op==='profile')preview(res)
     else if(op==='regenerate'){preview(undefined);show(res.length?'Manual guides preserved. Review AGENTS.md.proposed for '+res.join(', '):'Team guides refreshed.')}
     else done()
   }catch{/* error shown by office */}finally{setBusy(false)}
 }
 return <>
   {state.projects.map(p=><button key={p.id} disabled={busy||p===current} className="entry" onClick={()=>apply('switch',{id:p.id})}>
    <span>{p.name}{p===current?' · Current':''}<small>{p.root}</small></span><ChevronRight/></button>)}
   {current&&<Readme key={current.id} id={current.id} action={action}/>}
   {current&&<details><summary>Project profile and instructions</summary>
     <pre>{current.profile}</pre>
     <button onClick={()=>apply('profile',{project:current.id})}>Compare current files</button>
     {profile!==undefined&&<>
       <pre>{profile===current.profile?'No project profile changes.':diffLines(current.profile,profile).map((chunk,i)=><span key={i} style={{color:chunk.added?'#91edb0':chunk.removed?'#ffc5a8':''}}>{chunk.value}</span>)}</pre>
       <button className="primary" onClick={()=>apply('regenerate',{project:current.id,profile})}>Regenerate guides</button>
     </>}
     {result&&<p>{result}</p>}
   </details>}
   <h2>Add a project</h2>
   <p>Choose a trusted local folder. The office reads project structure and manifests to prepare a team. Agent guides stay in Office App.</p>
   <fieldset disabled={busy}>
    <input aria-label="Project folder" placeholder="Full path to project folder" value={path} onChange={e=>setPath(e.target.value)}/>
    <select aria-label="Team preset" value={preset} onChange={e=>choose(e.target.value)}>
     <option value="general">Core team · 5 people</option><option value="game">Game studio · 10 people</option>
    </select>
    <button disabled={!root} className="primary" onClick={()=>apply('add',{root,preset})}><FolderPlus/>Add project</button>
   </fieldset>
   <small>Planning sends relevant project context to Codex using your local login. Specialist work requires your approval.</small>
 </>
}

export function EmployeeDetails({role,project,tasks,action,inspect,model}:{role:Role;model:string;project:string;tasks:Task[];action:Action;inspect:(t:Task)=>void}){
 const [text,write]=useState('')
 const [saving,setSaving]=useState(false)
 const [guide,set]=useState({guide:'',notes:'',dir:'',models:[] as {id:string;label:string}[]})
 useEffect(()=>{let mounted=true
   if(project)action('guide',{name:role.name,project}).then(data=>{if(mounted){set(data);write(data.notes)}}).catch(()=>{})
   return ()=>{mounted=false}
 },[action,role,project])
 const jobs=tasks.filter(t=>t.active.includes(role.name)||t.log.some(e=>e.by===role.name)||t.plans.some(p=>p.agents.includes(role.name)))
   .sort((a,b)=>b.created-a.created||b.updated-a.updated)
 return <>
  <div className="entry"><Portrait {...role}/><span>{role.role}<small>{role.department}</small></span></div>
  {project&&guide.dir&&<label className="column">Codex model
    <select aria-label="Codex model" value={model} disabled={saving} onChange={async e=>{
      setSaving(true)
      try{await action('setModel',{name:role.name,project,model:e.target.value})}
      catch{/* The office displays the service error. */}
      finally{setSaving(false)}
    }}>
      <option value="">Automatic · Codex default</option>
      {model&&!guide.models.some(m=>m.id===model)&&<option disabled value={model}>{model} · Unavailable</option>}
      {guide.models.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
    </select>
    <small>{saving?'Saving…':guide.models.length?'Applies to '+role.name+' in this project. Changes save automatically.':'Open Codex and refresh the office to load available models.'}</small>
  </label>}
  {tasks.filter(t=>!t.trashed&&(t.status==='blocked'||t.recovery?.code==='dependency')&&(role.name==='Rowan'||t.plans.at(-1)?.agents.includes(role.name))).map(t=><Blocker key={t.id} task={t} inspect={inspect}/>)}
  <p style={{whiteSpace:'pre-line'}}>{role.description}</p>
  {guide.guide&&<details><summary>Role instructions</summary>
   <small>{guide.dir} / {role.name} / AGENTS.md</small>
   <Markdown source text={guide.guide}/>
   <MarkdownEditor label="Director notes" rows={5} value={text} update={write}/>
   <button disabled={guide.notes===text} onClick={async()=>{
     try{
       await action('notes',{name:role.name,project,notes:text})
       set(await action('guide',{name:role.name,project}))
     }catch{/* Office shows the service error. */}
   }}>Save notes</button>
  </details>}
  <h2>Assignments</h2>
  {!jobs.length&&<small>No assignments yet.</small>}
  {jobs.map(t=><RecordButton key={t.id} task={t} select={inspect}/>)}
 </>
}
