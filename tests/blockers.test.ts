import test from 'node:test'
import assert from 'node:assert/strict'
import {blocker,outstanding,displayStatus,failureReason} from '../src/blockers.ts'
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

test('chat, screenshots and telemetry never replace a real blocking reason',()=>{
 const t={status:'blocked',log:[{by:'Office',text:'Unity MCP was unavailable.'},{by:'Rowan help',text:'Rate limit reached'},{by:'System',text:'Sign-in required'},{by:'Unity QA',text:'No test results'}]} as Task
 assert.equal(failureReason(t),'Unity MCP was unavailable.')
 assert.equal(displayStatus(t),'Waiting for Unity')
 assert.equal(displayStatus({...t,status:'draft'}),'Waiting for your approval')
 assert.equal(displayStatus({...t,status:'paused'}),'Ready to resume')
 assert.equal(displayStatus({...t,canRestoreReview:true}),'Saved review available')
})
test('structured dependencies take priority over draft status',()=>{
 const t={status:'draft',log:[],recovery:{code:'dependency',title:'Awaiting earlier approval',detail:'shared.ts'}} as unknown as Task
 assert.equal(displayStatus(t),'Waiting for another assignment')
 assert.equal(blocker(t)?.title,'Awaiting earlier approval')
 assert.equal(failureReason(t),'shared.ts')
})
test('setup and active jobs have distinct recovery messages',()=>{
 const t={status:'blocked',log:[{by:'Office',text:'Enable Audio production and add a designer.'}]} as Task
 assert.match(blocker(t)!.next,/Plugins/)
 t.log[0].text='Another writer is active'
 assert.equal(displayStatus(t),'Waiting for another assignment')
 t.log[0].text='Protected pending or ignored files'
 assert.match(blocker(t)!.next,/earlier assignment/)
})
