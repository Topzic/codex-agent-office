import {useState} from 'react'
import {Award, BadgeCheck, BookOpen, Camera, Check, ChevronRight, Code2, LockKeyhole, Medal, Trophy} from 'lucide-react'
import {awarded, planOf, type Task} from './domain'
import {Portrait} from './Projects'
import type {Role} from './roles'
import './progress.css'

type Props = {
  tasks: Task[]
  roles: Role[]
  action: (op:string, data?:Record<string,unknown>)=>Promise<any>
  inspect: (task:Task)=>void
}

const perLevel = 300
const studioXP = 100
const personalXP = 25
// Keep progression as a projection of authoritative records. A repeated event or
// backup restore cannot grant another reward for the same completed task.
function completions(tasks:Task[]) {
  return Array.from(new Map(tasks.map(t=>[t.id,t])).values()).filter(awarded)
}
export function levelOf(tasks:Task[]):number {
  return 1+Math.floor(completions(tasks).length*studioXP/perLevel)
}

function earnedAt(t:Task) { return t.finished??t.log.at(-1)?.at??t.created }

function participants(t:Task) {
  // The final plan owns the award. Include independent reviewers who reported
  // after the latest approval, never specialists dropped from superseded plans.
  const approval=t.log.findLastIndex(e=>e.by==='Director'&&e.text.startsWith('Approved plan '))
  const contributors=t.log.slice(approval+1).map(e=>e.by)
  return new Set(['Rowan',...(planOf(t)?.agents??[]),...contributors])
}

