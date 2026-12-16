import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import {Service} from '../server/service.ts'
import {prepare,transfer} from '../server/audioTransfer.ts'
import {diff,commitReviewed} from '../server/changes.ts'
import type {Task} from '../src/domain.ts'

test('Unity handoff binds a single plan, applies only approved sounds and commits verified bytes',async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'audio-test-'))
 const root=join(tmp.path,'Demo'),resources=join(root,'Assets','PinewaterAudio','Resources')
 mkdirSync(join(root,'Assets'),{recursive:true})
 const git=(...args:string[])=>execFileSync('git',args,{cwd:root,encoding:'utf8'})
 git('init','-q');git('config','user.name','Demo');git('config','user.email','demo@example.invalid')
 const service=new Service(join(tmp.path,'store'),()=>{})
 try{
   const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
   const p=service.db.project(project),batch=randomUUID()
   const folder=join(service.db.dir,'sounds',project,'approved',batch)
   mkdirSync(folder,{recursive:true})
   const file='1-Test.wav',data=Buffer.from('RIFF1234WAVE\0\xff','latin1')
   writeFileSync(join(folder,file),data)
   service.db.put('sounds:'+project,[{id:batch,folder,clips:[{decision:'approved',file,hash:createHash('sha256').update(data).digest('hex')},{decision:'revise'}]}])
   const plan={kind:'implementation',body:'Test integration',agents:['Theo'],files:['Assets/Cue.cs']}
   let calls=0
   service.work.run=async(_,prompt)=>{
     assert.match(prompt,/1-Test.wav/)
     if(++calls===1)return JSON.stringify(plan)
     if(calls===2)return JSON.stringify({report:'Added',blocked:false,edits:[{path:plan.files[0],content:'class Cue {}'}]})
     throw Error('End test after apply')
   }
   const draft=()=>service.command('soundPlan',{project,batch}) as Task
   let id=draft().id
   assert.equal(draft().id,id)
   async function settle(){
     for(let i=0;i<200&&service.work.jobs.has(id);i++)await new Promise(r=>setTimeout(r,10))
     return service.db.task(id)
   }
   const t=await settle()
   assert.equal(t.status,'draft',t.log.at(-1)?.text)
   assert.equal(calls,1)
   const files=prepare(service.db,p,t.audio!)
   assert.throws(()=>transfer(root,files,()=>{throw Error('rollback')}),/rollback/)
   assert.deepEqual(readdirSync(join(root,'Assets')),[])
   writeFileSync(join(folder,file),'changed')
   assert.throws(()=>service.command('approve',{id,revision:t.revision,plan}),/WAV changed/)
   writeFileSync(join(folder,file),data)
   service.command('approve',{id,revision:t.revision,plan})
   const result=await settle()
   assert.ok(result.receipt,result.log.at(-1)?.text)
   assert.equal(readdirSync(resources).length,2)
   assert.throws(()=>prepare(service.db,p,t.audio!),/already exists/)
   const dest=join(root,t.audio!.clips[0].path)
   assert.deepEqual(readFileSync(dest),data)
   writeFileSync(dest,'changed')
   assert.throws(()=>diff(root,result.receipt!),/audio changed/)
   writeFileSync(dest,data)
   const second=randomUUID()
   const folder2=join(service.db.dir,'sounds',project,'approved',second)
   mkdirSync(folder2)
   writeFileSync(join(folder2,file),data)
   const list=service.db.get<any[]>('sounds:'+project,[])
   service.db.put('sounds:'+project,[...list,{...list[0],id:second,folder:folder2}])
   let phase=0
   service.work.run=async()=>{
     if(++phase===1)return JSON.stringify(plan)
     if(phase===2)return JSON.stringify({report:'Extended',blocked:false,edits:[{path:plan.files[0],changes:[{before:'class Cue {}',after:'class Cue { int next; }'}]}]})
     throw Error('End test after apply')
   }
   id=(service.command('soundPlan',{project,batch:second}) as Task).id
   const follow=await settle()
   const start=()=>service.command('approve',{id,revision:follow.revision,plan})
   assert.throws(start,/pending/)
   result.status='completed';result.directorApproved=true
   service.db.save(result)
   writeFileSync(dest,'changed')
   assert.throws(start,/pending/)
   writeFileSync(dest,data)
   start()
   const final=await settle()
   assert.ok(final.receipt,final.log.at(-1)?.text)
   assert.equal(final.receipt.assets?.length,6)
   assert.equal(service.db.task(result.id).status,'completed')
   assert.deepEqual(readFileSync(dest),data)
   commitReviewed(root,final.receipt,'Integration')
   assert.equal(git('ls-files').trim().split('\n').length,7)
 }finally{service.db.close()}
})
