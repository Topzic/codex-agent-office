import png from 'pngjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setImmediate} from 'node:timers/promises'
import {writerCredit,awarded,recommendations,planOf,type Plan,type Project,type Task} from '../src/domain.ts'
import {Store,publicTask} from '../server/store.ts'
import {Work,profiles} from '../server/work.ts'
import {generate} from '../server/team.ts'
import type {Run} from '../server/codex.ts'

const research:Plan={body:'Compare local references',kind:'research',agents:['Ada'],files:[]}
const build:Plan={body:'Add a sample',kind:'implementation',agents:['Theo'],files:['sample.txt']}
const edit={path:'sample.txt',content:'Generated test file\n'}
const answer=(edits:typeof edit[]=[])=>JSON.stringify({report:'Source: README.md',blocked:false,edits})
const pass=JSON.stringify({pass:true, report:'Independent verification passed'})
const reject=JSON.stringify({pass:false, report:'Test failed'})
const summary='Final analysis of quartz diffusion'

function fixture(){
  const folder=mkdtempDisposableSync(join(tmpdir(),'studio-work-'))
  const dir=join(folder.path,'office')
  const db=new Store(dir)
  const projects:Project[]=['alpha','beta'].map(id=>{
    const root=join(folder.path,id)
    mkdirSync(root)
    const project:Project={id,root:realpathSync(root),name:id,preset:'general',profile:'TypeScript fixture'}
    generate(profiles(db,id),project.root,project.preset,project.profile)
    return project
  })
  db.put('projects',projects)
  const root=projects[0].root
  const scripts:(string|Run)[]=[]
  const calls:{root:string;name:string;prompt:string;signal:AbortSignal;model?:string;image?:string}[]=[]
  const fake:Run=async(root,prompt,signal,report,web,image,model)=>{
    const name=prompt.match(/^# (\w+) · /m)?.[1]??''
    calls.push({root,name,prompt,signal,image,model})
    const script=scripts.shift()
    if(script===undefined)throw Error('Unexpected process for '+name)
    return typeof script==='string'?script:script(root,prompt,signal,report)
  }
  const work=new Work(db,()=>{},fake)
  const request=(project='alpha',request='Investigate minerals')=>work.command('request',{project,request})
  const action=(op:string,t:Task,data:Record<string,unknown>={})=>work.command(op,{id:t.id,revision:t.revision,plan:planOf(t),...data})
  // The fake adapter has no timers. Waiting for job removal also covers catch/finally.
  const done=async(t:Task)=>{
    for(let i=0;i<100 && work.jobs.has(t.id);i++)await setImmediate()
    assert.ok(!work.jobs.has(t.id),'Fake job did not settle')
    return db.task(t.id)
  }
  const draft=async(plan:Plan=research,project='alpha')=>{
    scripts.push(JSON.stringify(plan))
    const result=await done(request(project))
    assert.equal(result.status,'draft',JSON.stringify(result.log))
    return result
  }
  return {db,root,work,request,action,done,draft,scripts,calls,
    [Symbol.dispose](){db.close();folder.remove()}}
}

test('manager can revise a plan, but stale, edited, invalid and rejected approvals never start workers',async()=>{
  using f=fixture()
  const t=await f.draft()
  assert.deepEqual(f.calls.map(c=>c.name),['Rowan'])
  assert.throws(()=>f.action('approve',t,{plan:build}),/edits|review/i)
  for(const plan of [{...research,files:['pending']},{...build,files:[]},{...research,agents:['Rowan']},
    {...research,agents:['Ada','Ada']},{...research,agents:['Pia']},{...research,agents:['Theo','Arun','June','Ada']}]){
    assert.throws(()=>f.action('savePlan',t,{plan}))
  }
  const saved=f.action('savePlan',t,{plan:build})
  assert.deepEqual(saved.plans,[research,build])
  assert.throws(()=>f.action('approve',t),/changed|revision/i)
  const deferred=f.action('defer',saved)
  f.scripts.push(JSON.stringify(research))
  const revised=await f.done(f.action('revise',deferred,{feedback:'Only gather references'}))
  assert.match(f.calls.at(-1)!.prompt,/Only gather references/)
  assert.equal(revised.plans.length,3)
  const rejected=f.action('reject',revised)
  for(const op of ['approve','retry','savePlan'])assert.throws(()=>f.action(op,rejected))
  const copy=f.action('duplicate',rejected,{mode:'copy'})
  assert.equal(copy.parent,rejected.id)
  assert.equal(copy.status,'draft')
  assert.equal(awarded(copy),false)
  assert.deepEqual(f.calls.map(c=>c.name),['Rowan','Rowan'])
})

test('when three core specialists contribute, the remaining reviewer runs both checks',async()=>{
  using f=fixture()
  const draft=await f.draft({...research,agents:['Theo','June','Ada']})
  f.scripts.push(answer(),answer(),answer(),pass,pass,summary)
  const result=await f.done(f.action('approve',draft))
  assert.equal(result.status,'completed')
  assert.deepEqual(f.calls.map(c=>c.name),['Rowan','Ada','June','Theo','Arun','Arun','Rowan'])
})

test('approved research runs one specialist and two independent checks, then reports and archives once',async()=>{
  using f=fixture()
  const custom=join(profiles(f.db,'alpha'),'Ada','AGENTS.md')
  writeFileSync(custom,'# Ada · Custom research guide')
  const t=await f.draft()
  f.scripts.push(answer(),pass,pass,summary)
  const working=f.action('approve',t)
  assert.throws(()=>f.action('approve',working))
  const result=await f.done(working)
  assert.deepEqual(f.calls.map(c=>c.name),['Rowan','Ada','Arun','Theo','Rowan'])
  assert.ok(f.calls.every(c=>c.root===f.root))
  assert.ok(f.calls.every(c=>c.prompt.includes('Do not use PixelLab AI')))
  assert.equal(readFileSync(custom,'utf8'),'# Ada · Custom research guide')
  assert.match(f.calls.at(-1)!.prompt,/Independent verification passed/)
  assert.equal(result.summary,summary)
  assert.equal(result.status,'completed')
  assert.ok(awarded(result))
  assert.ok(result.finished)
  assert.throws(()=>f.action('approve',result))
  assert.equal(f.db.tasks().filter(awarded).length,1)
  assert.equal(f.action('duplicate',result).verified,undefined)
})

test('research, blocked specialists and malformed responses fail closed',async()=>{
  using f=fixture()
  for(const raw of [answer([edit]),JSON.stringify({report:'Need more files',blocked:true,edits:[]}),'{malformed']){
    const t=await f.draft()
    f.scripts.push(raw)
    const stopped=await f.done(f.action('approve',t))
    assert.equal(stopped.status,'blocked')
    assert.equal(awarded(stopped),false)
    assert.ok(!existsSync(join(f.root,edit.path)))
    assert.throws(()=>f.action('leave',stopped))
  }
})

test('implementation requires an independent, current decision even after successful checks',async()=>{
  using f=fixture()
  const t=await f.draft(build)
  f.scripts.push(answer([edit]),pass,pass,summary)
  const approved=f.action('approve',t)
  assert.ok(!('baseline' in approved))
  const result=await f.done(approved)
  assert.equal(result.status,'decision',JSON.stringify(result.log))
  assert.ok(result.verified)
  assert.ok(!awarded(result))
  assert.ok(result.receipt)
  assert.ok(!('receipt' in publicTask(result)))
  assert.match(result.patch!,/\+Generated test file/)
  assert.match(f.calls.at(-1)!.prompt,/\+Generated test file/)
  assert.equal(readFileSync(join(f.root,edit.path),'utf8'),edit.content)
  // Deliberately non-Git, with mismatching patch or missing confirmation. Never issue a commit.
  assert.throws(()=>f.action('commit',result,{patch:'different',confirm:true,message:'blocked'}),/approve/i)
  assert.throws(()=>f.action('commit',result,{patch:result.patch,message:'blocked'}),/approve/i)
  const finished=f.action('leave',result)
  assert.ok(awarded(finished))
  assert.equal(finished.commit,undefined)
  assert.ok(!existsSync(join(f.root,'.git')))
  assert.throws(()=>f.action('leave',finished))
})

test('failed QA retains the diff. Retry checks the same files without repeating the writer',async()=>{
  using f=fixture()
  const t=await f.draft(build)
  f.scripts.push(answer([edit]),pass,reject,'Fix a regression')
  const stopped=await f.done(f.action('approve',t))
  assert.equal(stopped.status,'blocked')
  assert.equal(stopped.verified,false,JSON.stringify(stopped.log))
  assert.ok(stopped.patch)
  assert.throws(()=>f.action('leave',stopped))
  assert.throws(()=>f.action('approve',stopped))
  f.scripts.push(pass,pass,summary)
  const retry=await f.done(f.action('retry',stopped))
  assert.equal(retry.status,'decision')
  assert.equal(retry.patch,stopped.patch)
  assert.equal(f.calls.filter(c=>c.name==='Theo').length,1)
  writeFileSync(join(f.root,edit.path),'manual revision')
  assert.throws(()=>f.action('leave',retry),/outside|changed/i)
  assert.equal(f.db.task(t.id).status,'decision')
})

test('scope expansion and concurrent edits stop the whole implementation before any replacement',async()=>{
  using f=fixture()
  const t=await f.draft(build)
  f.scripts.push(answer([edit,{path:'extra.txt',content:'outside'}]))
  const expanded=await f.done(f.action('approve',t))
  assert.equal(expanded.status,'blocked')
  assert.match(expanded.log.at(-1)!.text,/scope/i)
  assert.ok(!existsSync(join(f.root,edit.path)))
  assert.ok(!existsSync(join(f.root,'extra.txt')))
  const again=await f.draft(build)
  f.scripts.push(async root=>{
    writeFileSync(join(root,edit.path),'human')
    return answer([edit])
  })
  const drift=await f.done(f.action('approve',again))
  assert.equal(drift.status,'blocked')
  assert.equal(readFileSync(join(f.root,edit.path),'utf8'),'human')
  execFileSync('git',['init','--quiet','-b','main'],{cwd:f.root,windowsHide:true})
  const dirty=await f.draft(build)
  assert.throws(()=>f.action('approve',dirty),/pending/)
  assert.equal(f.db.task(dirty.id).status,'draft')
})

test('pause and stop abort workers, prevent overlapping writers and ignore late responses',async()=>{
  using f=fixture()
  const first=await f.draft(build)
  const other=await f.draft(build)
  let release!:(s:string)=>void
  f.scripts.push(async()=>new Promise(resolve=>{release=resolve}))
  f.action('approve',first)
  const active=f.db.task(first.id)
  assert.throws(()=>f.action('pause',first),/changed|revision/i)
  assert.throws(()=>f.action('approve',other),/active|wait/i)
  const paused=f.action('pause',active)
  assert.ok(f.calls.at(-1)!.signal.aborted)
  release(answer([edit]))
  assert.equal((await f.done(paused)).status,'paused')
  assert.ok(!existsSync(join(f.root,edit.path)))
  f.scripts.push(async()=>new Promise(resolve=>{release=resolve}))
  f.action('approve',other)
  const cancelled=f.action('stop',f.db.task(other.id))
  assert.ok(f.calls.at(-1)!.signal.aborted)
  release(answer([edit]))
  assert.equal((await f.done(cancelled)).status,'cancelled')
  assert.throws(()=>f.action('approve',cancelled))
  assert.ok(!existsSync(join(f.root,edit.path)))
})

test('persisted active work restarts paused without a process, auto-approval or duplicate rewards',async()=>{
  using f=fixture()
  const t=await f.draft()
  f.db.save({...t,status:'reviewing',active:['Arun']})
  const reopened=new Store(f.db.dir)
  try{
    const recovered=reopened.task(t.id)
    assert.equal(recovered.status,'paused')
    assert.deepEqual(recovered.active,[])
    assert.ok(recovered.revision>t.revision)
    assert.match(recovered.log.at(-1)!.text,/interrupted/i)
    assert.ok(!awarded(recovered))
    assert.equal(f.calls.length,1)
  }finally{reopened.close()}
})

test('archive search, memory and restored snapshots stay scoped and rebuild the search index',async()=>{
  using f=fixture()
  const alpha=await f.draft()
  f.scripts.push(answer(),pass,pass,summary)
  const finished=await f.done(f.action('approve',alpha))
  f.action('mark',finished,{tags:['release'],pin:true,favorite:true})
  const beta=await f.draft(research,'beta')
  assert.equal(f.db.tasks('beta','quartz').length,0)
  assert.equal(f.db.tasks('alpha','quartz diffu')[0].id,alpha.id)
  assert.equal(f.db.tasks('alpha','release')[0].favorite,true)
  assert.equal(f.db.memory('alpha','quartz')[0].summary,summary)
  assert.equal(f.db.memory('beta','quartz').some(t=>t.id===alpha.id),false)
  assert.doesNotMatch(f.calls.at(-1)!.prompt,/quartz diffusion/)
  const copy=f.db.backup()
  assert.ok(existsSync(copy))
  const [backup]=f.db.backups()
  const marked=f.action('mark',beta,{tags:['temporary']})
  assert.equal(f.db.tasks('beta','temporary').length,1)
  assert.throws(()=>f.db.restore('nonexistent'))
  f.db.restore(backup)
  assert.ok(f.db.task(beta.id).revision>marked.revision)
  assert.throws(()=>f.action('approve',marked),/changed|revision/i)
  assert.equal(f.db.tasks('beta','temporary').length,0)
  assert.equal(f.db.tasks('alpha','quartz')[0].id,alpha.id)
  assert.equal(f.db.tasks('alpha','quartz')[0].pin,true)
  assert.equal(f.db.backups().length,2)
  assert.equal(f.db.tasks().filter(awarded).length,1)
})


test('request changes keeps a cumulative review and invalidates the initial approval',async()=>{
  using f=fixture()
  const draft=await f.draft(build)
  f.scripts.push(answer([edit]),pass,pass,summary)
  const first=await f.done(f.action('approve',draft))
  f.scripts.push(JSON.stringify({...build,body:'Replace the sample text'}))
  const second=await f.done(f.action('revise',first,{feedback:'Use the second text'}))
  assert.equal(second.status,'draft')
  assert.ok(!('previous' in publicTask(second)))
  assert.throws(()=>f.action('approve',draft))
  f.scripts.push(answer([{...edit,content:'Second version\n'}]),pass,pass,summary)
  const decision=await f.done(f.action('approve',second))
  assert.equal(decision.status,'decision')
  assert.match(decision.patch!,/Second version/)
  assert.doesNotMatch(decision.patch!,/Generated test file/)
  assert.equal(decision.plans.length,2)
})

test('discovery reuses evidence for separate idempotent drafts and waits for approval',async()=>{
  using f=fixture()
  const plan={...research,discovery:true}
  const draft=await f.draft(plan)
  const report='Evidence in sample.txt\n## Ranked opportunities\n\n| Rank | Improvement | Benefit |\n|---|---|---|\n| 1 | Faster search | Speed |\n| 2 | Better filters | Focus |\n| 3 | History | Recall |'
  f.scripts.push(answer(),report)
  const source=await f.done(f.action('approve',draft))
  assert.deepEqual(f.calls.map(c=>c.name),['Rowan','Ada','Rowan'])
  assert.equal(source.status,'completed')
  assert.equal(awarded(source),false)
  assert.deepEqual(recommendations(source),['Faster search','Better filters','History'])
  assert.deepEqual(recommendations({...source,plans:[research],verified:true}),recommendations(source))
  assert.throws(()=>f.action('draftOption',source,{option:3}))
  assert.throws(()=>f.action('draftOption',source,{option:0,revision:0}))
  f.scripts.push(JSON.stringify(build),JSON.stringify(build))
  const first=f.action('draftOption',source,{option:0})
  assert.equal(f.action('draftOption',source,{option:0}).id,first.id)
  const ready=await f.done(first)
  assert.equal(ready.status,'draft')
  assert.equal(ready.parent,source.id)
  assert.equal(f.action('draftOption',source,{option:0}).id,first.id)
  assert.ok(f.calls.at(-1)!.prompt.includes('Evidence in sample.txt'))
  const second=await f.done(f.action('draftOption',source,{option:1}))
  assert.notEqual(second.id,first.id)
  assert.equal(second.request,'Implement: Better filters')
  assert.equal(f.calls.length,5)
  assert.equal(existsSync(join(f.root,'sample.txt')),false)
  assert.deepEqual(f.db.task(source.id),source)
  assert.throws(()=>f.action('savePlan',second,{plan:research}))
  f.scripts.push(JSON.stringify({...build,discovery:true}))
  assert.equal((await f.done(f.action('draftOption',source,{option:2}))).status,'blocked')
})

test('four targeted edits use local source, keep the full director diff and credit the approved writer',async()=>{
  using f=fixture()
  const files=['one.txt','two.txt','three.txt','four.txt']
  const original='unrelated source material\n'.repeat(1000)+'padding = 1\n'
  for(const path of files)writeFileSync(join(f.root,path),original)
  const draft=await f.draft({...build,agents:['June'],files})
  const edits=files.map(path=>({path,changes:[{before:'padding = 1',after:'padding = 8'}]}))
  f.scripts.push(JSON.stringify({report:'Set padding',blocked:false,edits}),pass,pass,summary)
  const decision=await f.done(f.action('approve',draft))
  assert.equal(decision.status,'decision')
  assert.equal(writerCredit(decision),'Implemented-by: June (Pinewater AI)')
  assert.doesNotMatch(f.calls[1].prompt,/unrelated source material/)
  assert.match(f.calls[1].prompt,/exact unique text/)
  assert.equal(decision.patch?.match(/\+padding = 8/g)?.length,4)
  for(const path of files)assert.equal(readFileSync(join(f.root,path),'utf8'),original.replace('padding = 1','padding = 8'))
  assert.throws(()=>f.action('commit',decision,{patch:decision.patch,confirm:true,message:'Implemented-by: someone else'}),/credit/)
})

test('Git reviewers must cover new files, retries keep the same writer and omit repeated patch bodies',async()=>{
  using f=fixture()
  execFileSync('git',['init','--quiet','-b','main'],{cwd:f.root,windowsHide:true})
  const draft=await f.draft(build)
  const checked=JSON.stringify({pass:true,report:'Verified new text',inspected:[edit.path]})
  f.scripts.push(answer([edit]),checked,pass,summary)
  const blocked=await f.done(f.action('approve',draft))
  assert.equal(blocked.status,'blocked')
  assert.equal(blocked.verified,false)
  assert.match(f.calls[2].prompt,/"inspected"/)
  for(const call of f.calls.slice(2)){
    assert.doesNotMatch(call.prompt,/Generated test file/)
    assert.match(call.prompt,/sample\.txt/)
  }
  f.scripts.push(checked,checked,summary)
  const decision=await f.done(f.action('retry',blocked))
  assert.equal(decision.status,'decision')
  assert.deepEqual(decision.writers,['Theo'])
  assert.match(decision.patch!,/Generated test file/)
})

test('combined review requires explicit approval and both verdicts, with no repeat writer or manager call',async()=>{
  using f=fixture()
  const draft=await f.draft({...build,combined:true})
  assert.equal(planOf(draft)?.combined,undefined)
  const selected={...build,combined:true}
  assert.throws(()=>f.action('approve',draft,{plan:selected}),/save/i)
  assert.throws(()=>f.action('savePlan',draft,{plan:{...selected,agents:['Theo','June']}}),/one implementation writer/)
  assert.throws(()=>f.action('savePlan',draft,{plan:{...research,combined:true}}),/one implementation writer/)
  const saved=f.action('savePlan',draft,{plan:selected})
  assert.throws(()=>f.action('approve',draft),/changed/)
  f.scripts.push(answer([edit]),JSON.stringify({pass:true,auditPassed:true,testsPassed:false,report:'Editor unavailable'}))
  const blocked=await f.done(f.action('approve',saved))
  assert.equal(blocked.status,'blocked')
  assert.match(blocked.summary!,/Tests · pending/)
  assert.deepEqual(f.calls.map(c=>c.name),['Rowan','Theo','Arun'])
  assert.match(f.calls[2].prompt,/auditPassed/)
  f.scripts.push(pass)
  const missing=await f.done(f.action('retry',blocked,{evidence:'Editor check only'}))
  assert.match(f.calls.at(-1)!.prompt,/Editor check only/)
  assert.equal(missing.status,'blocked')
  f.scripts.push(JSON.stringify({pass:true,auditPassed:true,testsPassed:true,report:'All checks passed.'}))
  const verified=await f.done(f.action('retry',missing))
  assert.equal(verified.status,'decision')
  assert.equal(verified.patch,blocked.patch)
  assert.equal(verified.verified,true)
  assert.deepEqual(f.calls.map(c=>c.name),['Rowan','Theo','Arun','Arun','Arun'])
  assert.equal(verified.commit,undefined)
})

test('screenshots stay local except for one explicitly selected test review',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),pass,reject,summary)
 const blocked=await f.done(f.action('approve',draft))
 assert.equal(blocked.status,'blocked')
 blocked.log.push({at:Date.now(),by:'Unity',text:'Scene view',frame:'sample'})
 const picture=new png.PNG({width:4,height:1})
 picture.data.set([0,0,0,255,50,0,0,255,100,0,0,255,150,0,0,255])
 const data='data:image/png;base64,'+png.PNG.sync.write(picture).toString('base64')
 f.db.put('scene:sample',data)
 f.db.save(blocked)
 assert.throws(()=>f.action('retry',blocked,{frame:'other'}),/latest screenshot/)
 f.scripts.push(pass,reject,summary)
 const next=await f.done(f.action('retry',blocked,{frame:'sample'}))
 assert.equal(next.status,'blocked')
 assert.equal(f.calls.filter(c=>c.image).length,1)
 assert.match(f.calls.find(c=>c.image)!.prompt,/Inspect the attached Unity screenshot/)
 f.scripts.push(pass,pass,summary)
 await f.done(f.action('retry',next))
 assert.equal(f.calls.filter(c=>c.image).length,1)
 assert.ok(f.calls.every(c=>!c.prompt.includes(data)))
})

