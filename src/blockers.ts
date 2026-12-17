import type {Task} from './domain.ts'

function excerpt(text:string){
 const clean=text.replace(/[*#`]+/g,'').replace(/\s+/g,' ').trim()
 return clean.length>240?clean.slice(0,237)+'…':clean
}

// Derive advice from the latest failure only. A later failure can supersede a
// previous report even when the implementation and its saved diff are unchanged.
export function savedQA(t:Task){
 if(!t.patch)return
 const entry=t.log.findLast(e=>e.by==='Unity QA'||e.by==='Director'&&/^(Approved plan |Requested changes · )/.test(e.text))
 return entry?.by==='Unity QA'&&entry.text.startsWith('Unity Edit Mode · ')?entry:undefined
}
export function playNotes(t:Task){
 const start=t.log.findLastIndex(e=>e.by==='Director'&&/^(Approved plan |Requested changes · )/.test(e.text))
 return t.log.slice(start+1).filter(e=>e.by==='Verification evidence').map(e=>e.text).filter(value=>!t.log.some(e=>outstanding(e.text).join('\n')===value)).slice(-3)
}
export function reviewReady(t:Task){
 const used=t.log.findLast(e=>['Unity QA','Verification evidence','Saved review'].includes(e.by))
 return used?.by!=='Saved review'&&t.status==='blocked'&&!!savedQA(t)?.text.includes('Project checks passed.')&&!!playNotes(t).length&&!!blocker(t)?.unity
}
export function playtest(t:Task){
 const qa=savedQA(t)
 return t.status==='blocked'&&!!qa?.text.includes('Project checks passed.')&&
   !!blocker(t)?.unity&&!/confirmed (?:bug|defect) found|tests? failed|regression failed/i.test(t.summary??'')&&
   !t.log.slice(t.log.indexOf(qa)+1).some(e=>e.by==='Verification evidence')
}
export function displayStatus(t:Task):string{
 if(t.recovery?.code==='art'||(!t.recovery&&!t.art&&t.status==='draft'&&t.plans?.at(-1)?.files?.some(f=>/\.png$/i.test(f))))return 'Waiting for artwork'
 if(t.recovery?.code==='writer-scope')return 'Permission needed'
 if(t.recovery?.code==='writer-evidence')return 'Waiting for guidance'
 if(t.recovery?.code==='dependency')return 'Waiting for another assignment'
 if(t.recovery&&t.status==='draft')return 'Needs your attention'
 if(t.status==='implemented'||t.status==='decision')return 'Ready for your approval'
 if(t.status==='draft')return 'Waiting for your approval'
 if(t.status==='paused')return 'Ready to resume'
 if(t.status==='working'&&t.log.findLast(e=>e.by==='Director')?.text.startsWith('Requested changes'))return 'Changes requested'
 if(t.status!=='blocked')return t.status
 if(artImportReview(t))return 'Check Unity import'
 if(t.canRestoreReview)return 'Saved review available'
 if(reviewReady(t))return 'Playtest received'
 if(playtest(t))return 'Ready to playtest'
 const issue=blocker(t)
 if(issue?.unity)return 'Waiting for Unity'
 if(issue?.title==='Another assignment is running')return 'Waiting for another assignment'
 return 'Needs your attention'
}

// Chat, screenshots and new observations are not task verdicts.
export function failureReason(t:Task){
 if(t.recovery?.detail)return t.recovery.detail
 const event=t.log.findLast(e=>!e.frame&&!['Rowan help','Unity QA','Verification evidence','Playtest','System','Earlier diff','Director','Saved review'].includes(e.by))
 return event?.text||t.summary||''
}

export function artImportReview(t:Task){
 return !!(t.art&&t.patch&&!t.summary&&!t.canRestoreReview&&/^Unity artwork changed\. Review Assets\/PinewaterArt\/PW_[a-f0-9-]+\.png\.meta$/.test(failureReason(t)))
}

export function blocker(t:Task){
 if(t.recovery?.code==='dependency')return {...t.recovery,unity:false}
 if(t.status!=='blocked')return
 const reason=failureReason(t)
 const report=!!t.summary&&reason===t.summary
 const detail=/specialist requested a scope decision/i.test(reason)?t.log.findLast(e=>!e.frame&&!['Office','Rowan help','Unity QA','System','Director'].includes(e.by))?.text||reason:reason
 const card=(title:string,why:string,next:string,unity=false)=>({title,why,next,unity})
 if(artImportReview(t))return card('Check Unity artwork import','Unity rewrote a sprite settings file after the artwork was saved. The implementation is still on disk.','Open Manager to verify the images and settings. If they match, continue review without generating new images or a new plan.')
 if(t.canRestoreReview)return card('Saved review available','The revision stopped before it replaced the earlier edits.','In Manager, choose Return to saved review. Pinewater checks the files first. This uses no Codex tokens.')
 if(/^(revision stopped|the writer returned no changes)/i.test(reason)&&t.patch&&!/Unity verification|Play Mode/i.test(reason))
   return card('No new changes applied','Your earlier work is ready for a decision. The latest request did not change it.',t.audio?'Choose New sound previews for new clips or Request code changes for existing clips.':'Review the saved work and approve it if satisfied, or describe the remaining change.')
 if(/another writer|wait for (?:the current|active|other project)|already (?:running|working)/i.test(reason))
   return card('Another assignment is running','An active task is using the same workspace.','Open Manager and check the active assignment. Return here after it finishes.')
 if(/enable audio production|install .*audio|missing .*model|model .*unavailable|download .*model|install .*ffmpeg|no audio designer/i.test(reason))
   return card('Audio setup needed','The selected audio workflow needs a plugin, model or designer.','Open Settings → Plugins → Audio production and check the required tools. Check Team for an audio designer.')
 if(/approved wav|audio approval changed|unity destination already|audio asset|metadata.*changed/i.test(reason))
   return card('Check the approved sounds','A sound or its destination no longer matches the approved batch.','Compare the attached sounds with the private export in Audio production. Keep existing files until you know why they differ.')
 if(t.audio&&!t.patch&&/specialist requested a scope decision|stopped before applying edits|did not return a valid implementation decision/i.test(reason))
   return card('Audio integration stopped before apply','The writer did not clear the handoff. Approved sounds stay attached. Unity testing comes after the code and audio are installed.','Check the writer’s report for any scope changes. If the plan still covers the work, choose Approve and start work in Manager to retry the writer. Retry planning asks Rowan for a different plan.')
 if(/runtime acceptance incomplete|unity verification.{0,30}blocked|unity (?:mcp|gateway|editor|bridge)[^\n.]{0,80}(unavailable|not available|disconnected|not connected|not running|inaccessible)|(?:missing|pending|awaiting|needs?|requires?) unity (?:verification|checks|testing|handoff)|(?:play|edit) mode[^.\n]{0,80}(unverified|not run|not executed)/i.test(detail)){
   const offline=/unity (?:mcp|gateway|editor|bridge)[^\n.]{0,80}(unavailable|not available|disconnected|not connected|not running|inaccessible)/i.test(detail)
   return card('Unity verification needed',offline?'The reviewers could not reach Unity during the last check. Required tests are still unverified.':'The report lists outstanding Unity checks.',
     (offline?'Open the correct project in Unity and check the connection first. ':'')+'Run your project’s checks in Unity and record the results.'+(t.patch?' Enter the results below, then retry independent checks.':' Include the results when requesting a revised plan.'),true)
 }
 if(/changed outside|changed during|since approval|staged scope|reviewed changes no longer match|protected pending/i.test(detail))
   return card('Files protected','One or more files differ from the approved version. Pinewater paused to preserve those changes.','Check the affected files in Manager. Finish any earlier assignment that owns them. Ask Rowan to identify unknown edits before retrying.')
 if(/ambiguous match|overlapping replacements|no exact match|unchanged replacement/i.test(detail))
   return card('Edit could not be matched',excerpt(detail),'Request changes and ask the writer to use unique, non-overlapping passages from the current files.')
 if(/invalid structured|full.file replacements|response capacity|exceeded 15 minutes/i.test(detail))
   return card('Response incomplete','The specialist ran out of time or returned an unreadable answer.','Check the saved work before retrying. If this repeats, ask Rowan to split the task. AI retries use tokens.')
 if(/scope expansion|scope decision|unapproved write|approved paths|protected ignored|missing prior edit/i.test(reason))
   return card('Scope decision needed',excerpt(detail),'Use Request changes to clarify the allowed files or narrow the task. Review the new plan before approving.')
 if(/rate limit|quota|usage limit/i.test(detail))
   return card('Usage limit reached','Codex has temporarily stopped accepting requests.','Check your account limit and wait until capacity returns. Retrying the task uses tokens.')
 if(/login|authentication|unauthorized/i.test(detail))
   return card('Sign-in required','Pinewater could not authenticate with Codex.','Open Settings → Office setup and check the Codex connection. Sign in on the host computer if prompted.')
 if(report||t.patch){
   const line=detail.split('\n').find(line=>/failed|missing|unable|could not|incomplete|unverified|not run|blocked|cannot/i.test(line))
   return card('Review needs attention',excerpt(line||detail)||'Required checks have not passed.',
    t.patch?'Check the report and saved changes. Request changes for a code issue, or add new test evidence before retrying review.':'Review the findings and use Request changes to address the missing evidence.')
 }
 return card('Assignment needs attention','The last run stopped without a confirmed result.','Open Task help and select this task. Ask Rowan to diagnose it before spending tokens on another attempt.')
}

export function outstanding(summary=''){
 const rows=summary.split('\n').filter(row=>/^\|[^|]+\|[^|]*(?:not executed|unmeasured|verification outstanding|not run)\s*\|/i.test(row))
 if(rows.length)return rows.map(row=>excerpt(row.split('|')[1]))
 const section=summary.split(/^#{1,4}\s+Outstanding (?:acceptance )?checks\s*$/im)[1]
 return section?.split(/^#/m)[0].split('\n').filter(s=>/^\s*[-*] /.test(s)).map(s=>excerpt(s.replace(/^\s*[-*] /,'')))??[]
}

export function needsResults(t:Task,notes:string){
 if(!t.patch||!blocker(t)?.unity)return false
 const normalize=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]+/g,'')
 const input=normalize(notes)
 if(!input||input===normalize(outstanding(t.summary).join('')))return true
 if(savedQA(t)&&input===normalize(savedQA(t)!.text)&&/play mode/i.test(t.summary??''))return true
 return t.log.some(e=>e.by==='Verification evidence'&&normalize(e.text)===input||
   outstanding(e.text).length>0&&normalize(outstanding(e.text).join(''))===input)
}
