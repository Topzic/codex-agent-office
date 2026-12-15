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
export const displayStatus=(t:Task)=>t.status==='implemented'||t.status==='decision'?'Ready for your approval':reviewReady(t)?'Playtest received':playtest(t)?'Ready to playtest':t.status

export function blocker(t:Task){
 if(t.status!=='blocked')return
 const last=t.log.findLast(e=>!e.frame&&e.by!=='Unity QA')
 const reason=last?.text||t.summary||''
 const report=!!t.summary&&reason===t.summary
 const detail=/specialist requested a scope decision/i.test(reason)?t.log.at(-2)?.text||reason:reason
 const card=(title:string,why:string,next:string,unity=false)=>({title,why,next,unity})
 if(t.audio&&!t.patch&&/specialist requested a scope decision|stopped before applying edits|did not return a valid implementation decision/i.test(reason))
   return card('Audio integration stopped before apply','The writer did not clear the handoff. Approved sounds stay attached. Unity testing comes after the code and audio are installed.','Check the writer’s report for any scope changes. If the plan still covers the work, choose Approve and start work below to retry the writer. Retry planning asks Rowan for a different plan.')
 if(/runtime acceptance incomplete|unity verification.{0,30}blocked|unity (?:mcp|gateway|editor|bridge)[^\n.]{0,80}(unavailable|not available|disconnected|not connected|not running|inaccessible)|(?:missing|pending|awaiting|needs?|requires?) unity (?:verification|checks|testing|handoff)|(?:play|edit) mode[^.\n]{0,80}(unverified|not run|not executed)/i.test(detail)){
   const offline=/unity (?:mcp|gateway|editor|bridge)[^\n.]{0,80}(unavailable|not available|disconnected|not connected|not running|inaccessible)/i.test(detail)
   return card('Unity verification needed',offline?'The reviewers could not reach Unity during the last check. Required tests are still unverified.':'The report lists outstanding Unity checks.',
     'Run your project’s checks in Unity and record the results.'+(t.patch?' Enter the results below, then retry independent checks.':' Include the results when requesting a revised plan.'),true)
 }
 if(/changed outside|changed during|since approval|staged scope|reviewed changes no longer match|protected pending/i.test(detail))
   return card('Files changed',excerpt(detail),'Compare the current files with the approved scope. Preserve unrelated edits and resolve conflicts before requesting a revised plan.')
 if(/ambiguous match|overlapping replacements|no exact match|unchanged replacement/i.test(detail))
   return card('Edit could not be matched',excerpt(detail),'Request changes and ask the writer to use unique, non-overlapping passages from the current files.')
 if(/invalid structured|full.file replacements|response capacity|exceeded 15 minutes/i.test(detail))
   return card('Response incomplete',excerpt(detail),'Ask Rowan to split the work into smaller changes and use targeted edits. Review the revised scope before approving.')
 if(/scope expansion|scope decision|unapproved write|approved paths|protected ignored|missing prior edit/i.test(reason))
   return card('Scope decision needed',excerpt(detail),'Use Request changes to clarify the allowed files or narrow the task. Review the new plan before approving.')
 if(/rate limit|quota|usage limit/i.test(detail))
   return card('Usage limit reached',excerpt(detail),'Check the account limit and wait until capacity is available before retrying.')
 if(/login|authentication|unauthorized/i.test(detail))
   return card('Sign-in required',excerpt(detail),'Check the Codex sign-in on the computer running Pinewater, then retry.')
 if(report||t.patch){
   const line=detail.split('\n').find(line=>/failed|missing|unable|could not|incomplete|unverified|not run|blocked|cannot/i.test(line))
   return card('Review needs attention',excerpt(line||detail)||'Required checks have not passed.',
    t.patch?'Check the report and saved changes. Request changes for a code issue, or add new test evidence before retrying review.':'Review the findings and use Request changes to address the missing evidence.')
 }
 return card('Assignment stopped',excerpt(detail)||'The last run did not finish.','Read the latest entry in the run log. Fix the reported issue before retrying or ask Rowan to revise the plan.')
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