test('saved playtest review can accept local work without approving a commit',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),reject,reject,'Pending Unity verification. Play Mode not run.')
 const blocked=await f.done(f.action('approve',draft))
 const p=f.db.projects()[0]
 p.preset='game'
 f.db.put('projects',[p])
 blocked.log.push({by:'Unity QA',at:1,text:'Unity Edit Mode · today\nProject checks passed.'},{by:'Verification evidence',at:2,text:'Opened the demo panel.'},{by:'Rowan',at:3,text:blocked.summary!})
 f.db.save(blocked)
 const local=JSON.stringify({pass:false,implementationPassed:true,report:'Runtime measurements pending'})
 f.scripts.push(local,local,'Release pending.')
 const reviewed=await f.done(f.action('reviewSaved',blocked))
 assert.equal(reviewed.status,'implemented',JSON.stringify(reviewed.log.slice(-2)))
 assert.equal(reviewed.verified,false)
 assert.throws(()=>f.action('commit',reviewed))
 assert.throws(()=>f.action('leave',reviewed))
 assert.equal(f.calls.filter(c=>c.prompt.includes('Opened the demo panel')).length,3)
 assert.equal(reviewed.patch,blocked.patch)
 const count=f.calls.length
 const complete=f.action('finishTask',reviewed)
 assert.equal(complete.status,'completed')
 assert.equal(complete.verified,false)
 assert.equal(complete.directorApproved,true)
 assert.equal(f.calls.length,count)
 assert.throws(()=>f.action('commit',complete))
})

