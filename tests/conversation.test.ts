import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync} from 'node:fs'
import {conversation} from '../server/conversation.ts'
import {Service} from '../server/service.ts'
import {announcement} from '../src/announcements.ts'
import type {Task} from '../src/domain.ts'

test('manager questions run once outside the project and never create assignments',async()=>{
 using dir=mkdtempDisposableSync(join(tmpdir(),'pine-conversation-'))
 const office=new Service(dir.path,()=>{})
 try{
   office.db.put('projects',[{id:'demo',name:'demo',preset:'general',root:dir.path,models:{Rowan:'manager-model'}}])
   let calls=0
   office.work.run=async(root,prompt,signal,report,web,image,model)=>{
     calls++
     assert.notEqual(root,dir.path)
     assert.match(prompt,/You are Rowan/)
     assert.equal(web,false)
     assert.equal(model,'manager-model')
     report('done',{input:42,output:7})
     return 'Ready.'
   }
   const ask=()=>conversation(office.work,{project:'demo',question:'Start an assignment.'},new AbortController())
   const reply=ask()
   await assert.rejects(ask(),/already answering/)
   assert.equal(await reply,'Ready.')
   assert.equal(office.state().tasks.length,0)
   assert.equal(office.state().talkUsage?.demo[0].usage?.input,42)
   assert.equal(calls,1)
   assert.equal(office.work.jobs.size,0)
 }finally{office.db.close()}
})
test('only real task transitions produce staff announcements',()=>{
 const task={active:['June'],status:'working',revision:1,plans:[],request:'private text'} as unknown as Task
 assert.equal(announcement(undefined,task)?.name,'June')
 assert.equal(announcement(task,{...task,revision:2}),undefined)
 assert.equal(announcement(task,{...task,revision:3,status:'reviewing',active:['Theo']})?.text.includes('Over to Theo'),true)
 assert.doesNotMatch(announcement(undefined,task)!.text,/private text/)
})
