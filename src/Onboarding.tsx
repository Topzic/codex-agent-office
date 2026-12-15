import {useEffect,useRef,useState,type ReactNode} from 'react'
import type {Snapshot} from './domain'
import type {Action} from './client'
import {Projects} from './Projects'
import {TeamEditor} from './TeamEditor'
import {teamFor} from './roles'
import './onboarding.css'

const steps=['Connect Codex','Choose a project','Build your team','Choose plugins']
type Props={state:Snapshot;action:Action;finish:()=>void;plugins:ReactNode}

export default function Onboarding({state,action,finish,plugins}:Props){
 const [step,go]=useState(0)
 const [result,set]=useState<{signedIn:boolean;verified:boolean;tested:boolean}>()
 const [busy,wait]=useState(false)
 const start=useRef<HTMLElement>(null)
 const project=state.projects.find(p=>p.id===state.current)
 useEffect(()=>{start.current?.closest('dialog')?.scrollTo(0,0)},[step])
 async function check(test:boolean){
   wait(true)
   try{set({...await action('connection',{test}),tested:test})}
   catch{set(undefined)}
   finally{wait(false)}
 }
 return <section className="onboarding" ref={start} aria-label="Office setup">
   <div className="setup-track" aria-hidden>{steps.map((s,i)=><span key={s} className={i<=step?'filled':''}/>)}</div>
   <small>Step {step+1} of {steps.length}</small>
   <h2 aria-live="polite">{steps[step]}</h2>
   {step===0&&<>
     <p>Rowan uses the Codex account on your office computer. Check the local sign-in without sending a prompt.</p>
     <button disabled={busy} onClick={()=>check(false)}>Check sign-in</button>
     <div aria-live="polite">{busy?'Checking Codex…':result&&(
       !result.signedIn?'Sign in on the office computer, then check again.':
       result.verified?'Connected. Codex replied to the test.':
       result.tested?'Signed in, but no valid reply arrived. Check your connection and Codex usage limits.':
       'Signed in. Live response not tested.'
     )}</div>
     <details open={result?.signedIn===false}>
       <summary>How to sign in</summary>
       <p>Open PowerShell in the office app folder on your PC. Run this command and complete sign-in in your browser.</p>
       <code>.\\node_modules\\.bin\\codex.cmd login</code>
       <small>Return here and choose Check sign-in. Never paste passwords or access tokens into the office.</small>
     </details>
     {result?.signedIn&&!result.verified&&<>
       <small>Optional test · Sends one short request in an empty temporary folder. Uses Codex tokens. No project is attached.</small>
       <button disabled={busy||state.busy} onClick={()=>check(true)}>Send test to Codex</button>
       {state.busy&&<small>Available when active work finishes.</small>}
     </>}
   </>}
   {step===1&&<Projects state={state} action={action} done={()=>go(2)}/>}
   {step===2&&(project?<><strong>{project.name}</strong>
     <p>{teamFor(project).map(r=>r.name).join(' · ')}</p>
     <TeamEditor key={project.id+JSON.stringify(project.team)} project={project} action={action}/>
     <small>Save your edits before continuing. Later, open Team and select a person to change their Codex model.</small>
   </>:<button onClick={()=>go(1)}>Choose a project first</button>)}
   {step===3&&<><p>Optional. Enable what you want now or return to Settings → Plugins later. Audio production is saved per project. Other switches apply to this browser.</p>{plugins}</>}
   <div className="setup-actions">
     {step>0&&<button onClick={()=>go(step-1)}>Back</button>}
     {step<3?<button className="primary" disabled={busy} onClick={()=>go(step+1)}>{step===1&&!project?'Skip project':step===2&&!project?'Skip team':'Continue'}</button>
       :<button className="primary" onClick={finish}>Finish setup</button>}
   </div>
   {step<3&&<button disabled={busy} onClick={finish}>Skip setup for now</button>}
 </section>
}
