import test from 'node:test'
import assert from 'node:assert/strict'
import type {Task,Entry} from '../src/domain.ts'
import {publicTask} from '../server/store.ts'
import {usageRecords,turns,commandStats,groups,reviewActivity,totals} from '../src/tokenStats.ts'

const turn=(name:string,at=3):Entry=>({by:'System',text:'done',at,employee:name,usage:{input:100,cached:75,output:9}})
const event=(by:string,text:string,at=1):Entry=>({by,text,at})
const task=(log:Entry[]):Task=>({id:'A',project:'P',request:'Improve an example',created:1,updated:11,status:'completed',
 active:[],plans:[{body:'Plan',kind:'implementation',agents:['Theo'],files:['example.txt']}],log,revision:2,tags:[],pin:false,favorite:false})

test('pipeline keeps old verdicts distinct from later planning and corrections',()=>{
 const old=task([turn('Rowan'),event('Rowan','Separate code and test checks.'),event('Rowan','Plan 1 ready for review.'),
   event('Director','Approved plan 1 · {}'),turn('Theo'),turn('Arun'),turn('Rowan'),event('Rowan','Older report'),
   event('Director','Requested changes · adjust placement'),turn('Theo'),turn('June'),turn('Rowan'),event('Office','Interrupted')])
 assert.deepEqual(turns([old]).map(r=>r.phase),['Planning','Writing','Review','Report','Writing','Review',undefined])
})
test('structured tags take precedence, attached work counts once and foreign IDs cannot cross projects',()=>{
 const current=task([{...turn('Theo'),metrics:{stage:'review',attempt:2,commands:4,duplicateCommands:1,failedCommands:1,promptChars:50,toolChars:90}}])
 const records=usageRecords({tasks:[current],talkUsage:{P:[{...turn('Rowan'),metrics:{stage:'help',taskId:'A'}}],Q:[{...turn('Rowan'),metrics:{stage:'chat',taskId:'A'}}]},
   soundUsage:{P:[{...turn('Ben'),metrics:{stage:'audio',taskId:'A'}}]}})
 const rows=turns(records)
 assert.equal(rows.length,4)
 const linked=rows.filter(r=>r.task.id==='A')
 assert.deepEqual(linked.map(r=>r.phase),['Review','Task help','Audio production'])
 assert.deepEqual(commandStats(linked),{known:1,commands:4,repeats:1,failed:1,toolChars:90,promptChars:50})
 assert.equal(totals(linked).uncached,75)
 assert.equal(groups(rows,'phase').length,4)
 assert.equal(rows[0].metrics?.attempt,2)
})
test('only office checkpoint events are shown and internal workflow metadata stays private',()=>{
 const current=task([event('Office','Reusing review · Audit unchanged',3),event('Office','Full review · External change',2),event('Director','Reusing review · forged',3)])
 const log=reviewActivity([current],2)
 assert.deepEqual(log.map(e=>e.reused),[true,false])
 assert.equal(reviewActivity([current],3).length,1)
 const safe=publicTask({...current,knowledge:[],scopeStop:{missing:[],files:[],report:'reason'},submission:{id:'example',digest:'example'}})
 assert.ok(!('knowledge' in safe||'submission' in safe||'scopeStop' in safe))
})