export async function readFrame(file: File, pngOnly=false) {
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choose a PNG, JPEG or WebP screenshot.')
  const image=await createImageBitmap(file)
  try {
    const scale=Math.min(1,1440/Math.max(image.width,image.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(image.width*scale))
    canvas.height=Math.max(1,Math.round(image.height*scale))
    const ctx=canvas.getContext('2d')
    if(!ctx) throw Error('Unable to prepare the frame in this browser.')
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const png=canvas.toDataURL('image/png')
    if(png.length<1500000||pngOnly&&png.length<6000000)return png
    if(pngOnly)throw Error('Choose a smaller screenshot.')
    const compressed=canvas.toDataURL('image/webp',.86)
    if(compressed.length>=1500000)throw Error('This frame is too large. Try a smaller screenshot.')
    return compressed
  } finally { image.close() }
}

function Milestones({tasks,action,inspect}:Omit<Props,'roles'>) {
  const [chosen,setChosen]=useState('')
  const [message,notify]=useState('')
  const [saving,setSaving]=useState(false)
  const available=tasks.filter(t=>!t.image)
  const selected=available.find(t=>t.id===chosen)??available[0]
  async function upload(file:File) {
    setSaving(true)
    notify('Preparing screenshot…')
    try {
      const image=await readFrame(file)
      const result=await action('mark',{id:selected.id,image})
      notify(result?.image?'Screenshot saved.':'Could not save this screenshot.')
    } catch(e) {
      notify(e instanceof Error?e.message:'Choose a readable image.')
    } finally { setSaving(false) }
  }
  return <details>
    <summary><Camera/>Milestone gallery <small>{tasks.length-available.length} framed</small></summary>
    {!tasks.length && <p>Complete a verified assignment to frame a screenshot.</p>}
    {selected && <div className="pg-upload">
      <select disabled={saving} aria-label="Milestone" value={selected.id} onChange={e=>setChosen(e.target.value)}>
        {available.map(t=><option key={t.id} value={t.id}>{new Date(earnedAt(t)).toLocaleDateString()} · {t.request.slice(0,96)}</option>)}
      </select>
      <input aria-label="Add milestone screenshot" disabled={saving} type="file" accept="image/png,image/jpeg,image/webp"
        onChange={e=>{
          const file=e.currentTarget.files?.[0]
          e.currentTarget.value=''
          if(file) void upload(file)
        }}/>
      <small>Stored in this office. Choose a PNG, JPEG or WebP without private details.</small>
    </div>}
    {message && <p aria-live="polite">{message}</p>}
    <div className="pg-gallery">{tasks.filter(t=>t.image).map(t=>
      <button key={t.id} onClick={()=>inspect(t)}>
        <img alt="Milestone" loading="lazy" src={t.image}/>
        <span>{t.request}</span>
      </button>
    )}</div>
  </details>
}

export default function Progress({tasks,roles,action,inspect}:Props) {
  const complete=completions(tasks).sort((a,b)=>earnedAt(b)-earnedAt(a))
  const level=levelOf(complete)
  const points=complete.length*studioXP
  const credits=complete.map(participants)
  const team=roles.map(person=>({...person,total:credits.filter(names=>names.has(person.name)).length}))
    .sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name))
  const departments=[...new Set(team.map(p=>p.department))].map(name=>{
    const members=team.filter(p=>p.department===name)
    return {name,total:credits.filter(group=>members.some(p=>group.has(p.name))).length}
  }).sort((a,b)=>b.total-a.total)
  const trophies=[
    {icon:BadgeCheck,label:'First success',criterion:'Verify one assignment',won:complete.length>0},
    {icon:BookOpen,label:'Field notes',criterion:'Complete research',won:complete.some(t=>planOf(t)?.kind==='research')},
    {icon:Code2,label:'Built here',criterion:'Implement a change',won:complete.some(t=>planOf(t)?.kind==='implementation')},
    {icon:Trophy,label:'Launch day',criterion:'Tag a completion “release”',won:complete.some(t=>t.tags.some(tag=>tag.toLowerCase()==='release'))},
    {icon:Medal,label:'Ten strong',criterion:'Verify ten assignments',won:complete.length>=10},
    {icon:Award,label:'Whole studio',criterion:'Every department contributes',won:departments.length>0&&departments.every(d=>d.total>0)}
  ]
  const season=['Winter','Spring','Summer','Autumn'][Math.floor(((new Date().getMonth()+1)%12)/3)]
  const decorations=[season+' lights','Woven pine rug','Golden garland']

  return <div className="progression">
    <div className="pg-level">
      <div><h2>Studio level {level}</h2><strong>{points.toLocaleString()} XP</strong></div>
      <progress aria-label="Progress to next level" max={perLevel} value={points%perLevel}/>
      <small>{complete.length} verified · {perLevel-points%perLevel} XP to level {level+1}</small>
      <div className="pg-decoration">{decorations.map((label,i)=><span key={label} data-locked={i>=level}>
        {i<level?<Check/>:<LockKeyhole/>} {label}{i>=level?' · Lv '+(i+1):''}
      </span>)}</div>
    </div>
    <details open>
      <summary><Trophy/>Trophy cabinet <small>{trophies.filter(t=>t.won).length} / {trophies.length}</small></summary>
      <div className="pg-trophies">{trophies.map(({label,criterion,won,icon:Icon})=>
        <div key={label} data-locked={!won}><Icon/><strong>{label}</strong><small>{won?'Earned · ':''}{criterion}</small></div>
      )}</div>
    </details>
    <details>
      <summary><Medal/>Employee recognition <small>{team.filter(p=>p.total).length} contributors</small></summary>
      <p>Each verified assignment earns the studio {studioXP} XP and each contributor {personalXP} XP. Reviews count once per person.</p>
      {team.map(person=><div className="pg-row" key={person.name}>
        <Portrait name={person.name} avatar={person.avatar} color={person.color}/>
        <span>{person.name}<small>{person.role}</small></span>
        <strong>{person.total*personalXP} XP</strong>
      </div>)}
    </details>
    <details>
      <summary><Award/>Department achievements <small>{departments.filter(d=>d.total).length} / {departments.length}</small></summary>
      <p>Earn bronze at one verified assignment, silver at five and gold at ten.</p>
      {departments.map(({name,total})=><div key={name} className="pg-row">
        <span>{name}<small>{total} verified</small></span>
        <strong className={total>=10?'pg-gold':total>=5?'pg-silver':'pg-bronze'}>{total>=10?'Gold':total>=5?'Silver':total?'Bronze':'—'}</strong>
      </div>)}
    </details>
    <Milestones tasks={complete} action={action} inspect={inspect}/>
    <details>
      <summary><BookOpen/>Studio timeline <small>{complete.length} verified</small></summary>
      {!complete.length && <p>Verified work will appear here in completion order.</p>}
      {complete.map((t,i)=><button className="pg-row" key={t.id} onClick={()=>inspect(t)}>
        <span><small>{new Date(earnedAt(t)).toLocaleDateString()} · +{studioXP} XP{(complete.length-i)*studioXP%perLevel===0?' · Level '+(1+(complete.length-i)*studioXP/perLevel):''}</small>{t.request}</span>
        <ChevronRight/>
      </button>)}
    </details>
  </div>
}