test('feedback returns to the original writer then both checks and an immediate director decision',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),pass,pass,summary)
 const first=await f.done(f.action('approve',draft))
 assert.throws(()=>f.action('requestFix',first,{feedback:' '}))
 const before=f.calls.length
 f.scripts.push(answer([{...edit,content:'Change from playtest'}]),pass,pass)
 const second=await f.done(f.action('requestFix',first,{feedback:'Please use the playtest version'}))
 assert.equal(second.status,'decision')
 assert.equal(f.calls.length,before+3)
 assert.equal(f.calls[before].name,'Theo')
 assert.match(f.calls[before].prompt,/Please use the playtest version/)
 assert.ok(f.calls.slice(before+1).every(c=>c.name!=='Rowan'&&c.name!=='Theo'))
 assert.match(second.patch!,/Change from playtest/)
 assert.throws(()=>f.action('finishTask',first))
 const finished=f.action('finishTask',second,{feedback:'Tried and approved'})
 assert.equal(finished.status,'completed')
 assert.equal(finished.commit,undefined)
 assert.equal(f.calls.length,before+3)
 assert.ok(finished.log.some(e=>e.text==='Tried and approved'))
 assert.throws(()=>f.action('requestFix',finished,{feedback:'More'}))
})
test('scope expansion returns a draft to the director without applying writer edits',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),pass,pass,summary)
 const first=await f.done(f.action('approve',draft))
 f.scripts.push(JSON.stringify({blocked:true,report:'Need another file',edits:[]}),JSON.stringify({...build,files:['sample.txt','other.txt']}))
 const next=await f.done(f.action('requestFix',first,{feedback:'Add new scope'}))
 assert.equal(next.status,'draft')
 assert.equal(f.calls.at(-1)?.name,'Rowan')
 assert.equal(readFileSync(join(f.root,'sample.txt'),'utf8'),edit.content)
 assert.equal(existsSync(join(f.root,'other.txt')),false)
 assert.throws(()=>f.action('finishTask',next))
})

