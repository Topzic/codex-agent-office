import {displayStatus} from './blockers'
import {request} from './client'
import {useEffect,useMemo,useState} from 'react'
import type {Snapshot,Task} from './domain'
import {commandStats,groups,reviewActivity,since,totals,turns,usageRecords,type Turn} from './tokenStats'
import {benchmarkData} from './benchmarkData'
import {Portrait} from './Projects'
import './usage.css'

const fmt=(n:number)=>n.toLocaleString('en-US')
const tabs={employee:'People',task:'Assignments',day:'Daily',phase:'Pipeline'} as const
type Tab=keyof typeof tabs
const count=(n:number)=>fmt(n)+(n===1?' turn':' turns')

export default function Usage({state}:{state:Snapshot}){
 const [project,setProject]=useState(state.current)
 const [days,setDays]=useState(0)
 const [tab,setTab]=useState<Tab>('employee')
 const [task,setTask]=useState('')
 const records=useMemo(()=>usageRecords(state),[state])
 const all=useMemo(()=>turns(records),[records])
 const start=since(days)
 const projects=state.projects
 const available=new Set(all.map(r=>r.task.id))
 const tasks=records.filter(t=>(!project||t.project===project)&&(available.has(t.id)||state.tasks.includes(t)))
 const rows=all.filter(r=>(!project||project===r.task.project)&&(!task||task===r.task.id)&&r.at>=start)
 const stats=totals(rows)
 const list=groups(rows,tab)
 const peak=Math.max(1,...list.map(group=>group.total))
 const people=new Set(rows.map(r=>r.employee)).size
 const selected=tasks.find(t=>t.id===task)
 const scope=projects.find(p=>p.id===(selected?.project||project))?.name||'All projects'
 const outputOnly=!stats.inputs&&stats.outputs===stats.count
 return <div className="usage">
   <AccountLimits/>
   <div className="usage-filters">
     <select aria-label="Usage project" value={project} onChange={e=>{setProject(e.target.value);setTask('')}}>
       <option value="">All projects</option>
       {projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
     </select>
     <select aria-label="Usage period" value={days} onChange={e=>setDays(Number(e.target.value))}>
       <option value={0}>All time</option><option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
     </select>
     <select aria-label="Usage assignment" value={task} onChange={e=>setTask(e.target.value)}>
       <option value="">All assignments</option>
       {tasks.map(t=><option key={t.id} value={t.id}>{!project&&projects.find(p=>p.id===t.project)?.name+' · '}{new Date(t.created).toLocaleDateString()} · {displayStatus(t)} · {t.request.slice(0,100)}</option>)}
     </select>
   </div>
   <small>{scope} · {selected?'One assignment · '+selected.request.slice(0,100):'All assignments'}</small>
   <div className="usage-tabs">{(Object.keys(tabs) as Tab[]).map(k=><button key={k} aria-pressed={k===tab} onClick={()=>setTab(k)}>{tabs[k]}</button>)}</div>
   {tab==='phase'&&<Pipeline rows={rows} tasks={tasks.filter(t=>!task||t.id===task)} start={start}/>}
   {!rows.length?<p>No token counts recorded for this selection. Counts appear after a Codex turn finishes.</p>:<>
     <div className="usage-overview">
       <small>{outputOnly?'Recorded output':stats.partial?'Known tokens':'Total tokens'}</small>
       <strong>{fmt(stats.total)}</strong>
       <small>{count(stats.count)} · {people} {people===1?'person':'people'}</small>
       <div className="usage-bar" aria-hidden><i style={{width:100*stats.input/(stats.total||1)+'%'}}/><b style={{width:100*stats.output/(stats.total||1)+'%'}}/></div>
       <div className="usage-metrics">
         <span>Input<strong>{stats.inputs?fmt(stats.input):'—'}</strong></span>
         <span>Output<strong>{stats.outputs?fmt(stats.output):'—'}</strong></span>
         <span>Cached input<strong>{stats.caches?fmt(stats.cached):'—'}</strong></span>
         <span>Uncached input<strong>{stats.pairs?fmt(stats.uncached):'—'}</strong></span>
       </div>
     </div>
     <small>{outputOnly?'These records contain output only. Input and total usage are unknown.':<>
       {stats.partial>0&&<>Incomplete counts · Input on {stats.inputs} of {stats.count} turns, output on {stats.outputs} of {stats.count}. Missing counts are excluded. </>}
       Cached input is part of input. {stats.caches<stats.count&&<>Cached counts available for {stats.caches} of {stats.count} turns. </>}
       {stats.pairs<stats.count&&<>Uncached input requires both counts. Coverage · {stats.pairs} of {stats.count} turns.</>}
     </>}</small>

     <div key={tab+project+days+task}>
       {list.map(group=><details key={group.id}>
         <summary>
           {tab==='employee'&&<Portrait name={projects.find(p=>p.id===project)?.team?.custom?.find(r=>r.name===group.id)?.avatar??group.id}/>}
           <span>{tab==='task'?group.entries[0].task.request.slice(0,110):group.id}
             <small>{count(group.count)}{tab==='task'?' · '+displayStatus(group.entries[0].task):''}</small>
             {tab!=='day'&&tokenLine(group)}
             <span className="usage-bar"><i style={{width:group.input*100/peak+'%'}}/><b style={{width:group.output*100/peak+'%'}}/></span>
           </span>
           <strong>{fmt(group.total)}</strong>
         </summary>
         {group.entries.slice().sort((a,b)=>b.at-a.at).map((r,i)=><div className="usage-detail" key={i}>
           <small>{new Date(r.at).toLocaleString()} · {r.employee}{r.phase&&' · '+r.phase}{r.metrics?.attempt?' · Attempt '+r.metrics.attempt:''}</small>
           {r.metrics?.commands!=null&&<small>{r.metrics.commands} commands · {r.metrics.duplicateCommands??0} repeated · {r.metrics.failedCommands??0} nonzero exits</small>}
           {r.metrics?.promptChars!=null&&<small>{fmt(r.metrics.promptChars)} prompt characters{r.metrics.toolChars!=null?' · '+fmt(r.metrics.toolChars)+' tool output characters':''}</small>}
           {r.task.request.slice(0,140)}
           <small>{r.input==null?'—':fmt(r.input)} in · {r.output==null?'—':fmt(r.output)} out{r.cached!=null?' · '+fmt(r.cached)+' cached':''}{r.cached!=null&&r.input!=null&&r.cached<=r.input?' · '+fmt(r.input-r.cached)+' uncached':''}</small>
         </div>)}
       </details>)}
     </div>
     <small>Based on recorded Pinewater turns, including retries. A stopped or failed run may have no usage report.</small>
   </>}
 </div>
}

type Limits={plan?:string;credits?:string;at:number;groups:{name:string;windows:{left:number;minutes:number|null;reset:number|null}[]}[]}
function duration(n:number|null){
 if(!n)return 'Usage window'
 if(n===10080)return 'Weekly'
 if(n===1440)return 'Daily'
 return n%1440===0?n/1440+' days':n%60===0?n/60+' hours':n+' min'
}
function AccountLimits(){
 const [limits,set]=useState<Limits>(),[tick,refresh]=useState(0),[busy,wait]=useState(true),[failed,fail]=useState(false)
 useEffect(()=>{
   let live=true
   wait(true);fail(false)
   request('accountLimits').then(data=>{if(live)set(data)}).catch(()=>{if(live)fail(true)}).finally(()=>{if(live)wait(false)})
   return ()=>{live=false}
 },[tick])
 return <section className="quota" aria-label="Codex account limits">
   <div><strong>Codex limits{limits?.plan?' · '+(limits.plan==='prolite'?'Pro Lite':limits.plan):''}</strong><button disabled={busy} onClick={()=>refresh(tick+1)}>{busy?'Checking…':'Refresh'}</button></div>
   {failed&&<small role="alert">Unable to refresh. Check your Codex sign-in and connection.{limits?' Showing the last reading.':''}</small>}
   {limits?.groups.map((g,i)=><section key={i}><strong>{g.name}</strong>{g.windows.map((w,j)=><div key={j}>
     <div><span>{duration(w.minutes)}</span><b>{w.left}% left</b></div>
     <progress aria-label={g.name+' '+duration(w.minutes)+' remaining'} value={w.left} max={100}/>
     {w.reset&&<small>{w.reset<=Date.now()?'Reset time reached. Refresh to check.':'Resets '+new Date(w.reset).toLocaleString()}</small>}
   </div>)}</section>)}
   {limits&&!limits.groups.length&&<small>No percentage limits reported for this sign-in.</small>}
   {limits?.credits!==undefined&&<span>Credit balance · {limits.credits}</span>}
   {limits&&<small>As of {new Date(limits.at).toLocaleString()} · Account-wide. Project filters apply only to the recorded usage below. Only limits reported by Codex are shown.</small>}
 </section>
}

function Pipeline({rows,tasks,start}:{rows:Turn[];tasks:Task[];start:number}){
 const counts=commandStats(rows),events=reviewActivity(tasks,start)
 const reused=events.filter(e=>e.reused).length
 return <section className="pipeline" aria-label="Pipeline activity">
   <div><strong>Review checkpoints</strong>
     <small>{reused} reused · {events.length-reused} full reviews recorded</small>
     {!!events.length&&<details><summary>Why reviews ran or were reused</summary>
       {events.map((event,i)=><div className="usage-detail" key={i}><small>{new Date(event.at).toLocaleString()} · {event.task.request.slice(0,90)}</small>{event.text}</div>)}
     </details>}
   </div>
   <div><strong>Read-only commands</strong>
     {counts.known?<><small>{fmt(counts.commands)} commands · {fmt(counts.repeats)} repeats within a turn · {fmt(counts.failed)} nonzero exits</small>
       <small>Measured on {counts.known} of {rows.length} turns. Repeating a command can be necessary. Counts do not identify individual file reads.</small></>:<small>Command metrics appear on newly recorded turns.</small>}
   </div>
   {benchmarkData.length>0&&<details><summary>Action Inbox · Live comparison</summary>
     <small>Disposable projects, separate from your recorded usage. Combined uncached input and output. Lower usage only counts when the task succeeds.</small>
     {benchmarkData.map((sample,i)=>{
       const {name,before,after,beforeCalls,afterCalls,unit}=sample
       const delta=before?100*(after-before)/before:undefined
       return <div className="usage-detail" key={i}><strong>{name}</strong>
         <span>{fmt(before)} → {fmt(after)} {unit??'tokens'}</span>
         <small>{beforeCalls} → {afterCalls} calls{delta!=null?' · '+(delta>0?'+':'')+delta.toFixed(1)+'%':''}</small>
       </div>
     })}
     <small>One run per version and task. The earlier full build included a stopped consultation and a corrected assignment. All four outputs passed external checks. The comparison includes that retry and excludes cached input. Results vary by task.</small>
   </details>}
   <strong>Usage by stage</strong>
   <small>Stage labels come from logged turns or recognizable historical events. Missing counts are shown as —.</small>
 </section>
}

function tokenLine(t:ReturnType<typeof totals>){
 return <small>{t.inputs?fmt(t.input):'—'} in · {t.caches?fmt(t.cached):'—'} cached · {t.pairs?fmt(t.uncached):'—'} uncached · {t.outputs?fmt(t.output):'—'} out</small>
}
