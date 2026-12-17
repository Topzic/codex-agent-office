import {canEditPlan,useReadiness,useReviewDraft,PlanProgress,validateFields,type Recover} from './ManagerRecovery'
import {Markdown,MarkdownEditor} from './Markdown'
import {ReviewResume} from './ReviewResume'
import {Playtest} from './Playtest'
import {readFrame} from './Progress'
import {Scene} from './Scene'
import {Blocker} from './Blocker'
import {artImportReview,blocker,needsResults,playtest,displayStatus,savedQA,reviewReady,playNotes} from './blockers'
import {useState} from 'react'
import {wantsNewAudio} from './domain'
import {writerCredit,rankedFeatures,reportText,planOf,reviewersFor,running,type Task,type Plan} from './domain'
import type {Role} from './roles'
import type {Action} from './client'

export function RecordButton({task,select}:{task:Task;select:(t:Task)=>void}){
 const issue=blocker(task)
 return <button className="entry task" onClick={()=>select(task)}><span>{task.request.slice(0,95)}<small>{new Date(task.created).toLocaleString()} · {displayStatus(task)} {task.active.join(', ')}</small>{issue&&!reviewReady(task)&&!playtest(task)&&<small style={{color:'var(--gold)'}}>{issue.title} · View next step</small>}</span></button>
}

type Thread={t:Task;tasks:Task[];action:Action;inspect:(task:Task)=>void}

export function Recommendations({t,tasks,action,inspect}:Thread){
 const [pending,setPending]=useState<number>()
 const options=rankedFeatures(t)
 if(!options.length)return null
 async function draft(option:number){
   if(pending!==undefined)return
   setPending(option)
   try{
     const child=await action('draftOption',{id:t.id,revision:t.revision,option})
     await inspect(child)
   }catch{/* shared error banner */}finally{setPending(undefined)}
 }
 return <div className="recommendations">
   <h2>Rowan’s recommendations</h2>
   <small>Draft any option to compare plans. You approve each one separately before work starts.</small>
   {options.map(({title,details},i)=>{
     const child=tasks.find(a=>a.project===t.project&&a.parent===t.id&&a.option===i)
     const plan=child&&planOf(child)
     return <article key={i}>
       <div>
         <small>{i===0?'Rowan’s pick':'Option '+(i+1)}{child&&' · '+displayStatus(child)}</small>
         <strong>{title}</strong>
         {details&&<small style={{whiteSpace:"pre-line",marginTop:5}}>{details}</small>}
       </div>
       <button className={!child&&i===0?'primary':''} disabled={pending!==undefined}
         onClick={()=>child?inspect(child):draft(i)}>{child?'View plan':pending===i?'Drafting…':'Draft plan'}</button>
       {plan&&<details>
         <summary>{plan.agents.join(', ')} · {plan.files.length} {plan.files.length===1?'file':'files'}</summary>
         <div className="record"><Markdown text={plan.body}/></div>
         {plan.files.map(path=><small key={path}>{path}</small>)}
       </details>}
     </article>
   })}
 </div>
}

