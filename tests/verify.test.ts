import assert from 'node:assert/strict'
import test from 'node:test'
import {needsResults,outstanding,playtest,savedQA} from '../src/blockers.ts'
import type {Task} from '../src/domain.ts'
test('a repeated checklist cannot start another Unity review',()=>{
 const summary='Pending Unity verification\n| Play Mode | Not executed |\n| Frame budget | Unmeasured |'
 const t={summary,status:'blocked',patch:'change',log:[{by:'Rowan',text:summary}]} as Task
 assert.equal(outstanding(summary).length,2)
 assert.ok(needsResults(t,'Play Mode\nFrame budget'))
 assert.ok(needsResults(t,''))
 assert.equal(needsResults(t,'Play Mode passed with the demo panel.'),false)
})

test('current passed suites prepare playtesting without approving or reusing stale evidence',()=>{
 const summary='Pending Unity verification. Play Mode not run.'
 const result='Unity Edit Mode · today\nProject checks passed.'
 const t={summary,status:'blocked',patch:'change',log:[{by:'Rowan',text:summary},{by:'Unity QA',text:result}]} as Task
 assert.ok(playtest(t))
 t.log.push({by:'Unity',text:'Scene view',at:1,frame:'example'})
 assert.ok(playtest(t))
 assert.ok(needsResults(t,result))
 assert.ok(needsResults(t,''))
 t.log.push({by:'Unity QA',text:result.replace('passed','failed'),at:2})
 assert.equal(playtest(t),false)
 t.log.push({by:'Director',text:'Approved plan 2',at:3})
 assert.equal(savedQA(t),undefined)
})
