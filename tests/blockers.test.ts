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
