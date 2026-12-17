import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempDisposableSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {Service} from '../server/service.ts'
import {readiness} from '../server/recovery.ts'
import {applyChanges,capture} from '../server/changes.ts'
import {attachment} from '../server/audioTransfer.ts'
import {planOf,type Plan} from '../src/domain.ts'
import type {RecordTask} from '../server/store.ts'

const doc='Docs/Cues, M Local.md',script='Assets/Map.cs'
function fixture(){
 const tmp=mkdtempDisposableSync(join(tmpdir(),'office-doc-test-'))
 const root=join(tmp.path,'demo')
 const git=(...args:string[])=>execFileSync('git',args,{cwd:root,windowsHide:true})
 const write=(file:string,data:string)=>writeFileSync(join(root,file),data)
 mkdirSync(join(root,'Assets'),{recursive:true})
 mkdirSync(join(root,'Docs'))
 write(doc,'original');write(script,'class Map {}');write('.gitignore','Docs/Ignored.md\n')
 git('init','-q','-b','main');git('add','.')
 git('-c','user.name=Demo','-c','user.email=demo@example.invalid','commit','-qm','base')
 const service=new Service(join(tmp.path,'office'),()=>{})
 const {db,work}=service
 const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
 let calls=0
 work.run=async()=>{calls++;throw Error('Unexpected call')}
 const plan:Plan={kind:'implementation',body:'Integrate approved clips and document the change',files:[script,doc],agents:['Theo']}
 const task:RecordTask={project,id:randomUUID(),status:'draft',request:'Integrate cues',created:1,updated:1,revision:3,plans:[plan],active:[],tags:[],log:[],pin:false,favorite:false}
 const check=()=>readiness(work,task,task.revision).issue
 const defer=(files=[doc])=>service.command('deferDocs',{id:task.id,revision:task.revision,files}) as RecordTask
 write(doc,'local notes')
 db.save(task)
 return {root,db,service,work,project,task,plan,git,write,check,defer,calls:()=>calls,[Symbol.dispose](){db.close();tmp.remove()}}
}

test('an approved batch and earlier code stay intact while only protected documentation moves out of scope',()=>{
 using f=fixture()
 const {root,task,db,project,work}=f
 const receipt=applyChanges(root,capture(root,[script]),[{path:script,content:'class Map { int count; }'}])
 db.save({...task,id:randomUUID(),status:'completed',directorApproved:true,receipt,patch:receipt.patch})
 const batch=randomUUID(),folder=join(db.dir,'sounds',project,'approved',batch)
 mkdirSync(folder,{recursive:true})
 const clips=Array.from({length:10},(_,i)=>{
   const file='clip-'+i+'.wav',bytes=Buffer.from('RIFF1234WAVE'+i)
   writeFileSync(join(folder,file),bytes)
   return {decision:'approved',file,hash:createHash('sha256').update(bytes).digest('hex')}
 })
 db.put('sounds:'+project,[{id:batch,folder,clips}])
 task.audio=attachment(db,db.project(project),batch)
 db.save(task)
 const issue=f.check()!
 assert.ok(issue.actions.includes('deferDocs'))
 assert.deepEqual(issue.files,[doc])
 assert.throws(()=>f.defer([script]),/changed/)
 const clip=join(folder,clips[0].file)
 writeFileSync(clip,'changed')
 assert.throws(()=>f.defer(),/changed/)
 writeFileSync(clip,'RIFF1234WAVE0')
 const next=f.defer()
 assert.equal(next.status,'draft')
 assert.equal(next.id,task.id)
 assert.deepEqual(next.audio,task.audio)
 assert.equal(next.plans.length,2)
 assert.deepEqual(next.plans[0],f.plan)
 assert.deepEqual(planOf(next)!.files,[script])
 assert.match(planOf(next)!.body,/read-only/)
 assert.deepEqual(readiness(work,db.task(task.id),next.revision),{})
 assert.throws(()=>f.defer(),/changed/)
 assert.throws(()=>f.service.command('approve',{id:next.id,revision:next.revision,plan:f.plan}),/Save and review/)
 assert.equal(readFileSync(join(root,doc),'utf8'),'local notes')
 assert.equal(readFileSync(join(root,script),'utf8'),receipt.edits[0].content)
 assert.deepEqual(readdirSync(join(root,'Assets')),['Map.cs'])
 assert.equal(f.calls(),0)
 assert.equal(work.jobs.size,0)
 assert.equal(db.tasks().length,2)
})

test('document recovery refuses stale, required, mixed, staged, ignored or document-only paths',()=>{
 using f=fixture()
 const {plan,task,db}=f
 const unavailable=()=>{
   db.save(task)
   assert.ok(!f.check()?.actions.includes('deferDocs'))
   assert.throws(()=>f.defer(),/changed|protected|pending|ignored/i)
 }
 assert.ok(f.check()?.actions.includes('deferDocs'))
 task.scopeStop={missing:[doc],files:[script],report:'Required'}
 unavailable()
 delete task.scopeStop
 plan.files=[doc];unavailable()
 plan.files=[script,'Docs/Ignored.md'];f.write('Docs/Ignored.md','notes');unavailable()
 plan.files=[script,doc];f.write(script,'manual code');unavailable()
 f.write(script,'class Map {}');f.git('add','--',doc);unavailable()
 assert.equal(db.task(task.id).plans.length,1)
 assert.equal(f.calls(),0)
})