test('model overrides follow the project and speaker across planning, execution and review',async()=>{
 using f=fixture()
 const [a,b]=f.db.projects()
 f.db.put('projects',[{...a,models:{Rowan:'planner',Ada:'researcher',Arun:'tester'}},b])
 const draft=await f.draft()
 f.scripts.push(answer([]),pass,pass,summary)
 await f.done(f.action('approve',draft))
 assert.deepEqual(f.calls.map(c=>c.model),['planner','researcher','tester',undefined,'planner'])
 await f.draft(research,'beta')
 assert.equal(f.calls.at(-1)?.model,undefined)
})
test('director can accept held work locally without AI or release approval',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),pass,reject,'Outstanding playtest')
 const t=await f.done(f.action('approve',draft))
 const count=f.calls.length
 assert.throws(()=>f.action('finishTask',t))
 const done=f.action('finishTask',t,{feedback:'Played locally',acceptOutstanding:true})
 assert.equal(done.status,'completed')
 assert.equal(done.verified,false)
 assert.equal(done.summary,'Outstanding playtest')
 assert.equal(f.calls.length,count)
})

test('empty revisions return to the saved decision without certifying checks',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),pass,pass,summary)
 const first=await f.done(f.action('approve',draft))
 f.scripts.push(answer([]))
 const next=await f.done(f.action('requestFix',first,{feedback:'Check again'}))
 assert.equal(next.patch,first.patch)
 assert.equal(next.status,'blocked')
 assert.equal(next.verified,false)
 assert.ok(next.receipt)
 assert.throws(()=>f.action('finishTask',next))
 assert.equal(f.action('finishTask',next,{acceptOutstanding:true}).status,'completed')
})

