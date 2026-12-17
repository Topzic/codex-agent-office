import test from 'node:test'
import assert from 'node:assert/strict'
import {getQuickJS} from 'quickjs-emscripten'
import {evaluateCheck,proposedCheck} from '../server/localCheck.ts'

test('employee checks execute only selected text without host capabilities and stop loops',async()=>{
 await getQuickJS()
 const baseline={root:'',git:null,files:[{path:'A',mode:0,content:'one two'},{path:'B',mode:0,content:'three'}]}
 const run=(script:string)=>evaluateCheck({script,paths:['A']},baseline)
 assert.equal(run('return files.A.split(" ").length'), '2')
 assert.equal(run('return [typeof files.B,typeof process,typeof require,typeof fetch].join(",")'),'undefined,undefined,undefined,undefined')
 assert.equal(proposedCheck({paths:['../other'],script:'return 5'},['A']),undefined)
 assert.throws(()=>run('while(true){}'),/isolated check/)
 assert.throws(()=>run('return require("fs")'),/isolated check/)
})
