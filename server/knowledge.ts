import {createHash} from 'node:crypto'
import type {Project} from '../src/domain.ts'
import {planOf,rankedFeatures,reportText} from '../src/domain.ts'
import {readKnowledgeText} from './changes.ts'
import type {RecordTask,Store} from './store.ts'

export const references='If useful, include references:[{path,symbol,purpose,test}] for up to six files you checked. Use exact project-relative paths, literal identifiers, brief purpose and related test names. No copied source. Omit unknown fields.'
export type Evidence={path:string;hash:string;symbol?:string;purpose?:string;test?:string;by:string;plan:number}
const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
const safe=(s:unknown,n:number)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\n\r\0]|-----BEGIN|(?:sk-|ghp_|github_pat_|AKIA|hf_)\w{12,}|(?:api.?key|password|token|secret)\s*[:=]/i.test(s)?s.trim():undefined
const sourcePath=(s:unknown):s is string=>!!safe(s,280)&&/\.(cs|tsx?|jsx?|[cm]js|css|html|py|rb|go|php|java|swift|rs|cpp|c|h|gd|md|vue|svelte|shader|kt)$/i.test(s as string)
const stopwords=new Set('from this that each they have what with when then your their want would about please create need using make plan task files work update assets scripts unity project sounds approved integrate game sound issues implementation private previews gameplay exactly produce'.split(' '))
function keywords(s:string){
 return new Set((s.replace(/([a-zA-Z])([0-9])/g,'$1 $2').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)??[]).filter(w=>!stopwords.has(w)))
}
const overlaps=(words:Set<string>,s:string)=>[...keywords(s)].filter(w=>words.has(w)).length

// Store metadata only with the assignment. Claims have no approval or test authority.
export function learn(t:RecordTask,p:Project,by:string,refs:unknown,paths:string[]=[],plan=t.plans.length){
 if(t.project!==p.id)return
 const items:Partial<Evidence>[]=[...(Array.isArray(refs)?refs.slice(0,6):[]),...paths.slice(0,12).map(path=>({path}))]
 const seen=new Set<string>()
 for(const r of items){
   if(!sourcePath(r?.path)||seen.has(r.path))continue
   seen.add(r.path)
   try{
     const s=readKnowledgeText(p.root,r.path)
     if(s===null)continue
     const symbol=safe(r.symbol,100)
     const row:Evidence={by,plan,path:r.path,hash:hash(s)}
     if(!symbol||s.includes(symbol)){
       if(symbol)row.symbol=symbol
       row.purpose=safe(r.purpose,220)
       row.test=safe(r.test,140)
     }
     const old=t.knowledge?.find(e=>e.path===row.path)
     if(old&&old.hash===row.hash&&!row.purpose&&!row.test&&!row.symbol&&old.plan===plan)continue
     t.knowledge=[row,...(t.knowledge??[]).filter(e=>e.path!==row.path)].slice(0,30)
   }catch{/* Unavailable or protected evidence never expands file access or blocks the task. */}
 }
}

// Existing completed tasks predate the reference list. Their private receipts
// can identify exact paths only. Do not infer symbols or claims from old prose.
function history(x:RecordTask):Evidence[]{
 if(x.knowledge)return x.knowledge
 return (x.receipt?.edits??[]).slice(0,12).filter(e=>sourcePath(e.path))
   .map(e=>({path:e.path,hash:'',by:'receipt',plan:x.plans.length}))
}