test('a saved sound integration can branch into private previews without losing edits',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),pass,pass,summary)
 const t=await f.done(f.action('approve',draft))
 t.audio={batch:'original',clips:[]}
 f.db.put('projects',f.db.projects().map(p=>({...p,preset:'game'})))
 f.db.save(t)
 f.db.put('sounds:alpha:enabled',true)
 const feedback='Create new sounds for a successful catch'
 assert.throws(()=>f.action('requestFix',t,{feedback}),/New sound previews/)
 const child=f.action('soundFollowup',t,{feedback})
 assert.equal(planOf(child)?.kind,'audio')
 assert.equal(child.status,'draft')
 assert.equal(f.action('soundFollowup',t,{feedback}).id,child.id)
 assert.equal(f.db.task(t.id).patch,t.patch)
 assert.equal(child.audio,undefined)
})

test('task help checks the project, saves a diagnosis and applies only an exact reviewed app fix',async()=>{
 using f=fixture()
 const {conversation}=await import('../server/conversation.ts')
 const {repair}=await import('../server/repair.ts')
 const {mkdtempSync}=await import('node:fs')
 const t=await f.draft()
 const ask={project:'alpha',taskId:t.id,question:'Why is this stuck?'}
 await assert.rejects(conversation(f.work,{...ask,project:'beta'},new AbortController()))
 f.scripts.push('Review the panel.')
 await conversation(f.work,ask,new AbortController())
 const task=f.db.task(t.id)
 assert.equal(task.log.at(-1)?.by,'Rowan help')
 const root=mkdtempSync(join(f.root,'mock-office-'))
 for(const d of ['server','tests','src'])mkdirSync(join(root,d))
 const file=join(root,'src','panel.ts')
 writeFileSync(file,'const ready=false')
 const b={id:t.id,project:t.project,revision:task.revision}
 const run=(opts={})=>repair(f.work,{...b,...opts},new AbortController(),root)
 const result=JSON.stringify({report:'Fixed visibility',edits:[{path:'src/panel.ts',changes:[{before:'false',after:'true'}]}]})
 f.scripts.push(result,result)
 const a=await run() as any
 const apply={op:'applyOfficeFix',proposal:a.id,patch:a.patch,confirm:true}
 await assert.rejects(run({...apply,patch:'different'}))
 writeFileSync(file,'const ready=false // local')
 await assert.rejects(run(apply))
 assert.equal(readFileSync(file,'utf8'),'const ready=false // local')
 const current=await run() as any
 await run({...apply,proposal:current.id,patch:current.patch})
 assert.equal(readFileSync(file,'utf8'),'const ready=true // local')
 await assert.rejects(run(apply))
})

