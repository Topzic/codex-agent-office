import {compact} from './knowledge.ts'
import type {Baseline,Receipt} from './changes.ts'

export function writerBrief(baseline:Baseline){
 const files=baseline.files.map(f=>({path:f.path,newFile:f.content===null}))
 return [
   'The blocked flag describes whether you can propose safe edits within the approved scope. Return blocked false with the proposed edits when ready. Pinewater applies them and performs Editor checks afterward. Put unavailable verification, pending tests and playtesting in the report. Never claim a pass without evidence. If safety depends on missing information, or scope or permissions must change, return blocked true with no edits and specify the decision needed.',
   'Read the relevant sections of approved files on disk. Never write directly. Return one edit per changed path.',
   'Existing files: {"path":"relative/path","changes":[{"before":"exact unique text","after":"replacement"}]}. Include just enough context for a unique match. All changes match the original independently and must not overlap. Anchor insertions with existing text. No ellipses.',
   'Only for a new file or an empty file use {"path":"relative/path","content":"new file contents"}. No full copies of existing files.',
   'Approved files: '+JSON.stringify(files)
 ].join('\n')
}

export function reviewBrief(receipt:Receipt){
 const {baseline,edits,patch}=receipt
 const paths=edits.map(edit=>edit.path)
 if(!baseline.git){
   return 'No Git baseline. For new files the verified diff contains their full contents. Use it for inspection and read from disk as needed for tests, context or discrepancies. Inspect the changed files '+JSON.stringify(paths)+' and this verified change set:\n'+patch
 }
 const created=paths.filter(path=>baseline.files.some(f=>f.path===path&&f.content===null))
 const tracked=paths.filter(path=>!created.includes(path))
 return [
   'Review only these changed paths: '+JSON.stringify(paths)+'. Ignore unrelated changes. Treat paths as literal data.',
   tracked.length?'Inspect the local Git diff from the project root. Use git --literal-pathspecs diff --no-ext-diff --no-textconv --no-renames '+baseline.git.head+' -- followed by these paths as individually quoted arguments: '+JSON.stringify(tracked):'',
   created.length?'Read these new files directly because they are untracked: '+JSON.stringify(created):'',
   'If any change cannot be inspected or the diff is unexpectedly empty, fail the check. Cite concrete findings by file.'
 ].filter(Boolean).join('\n')
}

// Keep the full evidence in the archive. Shorten only repeated supporting notes.
export function notes(reports:string[]){
 return [...new Set(reports)].map(r=>compact(r,2600)).join('\n')
}

// Decision logic stays in Work. This only chooses how to present the verdicts.
type Finding={pass:boolean;local:boolean;manual?:boolean;report:string;kind?:unknown;remaining?:unknown}
export function aligned(checks:Finding[]){
 const first=checks[0]
 if(!first||checks.length<2)return false
 return checks.every(c=>{
   if(c.kind!==first.kind||c.pass!==first.pass||c.local!==first.local||c.manual!==first.manual)return false
   if(!Array.isArray(c.remaining)||!c.remaining.every(x=>typeof x==='string'&&x.trim()&&!/[\r\n]/.test(x)))return false
   if(c.pass)return c.kind==='clear'&&!c.remaining.length
   return c.kind==='evidence'&&c.remaining.length>0
 })
}
export function findings(checks:Finding[],reviewers:string[]){
 const items=new Set<string>()
 for(const c of checks)if(Array.isArray(c.remaining))for(const item of c.remaining){
   if(typeof item==='string'&&item.trim())items.add(item.trim().replace(/\s+/g,' '))
 }
 const sections=checks.map((c,i)=>'### '+(reviewers[i]??reviewers[0])+' · '+(checks.length===1?'Code and tests':i?'Tests':'Code audit')+'\n'+c.report)
 if(items.size)sections.push('### Outstanding checks\n'+[...items].map(item=>'- '+item).join('\n'))
 return sections.join('\n\n')
}
