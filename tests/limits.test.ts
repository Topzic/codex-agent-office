import {normalizeLimits} from '../server/limits.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
test('account windows across tiers stay distinct and omit identity and unknown amounts',()=>{
 const row={limitId:'codex',planType:'team',primary:{windowDurationMins:300,usedPercent:25,resetsAt:100},secondary:{windowDurationMins:10080,usedPercent:100},credits:{balance:'12.50'},email:'hidden'}
 const limits=normalizeLimits({rateLimits:row,rateLimitsByLimitId:{codex:row,other:{limitName:'Other',primary:{usedPercent:0}}}})
 assert.equal(limits.plan,'team')
 assert.deepEqual(limits.groups.map(g=>g.windows.map(w=>w.left)),[[75,0],[100]])
 assert.equal(limits.groups[0].windows[0].reset,100000)
 assert.equal(limits.credits,'12.50')
 assert.ok(!JSON.stringify(limits).includes('hidden'))
 assert.deepEqual(normalizeLimits({}).groups,[])
})