test('readiness finds multiple pending owners after reload and rechecks before starting',async()=>{
 using f=fixture()
 const {applyChanges,capture}=await import('../server/changes.ts')
 const {readiness,inspectImplementation}=await import('../server/recovery.ts')
 const git=(...args:string[])=>execFileSync('git',args,{cwd:f.root,windowsHide:true})
 git('init','-q','-b','main')
 const paths=['primary.txt','secondary.txt','manual.txt']
 const write=(path:string,value:string)=>writeFileSync(join(f.root,path),value)
 for(const path of paths)write(path,'base')
 git('add','.');git('-c','user.name=Demo','-c','user.email=demo@example.invalid','commit','-qm','base')
 const owners:Task[]=[]
 for(const path of paths.slice(0,2)){
   const task=await f.draft({...build,files:[path]})
   const receipt=applyChanges(f.root,capture(f.root,[path]),[{path,content:'pending'}])
   const owner={...task,receipt,patch:receipt.patch,status:'implemented' as const}
   f.db.save(owner)
   owners.push(owner)
 }
 const draft=await f.draft({...build,files:paths})
 const calls=f.calls.length
 const reopened=new Store(f.db.dir)
 try{
   const work=new Work(reopened,()=>{},async()=>{throw Error('No calls during readiness')})
   const before=reopened.task(draft.id)
   const issue=readiness(work,before,before.revision).issue
   assert.equal(issue?.code,'dependency')
   assert.deepEqual(issue?.related.slice().sort(),owners.map(x=>x.id).sort())
   assert.deepEqual(issue?.files.slice().sort(),paths.slice(0,2))
   assert.deepEqual(reopened.task(draft.id),before)
   assert.equal(work.jobs.size,0)
 }finally{reopened.close()}
 assert.throws(()=>f.action('approve',draft),/pending/i)
 for(const owner of owners)f.action('finishTask',owner)
 const current=f.db.task(draft.id)
 assert.deepEqual(readiness(f.work,current,current.revision),{})
 const result=inspectImplementation(f.work,current,f.db.project(current.project),planOf(current)!)
 assert.deepEqual(result.base?.edits.map(e=>e.path).sort(),paths.slice(0,2))
 write('manual.txt','unsaved')
 assert.throws(()=>f.action('approve',current),/pending/i)
 assert.equal(readiness(f.work,current,current.revision).issue?.code,'protected')
 assert.equal(readFileSync(join(f.root,'manual.txt'),'utf8'),'unsaved')
 assert.equal(f.calls.length,calls)
 assert.equal(f.work.jobs.size,0)
})


