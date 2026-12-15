import {useState} from 'react'
import {rolesFor,teamFor,type TeamMode} from './roles'
import type {Project} from './domain'
import type {Action} from './client'

export function TeamEditor({project,action}:{project:Project;action:Action}){
 const [open,show]=useState(false)
 const [mode,select]=useState<TeamMode>(project.team?.mode??project.preset)
 const initial=project.team?.custom??teamFor(project)
 const [names,pick]=useState(initial.filter(r=>!r.avatar).map(r=>r.name))
 const [custom,update]=useState(initial.filter(r=>r.avatar).map(({name,role,description})=>({name,role,description})))
 const [busy,wait]=useState(false)
 const count=names.length+custom.length
 const catalog=rolesFor('game').map(r=>rolesFor(project.preset).find(p=>p.name===r.name)??r)
 if(!open)return <button onClick={()=>show(true)}>Edit team</button>
 function field(i:number,key:'name'|'role'|'description',value:string){
   update(custom.map((r,j)=>i===j?{...r,[key]:value}:r))
 }
 return <fieldset disabled={busy} className="team-editor">
   <label className="column">Team for {project.name}
     <select aria-label="Team setup" value={mode} onChange={e=>select(e.target.value as TeamMode)}>
       <option value="general">Core team · 5 people</option>
       <option value="game">Game studio · 10 people</option>
       <option value="custom">Custom team</option>
     </select>
   </label>
   {mode==='custom'?<>
     <strong>{count} of 10 seats</strong>
     <small>Keep Rowan and at least two specialists for independent review. Clear a seat to add a new person.</small>
     <div className="team-picks">{catalog.map(r=><label key={r.name}>
       <input type="checkbox" checked={names.includes(r.name)} disabled={r.name==='Rowan'||count>=10&&!names.includes(r.name)}
         onChange={e=>pick(e.target.checked?[...names,r.name]:names.filter(n=>n!==r.name))}/>
       <span>{r.name}<small>{r.role}</small></span>
     </label>)}</div>
     {custom.map((r,i)=><div className="bubble column" key={i}>
       <strong>Custom member {i+1}</strong>
       <input aria-label="Member name" placeholder="First name" maxLength={24} value={r.name} onChange={e=>field(i,'name',e.target.value)}/>
       <input aria-label="Member role" placeholder="Role, e.g. Accessibility specialist" maxLength={60} value={r.role} onChange={e=>field(i,'role',e.target.value)}/>
       <textarea aria-label="Responsibilities" placeholder="What should this person handle?" rows={3} maxLength={1500} value={r.description} onChange={e=>field(i,'description',e.target.value)}/>
       <button onClick={()=>update(custom.filter((_,j)=>i!==j))}>Remove member</button>
     </div>)}
     <button disabled={count>=10} onClick={()=>update([...custom,{name:'',role:'',description:''}])}>Add custom member</button>
   </>:<small>{rolesFor(mode).map(r=>r.name).join(' · ')}</small>}
   <small>Changes apply to this project. Select a person after saving to choose their model.</small>
   <div className="row">
     <button className="primary" disabled={mode==='custom'&&(count<3||custom.some(r=>!r.name.trim()||!r.role.trim()||!r.description.trim()))} onClick={async()=>{
       wait(true)
       try{await action('setTeam',{project:project.id,mode,names,custom});show(false)}
       catch{/* Office shows validation failures. */}finally{wait(false)}
     }}>Save team</button>
     <button onClick={()=>{select(project.team?.mode??project.preset);pick(initial.filter(r=>!r.avatar).map(r=>r.name));update(initial.filter(r=>r.avatar));show(false)}}>Cancel</button>
   </div>
 </fieldset>
}