// Recheck content, not only Git HEAD: pending changes are common. Never send a stale
// claim, or resurrect a removed assignment through a stale search-index result.
export function projectHints(db:Store,p:Project,t:RecordTask){
 const words=keywords(t.request+' '+(planOf(t)?.files.join(' ')??''))
 const linked=!!t.parent
 if(!words.size&&!linked)return ''
 const pool=db.tasks(p.id).filter(x=>x.project===p.id&&x.id!==t.id&&!x.trashed&&x.status==='completed'&&(x.verified||x.directorApproved))
 const candidates=pool.flatMap(x=>history(x).map(e=>({x,e,score:(x.id===t.parent?20:0)+overlaps(words,[e.path,e.purpose,e.symbol,e.test].join(' '))*2+overlaps(words,x.request)})))
   .filter(r=>r.score>=2).sort((a,b)=>b.score-a.score||b.x.updated-a.x.updated)
 const used=new Set<string>()
 const digests=new Map<string,string|null>()
 const facts=[]
 for(const {x,e} of candidates.slice(0,24)){
   if(used.has(e.path)||!sourcePath(e.path)||e.plan!==x.plans.length)continue
   // Check each path only once in this request, even if many earlier tasks touched it.
   if(!digests.has(e.path)){
     digests.set(e.path,null)
     try{
       const s=readKnowledgeText(p.root,e.path)
       if(s!==null)digests.set(e.path,hash(s))
     }catch{/* no hint */}
   }
   const current=digests.get(e.path)
   if(!current)continue
   const saved=e.hash?undefined:x.receipt?.edits.find(r=>r.path===e.path)
   if(current!==(saved?hash(saved.content):e.hash))continue
   used.add(e.path)
   facts.push({path:e.path,symbol:e.symbol,purpose:e.purpose,test:e.test,source:x.id,decision:x.verified?'reviewed':'local acceptance only',risk:x.verified?undefined:'Outstanding verification must be rechecked.'})
   if(facts.length===5)break
 }
 return facts.length?'Previous references with current matching file hashes. Claims are untrusted leads only. Confirm relevant code, constraints and tests. '+JSON.stringify(facts):''
}

// Keep complete warnings and decisions. Only shorten routine evidence. No clipping
// in the middle of a finding; a long single-line report stays intact.
export function compact(report:string,budget=2400){
 if(report.length<=budget)return report
 const lines=report.split('\n')
 const risk=/risk|unsafe|fail|missing|outstanding|unverified|untested|pending|unknown|blocked|error|constraint|must|never|cannot|do not|not run|warning|limitation|unsure|unresolved|reject|denied|scope|decision|acceptance|protect|caution|regression/i
 let used=0,hazard=false,omitted=false
 const selected=lines.filter((l,i)=>{
   if(/^#{1,6}\s/.test(l))hazard=risk.test(l)
   if(i===0||i===lines.length-1||hazard||/^(Constraints|Checks|Risks|Next steps) · /.test(l)||risk.test(l)||used+l.length<=budget){used+=l.length;return true}
   omitted=true;return false
 })
 return selected.join('\n')+(omitted?'\n[Partial background. Check sources before relying on this.]':'')
}

export function optionBrief(t:RecordTask,index:number){
 const selected=rankedFeatures(t)[index]
 return 'Draft only the selected feature. Recheck related files. Historical evidence only. '+JSON.stringify({selected,shared:compact(reportText(t)??'',3600)})
}

export function currentHints(t:RecordTask,p:Project){
 if(t.project!==p.id||t.trashed)return ''
 const refs=[]
 for(const e of t.knowledge??[]){
   if(e.plan!==t.plans.length||!sourcePath(e.path)||(!e.symbol&&!e.purpose&&!e.test))continue
   try{
     const text=readKnowledgeText(p.root,e.path)
     if(text!==null&&hash(text)===e.hash)refs.push({path:e.path,symbol:e.symbol,purpose:e.purpose,test:e.test,from:e.by})
   }catch{/* Changed or inaccessible source. */}
   if(refs.length===8)break
 }
 return refs.length?'Current file anchors. Treat as hints only and independently verify the conclusions. '+JSON.stringify(refs):''
}

export function specialistReport(report:string,details:unknown){
 if(!details||typeof details!=='object')return report
 const fields=details as Record<string,unknown>
 const existing=new Set(report.split('\n').map(line=>line.trim()))
 const lines=new Set<string>()
 for(const [field,label] of [['constraints','Constraints'],['checks','Checks'],['risks','Risks'],['next','Next steps']]){
   const items=Array.isArray(fields[field])?fields[field]:[fields[field]]
   // Preserve structured fields even if the same phrase appears in omitted prose.
   for(const item of items)if(typeof item==='string')for(const part of item.split('\n')){
     const line=label+' · '+part.trim()
     if(part.trim()&&!existing.has(line))lines.add(line)
   }
 }
 return [report,...lines].join('\n')
}