test('missing writer scope stops identical approval and carries evidence into a new draft and retry',async()=>{
 using f=fixture()
 const original=await f.draft(build)
 f.scripts.push(JSON.stringify({blocked:true,report:'Wrong routing in mapping.txt',requiredFiles:['mapping.txt'],edits:[]}))
 const held=await f.done(f.action('approve',original))
 assert.equal(held.status,'blocked')
 assert.throws(()=>f.action('approve',held),/Scope review needed/)
 assert.equal(f.calls.length,2)
 f.scripts.push(JSON.stringify({...build,files:['mapping.txt']}))
 const revised=await f.done(f.action('revise',held,{feedback:'Address this issue'}))
 assert.equal(revised.status,'draft')
 assert.match(f.calls.at(-1)!.prompt,/Wrong routing in mapping.txt/)
 f.scripts.push(JSON.stringify({blocked:true,report:'Need test evidence',edits:[]}))
 await f.done(f.action('approve',revised))
 assert.match(f.calls.at(-1)!.prompt,/Wrong routing in mapping.txt/)
 assert.equal(existsSync(join(f.root,'mapping.txt')),false)
})

test('Rowan selects a combined review only for a small isolated change',async()=>{
 using f=fixture()
 const small={...build,complexity:'small',reviewReason:'Single label'}
 const draft=await f.draft(small)
 assert.equal(planOf(draft)?.combined,true)
 assert.equal(planOf(await f.draft({...small,files:['SaveManager.cs']}))?.combined,undefined)
 assert.equal(planOf(await f.draft({...small,complexity:'complex'}))?.combined,undefined)
 assert.equal(planOf(await f.draft({...small,agents:['Theo','June']}))?.combined,undefined)
 f.scripts.push(answer([edit]),JSON.stringify({auditPassed:true,testsPassed:false,pass:false,playtestOnly:true,report:'Listen in the app'}))
 const ready=await f.done(f.action('approve',draft))
 assert.equal(ready.status,'implemented')
 const n=f.calls.length
 const done=f.action('finishTask',ready,{feedback:'Listened and approved'})
 assert.equal(done.status,'completed')
 assert.equal(done.verified,false)
 assert.equal(f.calls.length,n)
})
test('separate reviews hand a manual-only decision directly to the director',async()=>{
 using f=fixture()
 const draft=await f.draft(build)
 f.scripts.push(answer([edit]),pass,JSON.stringify({pass:false,playtestOnly:true,report:'Playtest only'}))
 const ready=await f.done(f.action('approve',draft))
 assert.equal(ready.status,'implemented')
 assert.equal(f.calls.length,4)
 assert.match(ready.summary!,/Ready for playtest/)
})
