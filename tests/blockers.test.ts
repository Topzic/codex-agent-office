import test from 'node:test'
import assert from 'node:assert/strict'
import {blocker,outstanding} from '../src/blockers.ts'
import type {Task} from '../src/domain.ts'

test('Unity advice follows the latest failure and limits the checklist to outstanding checks',()=>{
 const summary='### Outstanding acceptance checks\n\n- **Edit Mode** remains unverified.\n- Play Mode not run\n### Evidence\n- Other'
 const task={status:'blocked',summary,log:[{text:summary}]} as Task
 assert.equal(blocker(task)?.unity,true)
 assert.equal(outstanding(summary).length,2)
 assert.equal(blocker({...task,status:'completed'}),undefined)
 task.log[0].text='Rate limit reached'
 assert.equal(blocker(task)?.title,'Usage limit reached')
})
test('a pre-apply audio stop sends the director to implementation before testing',()=>{
 const task:Task={id:'a',project:'p',request:'test',created:0,updated:1,revision:1,plans:[],active:[],tags:[],pin:false,favorite:false,status:'blocked',audio:{batch:'demo',clips:[]},log:[{at:0,by:'Writer',text:'Play Mode not run'},{at:1,by:'Office',text:'Specialist requested a scope decision.'}]}
 assert.match(blocker(task)!.next,/Approve and start work/)
 assert.equal(blocker(task)?.unity,false)
})
