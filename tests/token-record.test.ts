import {turns,totals,groups,since} from '../src/tokenStats.ts'
import type {Task} from '../src/domain.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempDisposableSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setImmediate} from 'node:timers/promises'
import {reportTurn} from '../server/codex.ts'
import {Store,publicTask} from '../server/store.ts'
import {generate} from '../server/team.ts'
import {Work,profiles} from '../server/work.ts'

test('turn counts retain zero and missing values, excluding invalid and impossible counts',()=>{
 const records:unknown[]=[]
 for(const usage of [
   {input_tokens:0,cached_input_tokens:0,output_tokens:0},
   {input_tokens:45,cached_input_tokens:50,output_tokens:'30'},
   {input_tokens:-1,cached_input_tokens:1.5,output_tokens:Number.MAX_SAFE_INTEGER+1},
   {output_tokens:15},undefined
 ])reportTurn(usage,(_,counts)=>records.push(counts))
 assert.deepEqual(records,[{input:0,cached:0,output:0},{input:45},undefined,{output:15},undefined])
})

test('one completion persists a single employee-attributed system entry alongside normal command logs',async()=>{
 const folder=mkdtempDisposableSync(join(tmpdir(),'pine-usage-'))
 const db=new Store(join(folder.path,'office'))
 try{
   const project=join(folder.path,'example')
   mkdirSync(project)
   const root=realpathSync(project)
   db.put('projects',[{id:'sample',root,name:'Sample',profile:'Fixture',preset:'general'}])
   generate(profiles(db,'sample'),root,'general','Fixture')
   const work=new Work(db,()=>{},async(_root,_prompt,_signal,report)=>{
     report('Read-only command exited 0')
     reportTurn({input_tokens:80,cached_input_tokens:20,output_tokens:30},report)
     return JSON.stringify({kind:'research',body:'Review',agents:['Ada'],files:[]})
   })
   const task=work.command('request',{project:'sample',request:'Review documents'})
   for(let i=0;i<100&&work.jobs.has(task.id);i++)await setImmediate()
   const saved=publicTask(db.task(task.id))
   assert.equal(saved.status,'draft')
   const logs=saved.log.filter(e=>e.by==='System')
   assert.equal(logs.length,2)
   assert.equal(logs[0].usage,undefined)
   assert.equal(logs[1].text,'Rowan · Codex finished · 30 output tokens')
   assert.equal(logs[1].employee,'Rowan')
   assert.deepEqual(logs[1].usage,{input:80,cached:20,output:30})
 }finally{db.close();folder.remove()}
})

test('old output-only logs and structured counts share totals without counting cached input twice',()=>{
 const now=new Date(2026,11,15,8)
 const at=now.getTime(),before=new Date(2026,11,14,23,59).getTime()
 const text='Ada · Codex finished · 100 output tokens'
 const tasks=[
   {id:'a',log:[{at:before,by:'System',text},{at,by:'Director',text},{at,by:'System',text:'Read-only command exited 0'}]},
   {id:'b',log:[{at,by:'System',text,employee:'Ada',usage:{input:500,cached:400,output:100}}]}
 ] as Task[]
 const rows=turns(tasks)
 assert.equal(rows.length,2)
 assert.equal(totals(rows).total,700)
 assert.equal(totals(rows).partial,1)
 assert.equal(groups(rows,'employee')[0].output,200)
 assert.equal(groups(rows,'task').length,2)
 assert.equal(groups(rows,'day')[0].total,600)
 assert.equal(rows.filter(r=>r.at>=since(1,now)).length,1)
 assert.equal(rows.filter(r=>r.at>=since(7,now)).length,2)
 assert.equal(totals([]).count,0)
})

test('uncached input uses matched counts per turn and includes known zeroes',()=>{
 const task={log:[{input:100,cached:30},{input:100},{cached:40},{input:0,cached:0},{output:18}]
   .map((usage,at)=>({at,usage,employee:'Ada',by:'System',text:'done'}))} as Task
 const stats=totals(turns([task]))
 assert.equal(stats.uncached,70)
 assert.equal(stats.pairs,2)
 assert.equal(stats.caches,3)
 assert.equal(stats.total,218)
})

test('usage identifies plan stages from approval history without guessing interrupted turns',()=>{
 const turn=(employee:string)=>({at:1,employee,usage:{output:3},by:'System',text:'done'})
 const task={summary:'Done',plans:[{agents:['Theo'],kind:'implementation',body:'Plan',files:['sample.txt']}],log:[
   turn('Rowan'),{at:1,by:'Rowan',text:'Plan 1 ready for review.'},
   {at:1,by:'Director',text:'Approved plan 1 · {}'},turn('Theo'),turn('Arun'),
   turn('Rowan'),{at:1,by:'Rowan',text:'Done'},turn('Rowan')
 ]} as Task
 assert.deepEqual(turns([task]).map(t=>t.phase),['Planning','Writing','Review','Report',undefined])
})