export default function Assignment({t,tasks,inspect,roles,action,back,audition,recover,continueChat}:Thread&{recover:Recover;audition:(id:string)=>void;roles:Role[];back:()=>void;continueChat:()=>void}){
 const report=t.option!==undefined&&tasks.find(a=>a.id===t.parent)
 const plan=planOf(t)
 const credit=writerCredit(t)
 const {edited,edit,evidence,setEvidence,comment,write}=useReviewDraft(t)
 const latest=t.log.findLast(e=>e.frame||e.by==='Director'&&e.text.startsWith('Approved plan '))?.frame
 const [uploadError,setUploadError]=useState('')
 const [share,choose]=useState('')
 const held=t.status==='blocked'&&!!t.patch&&!!t.summary&&plan?.kind==='implementation'
 const recorded=!held&&reviewReady(t)
 const local=t.status==='implemented'||t.status==='decision'
 const ready=!held&&playtest(t)&&!recorded
 const feedbackText=(held?evidence:comment).trim()
 const soundsRequested=t.audio&&wantsNewAudio(feedbackText)
 const [commit,msg]=useState(t.request.split('\n')[0].slice(0,100))
 const [pending,wait]=useState(false)
 const [retryRevision,confirmRetry]=useState<number>()
 const importCheck=t.status==='blocked'&&artImportReview(t)
 const resume=<ReviewResume key={t.id+'-'+t.revision} task={t} pending={pending} newInput={!!(share||evidence.trim())} needsEvidence={!share&&needsResults(t,evidence)} run={(fullReview,expectedChecks)=>act('retry',{fullReview,expectedChecks,...(evidence.trim()?{evidence:evidence.trim()}:{}),...(latest&&share===latest?{frame:latest}:{})})}/>
 const changed=JSON.stringify(plan)!==JSON.stringify(edited)
 const reviewers=edited?reviewersFor(edited,roles):[]
 const canEdit=canEditPlan(t)
 const check=useReadiness(t,!changed,recover)
 const errors=validateFields(edited,reviewers,check.issue)
 const invalid=Object.keys(errors).length>0
 async function act(op:string,extra={}){
   if(pending||op==='approve'&&(check.locked||invalid)||op==='deferDocs'&&(!check.docs||changed))return
   wait(true)
   try{await action(op,{id:t.id,revision:t.revision,...extra});if(!['captureScene','uploadScene','deferDocs','declineScope'].includes(op)){write('');setEvidence('')}choose('')}
   catch{if((op==='approve'||op==='deferDocs'||op==='resolveScope'||op==='declineScope')&&check.enabled)check.recheck()}finally{wait(false)}
 }
 return <>
  <div className="row">
    {report&&<button onClick={()=>inspect(report)}>← Back to report</button>}
    <button className="back" onClick={back}>← Assignments</button>
    <button onClick={continueChat}>Continue in chat</button>
  </div>
  <div className="bubble">{t.request}</div>
  <strong className="state">{displayStatus(t)} {t.active.join(' · ')} {plan&&' · Plan '+t.plans.length}</strong>
  <PlanProgress t={t} resolve={act} tasks={tasks} check={check} recover={recover} pending={pending} deferDocs={()=>act('deferDocs',{files:check.docs})}/>
  {!check.issue&&!check.checking&&canEdit&&t.status==='blocked'&&t.log.findLast(e=>e.by==='Office')?.text.includes(' stopped before applying edits.')&&<section className="playtest">
    <strong>Writer stopped before editing</strong>
    <div>{t.log.findLast(e=>plan?.agents.includes(e.by))?.text.slice(0,900)}</div>
    <small>Restarting repeats the same assignment. Edit the plan below or have Rowan review the findings first. A new draft requires your approval.</small>
    <button disabled={pending||changed} onClick={()=>act('revise',{feedback:comment.trim()||'Recheck the blocked writer reports and correct the plan and file list to address the cause. Preserve the original objective.'})}>Revise with writer findings · uses Codex</button>
  </section>}
  {t.canRestoreReview&&<section className="playtest">
   <strong>Review your saved changes</strong>
   <small>Return to the previous implementation if it still matches the files. No edits or AI usage.</small>
   <button disabled={pending} onClick={()=>act('restoreReview')}>Return to saved review</button>
  </section>}
  {running(t.status)&&<div className="row">
    <button disabled={pending} onClick={()=>act('pause')}>Pause</button>
    <button disabled={pending} onClick={()=>act('stop')}>Stop</button>
  </div>}
  {t.productionBatch&&<button className="primary" onClick={()=>audition(t.productionBatch!)}>Listen at the sound desk</button>}
  {t.directorApproved&&<section className="playtest"><strong>✓ Task complete</strong><span>You approved this work. Files remain uncommitted.{!t.verified?' Release checks are separate.':''}</span><button onClick={back}>Back to assignments</button></section>}
  {local||held?<section className="playtest">
    <strong>{held?'Review on hold · Your decision':t.status==='implemented'?'Ready for your playtest':'Review passed'}</strong>
    {held&&<div><strong>{blocker(t)?.title}</strong>{blocker(t)?.why}<small>Saved changes · Review the open checks below. Approval completes local work only.</small></div>}
    {held&&<details><summary>Review findings and outstanding checks</summary><Markdown text={t.summary}/></details>}
    <div>Try the changes, then approve or send feedback to {plan?.agents[0]}. Approval completes this task without another review, commit or release.</div>
    {playNotes(t).length>0&&<details><summary>Saved playtest notes</summary><div>{playNotes(t).join('\n')}</div></details>}
    <label className="column">Playtest feedback<textarea rows={3} maxLength={12000} value={held?evidence:comment} onChange={e=>held?setEvidence(e.target.value):write(e.target.value)} placeholder="Optional for approval. Describe what to change for a revision."/></label>
    <div className="row">
      <button className="primary" disabled={pending} onClick={()=>{
        if(held&&!confirm('Finish locally with unresolved review checks? Your notes and the report will be saved. This does not verify, commit or release the work.'))return
        const feedback=(held?evidence:comment).trim()
        void act('finishTask',{...(feedback?{feedback}:{}),acceptOutstanding:held})
      }}>{held?'Approve and finish':'Approve'}</button>
      {t.audio&&<button className={soundsRequested?'primary':''} disabled={pending||!feedbackText} onClick={async()=>{
        wait(true)
        try{inspect(await action('soundFollowup',{id:t.id,revision:t.revision,feedback:feedbackText}))}
        catch{/* action displays errors */}finally{wait(false)}
      }}>New sound previews</button>}
      <button disabled={pending||!feedbackText} onClick={()=>act('requestFix',{feedback:feedbackText,codeOnly:true})}>{t.audio?'Request code changes':'Request changes'}</button>
    </div>
    {t.audio&&<small>New sound previews creates a separate draft for three variations using your notes. Approve the draft to render. Code changes use existing clips only.</small>}
    {held&&<>
      {resume}
      <small>Approval saves your decision without AI usage. Add feedback to request changes. Optional review uses tokens and sends your notes to the reviewers.</small>
    </>}
    <small>Changes go to {plan?.agents[0]} for editing and then back through review. Rowan will ask for a new plan approval if the scope changes.</small>
    {savedQA(t)&&<details><summary>Automated test results</summary><div style={{whiteSpace:'pre-wrap'}}>{savedQA(t)?.text}</div></details>}
  </section>:recorded?<section className="playtest">
    <strong>Your playtest is saved</strong>
    <div>Reviewers still need to clear the implementation. Your notes and test results will be attached.</div>
    <button className="primary" disabled={pending} onClick={()=>act('reviewSaved')}>Review saved results</button>
    <small>Uses review tokens. No edits, commits or publishing.</small>
  </section>:ready?<Playtest key={savedQA(t)?.at} task={t} busy={pending} later={back} send={notes=>act('retry',{evidence:notes,...(share&&latest===share?{frame:latest}:{})})}/>:check.issue||t.canRestoreReview?null:importCheck?resume:<Blocker key={t.revision} task={t} action={action}/>}
  {t.status==='blocked'&&t.patch&&blocker(t)?.unity&&<details open={!held&&!ready&&!recorded&&!local}><summary>{ready?'Screenshots and retesting':'Unity tools'}</summary><div className="column">
    <button disabled={pending} onClick={()=>act('captureScene')}>{pending?'Please wait…':'Save Unity screenshot to log'}</button>
    <label className="column">Attach a Game view screenshot<input disabled={pending} type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{
      const file=e.target.files?.[0];e.target.value='';if(!file)return
      setUploadError('')
      try{await act('uploadScene',{image:await readFrame(file,true)})}catch(err){setUploadError((err as Error).message)}
    }}/></label>{uploadError&&<small role="alert">{uploadError}</small>}</div></details>}
  {t.status==='blocked'&&t.patch&&latest&&<>
    <details><summary>Screenshot for review</summary><Scene key={latest} id={t.id} frame={latest} action={action}>
    <label className="scene-consent"><input type="checkbox" checked={share===latest} onChange={e=>choose(e.target.checked?latest:'')}/><span>Include this screenshot in the next AI test review (uses image tokens)</span></label>
    </Scene></details>
  </>}
  {(!importCheck||!!evidence)&&!held&&!local&&!recorded&&!ready&&t.status==='blocked'&&t.patch&&<label className="column">Verification results
    <textarea rows={3} maxLength={12000} placeholder="What ran, which version, results and any checks still missing…" value={evidence} onChange={e=>setEvidence(e.target.value)}/>
    <small>Retry sends these notes to the reviewers. They still need to verify the changes. Leave out secrets.</small>
  </label>}
  {!importCheck&&!held&&!local&&!recorded&&!ready&&t.status==='blocked'&&t.patch&&<small>{blocker(t)?.unity?'Add the remaining in-game results to retry. Copying the checklist won’t run tests. Retry sends results to the reviewers. It uses tokens and cannot run Unity tests.':'Check which reviews can resume below. Add notes only if the evidence changed.'} The writer’s edits stay in place.</small>}
  {!check.issue&&!t.canRestoreReview&&!held&&!recorded&&!ready&&['blocked','paused'].includes(t.status)&&<div className="column">{t.patch?(!importCheck&&resume):<button disabled={pending} onClick={()=>confirmRetry(t.revision)}>Retry planning</button>}<button onClick={()=>act('stop')}>Cancel</button></div>}
  <Recommendations t={t} tasks={tasks} inspect={inspect} action={action}/>
  {retryRevision===t.revision&&canEdit&&['blocked','paused'].includes(t.status)&&<dialog className="retry-choice" aria-labelledby="retry-title" ref={el=>{if(el&&!el.open){el.showModal();el.querySelector('button')?.focus()}}} onCancel={e=>{e.stopPropagation();confirmRetry(undefined)}} onClick={e=>{if(e.target===e.currentTarget)confirmRetry(undefined)}}>
    <div className="column">
      <h3 id="retry-title">Retry planning?</h3>
      <button className="back" onClick={()=>confirmRetry(undefined)}>Cancel</button>
      <p>Rowan will draft a new plan using additional Codex tokens.{changed?' You’ll lose unsaved edits.':''}</p>
      {plan&&!changed&&<>
        <strong>Current plan · {plan.agents.join(', ')}</strong>
        <details><summary>Review saved plan</summary><Markdown text={plan.body}/>{[...plan.files,...(t.audio?.clips.map(c=>c.path)??[])].map(path=><div key={path}>{path}</div>)}</details>
        <small>{plan.kind==='audio'?'Approval renders private previews.':plan.kind==='implementation'?'Approval starts work in the live project.':'Approval starts research.'} This uses Codex tokens and skips replanning.</small>
        <button className="primary" disabled={pending||check.locked||invalid} onClick={()=>{confirmRetry(undefined);void act('approve',{plan})}}>{plan.kind==='audio'?'Approve and produce previews':plan.kind==='implementation'?'Approve and start work':'Approve research'}</button>
      </>}
      <button disabled={pending} onClick={()=>{confirmRetry(undefined);void act('retry')}}>Retry planning</button>
    </div>
  </dialog>}
  {t.art&&<div className="bubble"><strong>{t.art.files.length} approved images · {t.patch?'Included in changes':'Attached to plan'}</strong>
    <details><summary>Image destinations and identifiers</summary><ul className="readonly-paths">{t.art.files.map(f=><li key={f.path}><b>{f.path}</b><small>GUID · {f.guid}<br/>SHA-256 · {f.hash}</small></li>)}</ul></details>
    <button disabled={pending} onClick={()=>recover(t,'art')}>View artwork</button></div>}
  {t.audio&&<div className="bubble"><strong>{t.audio.clips.length} approved sounds · {t.patch?'Included in changes':'Attached to plan'}</strong>
    <p>Pinewater adds the WAVs and their Unity metadata under Assets/PinewaterAudio (including new folder metadata) with the code. Existing files are protected.</p>
    <details><summary>Unity destinations</summary>{t.audio.clips.map(c=><div key={c.path} style={{overflowWrap:'anywhere'}}>{c.path}</div>)}</details></div>}
  {!held&&reportText(t)&&((t.audio||ready||recorded||local||t.directorApproved)?<details><summary>{t.audio&&!t.patch?'Original research':'Review report'}</summary><div className="bubble"><Markdown source text={reportText(t)}/></div></details>:<div className="bubble"><Markdown source text={reportText(t)}/></div>)}
  {canEdit&&edited?.kind==='implementation'&&tasks.some(x=>x.project===t.project&&x.directorApproved&&!x.commit&&planOf(x)?.files.some(f=>edited.files.includes(f)))&&<small>Shared files are checked against earlier approved work. Review and any later commit include matching changes in these files and associated assets. Other edits stay protected.</small>}
  {edited&&canEdit?<fieldset className="plan-fields" disabled={pending}>
    <label>Scope<select value={edited.kind} disabled={!!report||!!t.audio||!!t.art} onChange={e=>edit({...edited,combined:undefined,discovery:undefined,kind:e.target.value as Plan['kind'],files:[],count:e.target.value==='audio'?6:undefined,stable:undefined,agents:e.target.value==='audio'?roles.filter(r=>r.department==='Audio').map(r=>r.name).slice(0,1):edited.agents})}><option value="research">Research only</option><option value="implementation">Implementation</option><option value="audio">Audio production</option></select></label>
    {edited.kind==='audio'&&<>
      <label>Previews<input aria-invalid={!!errors.count} type="number" min={1} max={12} value={edited.count??''} onChange={e=>edit({...edited,count:Number(e.target.value)})}/></label>
      {errors.count&&<small className="field-error">{errors.count}</small>}
    <label>Allow local Stable Audio<input type="checkbox" checked={!!edited.stable} onChange={e=>edit({...edited,stable:e.target.checked})}/></label>
    </>}
    {edited.kind==='research'&&<label>One researcher, then Rowan
      <input type="checkbox" checked={!!edited.discovery} onChange={e=>edit({...edited,discovery:e.target.checked||undefined})}/>
    </label>}
    {errors.body&&<small className="field-error">{errors.body}</small>}
    <div className={errors.body?"invalid-body":undefined}><MarkdownEditor label="Proposed plan" rows={10} value={edited.body} update={body=>edit({...edited,body})}/></div>
    {errors.files&&<small className="field-error">{errors.files}</small>}
    {edited.kind==='implementation'&&<label className="column">Approved paths · one per line<textarea aria-invalid={!!errors.files} rows={3} value={edited.files.join('\n')} onChange={e=>edit({...edited,combined:undefined,files:e.target.value.split('\n')})}/></label>}
    {errors.agents&&<small className="field-error">{errors.agents}</small>}
    {edited.kind==='audio'?<small>{edited.agents[0]||'Add an audio designer'} · Private previews only. Listen and approve at the sound desk. No project changes.</small>:<>
    <strong>Specialists</strong>
    {edited.agents.map((name,i)=><button key={name} onClick={()=>edit({...edited,combined:undefined,agents:edited.agents.filter(a=>a!==name)})}>{name} · {roles.find(r=>r.name===name)?.role}{!i&&edited.kind==='implementation'?' · writer':''} ×</button>)}
    <select aria-invalid={!!errors.agents} aria-label="Add specialist" value="" onChange={e=>edit({...edited,combined:undefined,agents:[...edited.agents,e.target.value]})}>
      <option value="" disabled>Add a specialist…</option>
      {roles.slice(1).filter(r=>!edited.agents.includes(r.name)).map(r=><option key={r.name} value={r.name}>{r.role} · {r.name}</option>)}
    </select>
    {edited.kind==='implementation'&&<div className="bubble">
      <strong>{edited.agents[0]||'Choose a writer'} · {edited.files.filter(Boolean).length} {edited.files.filter(Boolean).length===1?'file':'files'}</strong>
      <small>Review the changes and test plan above. Approval starts work in the live project. Commit approval is separate.</small>
      {t.status==='blocked'&&!changed&&!check.locked&&<small>To retry the same plan, read it above and choose <b>Approve and start work</b>. Retry planning asks Rowan for a new plan.</small>}
    </div>}
    {edited.kind==='implementation'&&edited.agents.length===1&&<label>Combine review and testing
      <input type="checkbox" checked={!!edited.combined} onChange={e=>edit({...edited,combined:e.target.checked||undefined})}/>
    </label>}
    {edited.kind==='implementation'&&!changed&&t.log.findLast(e=>e.by==='Rowan'&&/^(One reviewer for code|Separate code and test)/.test(e.text))&&<small>Rowan’s recommendation · {t.log.findLast(e=>e.by==='Rowan'&&/^(One reviewer for code|Separate code and test)/.test(e.text))?.text}</small>}
    <small>{edited.discovery?'Choose one researcher. Rowan summarizes the findings without independent reviews or verified XP.':
      !reviewers.length?'Leave one specialist free for review.':
      edited.combined?reviewers[0]+' independently reviews the changes and runs tests in one session. Pinewater creates the summary locally, saving a separate call to Rowan.':
      'Two independent checks by '+reviewers.join(' and ')+(edited.kind==='implementation'?'. Matching reviews are summarized locally. Rowan handles exceptions.':'. Rowan delivers the report.')} {edited.kind==='implementation'?'':'Read-only research may use public web search if requested.'}</small></>}
    <div className="row">
      {changed?<button className="primary" disabled={invalid} onClick={()=>act('savePlan',{plan:{...edited,files:edited.files.map(s=>s.trim()).filter(Boolean)}})}>Save revised plan</button>:<button className="primary" disabled={check.locked||invalid} onClick={()=>act('approve',{plan})}>{edited.kind==='audio'?'Approve and produce previews':edited.kind==='implementation'?'Approve and start work':'Approve research'}</button>}
      <button disabled={changed} onClick={()=>act('defer')}>Later</button>
      <button onClick={()=>act('reject')}>Reject</button>
    </div>
  </fieldset>:plan&&<details><summary>Plan and participants</summary>{plan.combined&&<small>Combined review and testing · {reviewers[0]} · Local summary</small>}<Markdown source text={plan.body}/><pre>{'\n'+plan.agents.join(', ')+'\n'+plan.files.join('\n')}</pre></details>}
  {t.patch&&<details open={!held&&!ready&&!recorded&&!local}><summary>File changes</summary><pre className="diff">{t.patch}</pre></details>}
  {t.status==='decision'&&<fieldset disabled={pending}>
    <label className="column">Commit message<input value={commit} onChange={e=>msg(e.target.value)}/></label>
    {credit&&<div className="bubble">
      <small>Pinewater adds this credit to the commit message automatically.</small>
      <code style={{whiteSpace:"pre-wrap"}}>{credit}</code>
    </div>}
    <button className="primary" onClick={()=>{if(confirm('Commit exactly the changes shown above to this local repository?'))act('commit',{message:commit,patch:t.patch,confirm:true})}}>Approve local commit</button>

  </fieldset>}

  {(ready||recorded)&&<details><summary>Report a problem or cancel</summary><div className="column">
    <textarea value={comment} onChange={e=>write(e.target.value)} placeholder="What went wrong in the game?" aria-label="Problem description"/>
    <button disabled={pending||!comment.trim()} onClick={()=>act('revise',{feedback:comment})}>Ask Rowan for a fix plan</button>
    <button disabled={pending} onClick={()=>{if(confirm('Cancel this assignment? Existing edits will remain on disk.'))act('stop')}}>Cancel assignment</button>
  </div></details>}
  {!held&&!recorded&&!ready&&!local&&(canEdit||(t.patch&&['paused','blocked'].includes(t.status)))&&<>
    <textarea value={comment} onChange={e=>write(e.target.value)} placeholder="Ask Rowan to revise this plan…" aria-label="Request revisions"/>
    {t.patch&&<small>Revisions keep existing edits on disk. Include every changed path for combined review.</small>}
    <button disabled={pending||!comment.trim()||changed} onClick={()=>act('revise',{feedback:comment})}>Request changes</button>
    <small>Request changes asks Rowan for a new plan and uses Codex. The recovery controls above keep the current task.</small>
  </>}
  <details open={running(t.status)}><summary>Conversation and run log</summary>
    {[...t.log].reverse().map((e,i)=><div key={i} className="record"><small>{e.by} · {new Date(e.at).toLocaleString()}</small>{['System','Earlier diff','Unity QA'].includes(e.by)||e.text.startsWith('Approved plan ')?e.text:<Markdown text={e.text}/>}{e.frame&&<Scene key={e.frame} id={t.id} frame={e.frame} action={action}/>}</div>)}
  </details>
 </>
}
