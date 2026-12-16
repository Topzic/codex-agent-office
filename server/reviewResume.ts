import {unityOptions,editorContext} from './codex.ts'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import type {Project} from '../src/domain.ts'
import {planOf,reviewersFor} from '../src/domain.ts'
import {teamFor} from '../src/roles.ts'
import type {RecordTask,Store} from './store.ts'
import {checkPendingAssets,diff,reviewStamp,reviewDependencies} from './changes.ts'
import {artPolicy,instructions} from './team.ts'

type Office={db:Store}
type Check={manual?:boolean;local:boolean;pass:boolean;report:string;kind?:unknown;remaining?:unknown}
type Completed={name:string;result:Check;dependencies:string[];signature:string}
type Book={stamp:string;editor?:string;completed:Record<number,Completed>}
const hash=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
const key=(t:RecordTask)=>'review-v1:'+t.project+':'+t.id

function stamp(db:Store,t:RecordTask,p:Project,names:string[]){
 if(!t.receipt||!t.patch||t.project!==p.id)return ''
 const approved=t.log.findLastIndex(e=>e.by==='Director'&&e.text.startsWith('Approved plan '))
 if(approved<0)return ''
 const inputs=t.log.slice(approved).filter(e=>e.by==='Director'&&/^(Approved plan |Requested changes · )/.test(e.text)||
   e.by==='Unity QA'||e.by==='Verification evidence'||e.frame||e.by==='Office'&&e.text.startsWith('Screenshot selected'))
 const profiles=join(db.dir,'profiles',p.id)
 const rules=names.map(n=>instructions(profiles,n))
 // No raw source, credentials or command output enter a checkpoint.
 return hash([p,t.request,t.audio,t.plans.length,planOf(t),t.receipt,inputs,artPolicy,rules,names,reviewStamp(p.root,(t.knowledge??[]).map(e=>e.path))])
}
function describe(plan:ReturnType<typeof planOf>,names:string[]){
 return plan?.combined?[names[0]+' · code and tests']:[names[0]+' · code audit',(names[1]??names[0])+' · tests']
}

// Local sidecar only. Never infer a verdict from a summary, screenshot or old log text.
export function reviewRound(work:Office,t:RecordTask,p:Project,options:{force?:boolean;editor?:string;image?:boolean;start?:boolean;expectedChecks?:string[]}={}){
 const db=work.db,plan=planOf(t),names=plan?reviewersFor(plan,teamFor(p)):[]
 const lanes=describe(plan,names)
 const saved=db.get<Book|undefined>(key(t),undefined)
 if(t.receipt){
   if(diff(p.root,t.receipt)!==t.patch)throw Error('The saved diff has changed.')
   if(t.receipt.baseline.git)checkPendingAssets(p.root,t.receipt)
 }
 let id=''
 if(t.receipt&&!options.image&&!options.editor?.includes('unavailable')){
   try{id=stamp(db,t,p,names)}catch{/* Linked, oversized or unprovable inputs require fresh review. */}
 }
 const signature=(name:string,result:Check,deps:string[])=>hash([id,name,result,reviewDependencies(p.root,deps)])
 const book:Book={stamp:id,editor:options.editor,completed:{}}
 if(id&&!options.force&&saved?.stamp===id&&saved.editor===options.editor){
   for(const [i,name] of lanes.entries()){
     const done=saved.completed?.[i]
     if(!done||done.name!==name||done.result?.pass!==true||done.result.kind!=='clear')continue
     try{
       if(done.signature===signature(name,done.result,done.dependencies))book.completed[i]=done
     }catch{/* A changed dependency never carries a previous result forward. */}
   }
 }
 const reuse=lanes.filter((_,i)=>book.completed[i]),run=lanes.filter((_,i)=>!book.completed[i])
 const reason=options.force?'Full review requested.':reuse.length?'Only matching checks can be reused. New evidence, screenshots or changed inputs require fresh review.':
   saved?.stamp?'Review inputs changed or no complete check is reusable.':'No verified checkpoint is available.'
 if(options.expectedChecks!==undefined&&(!reuse.length||!Array.isArray(options.expectedChecks)||JSON.stringify(options.expectedChecks)!==JSON.stringify(run)))throw Error('Review inputs changed since the preview. Reopen the task to check which reviewers are needed before spending tokens.')
 if(options.start&&t.receipt)db.put(key(t),book)
 return {info:{reuse,run,reason},previous:(index:number)=>book.completed[index]?.result,
   save(index:number,result:Check,dependencies:unknown){
     if(!id||!options.start||!result.pass||result.kind!=='clear'||!Array.isArray(result.remaining)||result.remaining.length||
       !Array.isArray(dependencies)||dependencies.length>60||dependencies.some(path=>typeof path!=='string'))return
     try{
       if(stamp(db,t,p,names)!==id)return
       book.completed[index]={name:lanes[index],result,dependencies,signature:signature(lanes[index],result,dependencies)}
       db.put(key(t),book)
     }catch{/* An unavailable checkpoint never upgrades a verdict. */}
   },
   verify(){
     if(!reuse.length)return
     if(!id||id!==stamp(db,t,db.project(p.id),names))throw Error('Review inputs changed. Run fresh checks.')
     for(const done of Object.values(book.completed)){
       if(done.signature!==signature(done.name,done.result,done.dependencies))throw Error('Review dependencies changed. Run fresh checks.')
     }
   }
 }
}

export function previewReview(work:Office,t:RecordTask,p:Project,editor?:string){
 if(!t.receipt||planOf(t)?.kind!=='implementation'||t.trashed||!['paused','blocked','implemented','decision'].includes(t.status))throw Error('Open a saved review to resume.')
 return reviewRound(work,t,p,{editor}).info
}

async function readEditor(root:string){
 return unityOptions(root).length?editorContext(root,()=>{}):undefined
}

// A status change between opening a task and starting work invalidates approval to
// resume only the missing checks. Never offer a stale shortcut on the next preview.
export async function currentReviewPreview(work:Office,t:RecordTask,p:Project,probe=readEditor){
 const saved=work.db.get<Book|undefined>(key(t),undefined)
 if(!saved?.stamp||!Object.keys(saved.completed??{}).length)return previewReview(work,t,p)
 const editor=await probe(p.root)
 if(work.db.task(t.id).revision!==t.revision)throw Error('The assignment changed. Reopen the saved review.')
 const preview=previewReview(work,t,p,editor)
 if(editor!==saved.editor)preview.reason='Editor state changed. Fresh checks are required.'
 return preview
}
