import test from 'node:test'
import assert from 'node:assert/strict'
import type {Baseline} from '../server/changes.ts'
import {expandEdits} from '../server/targeted.ts'

const path='src/test.txt'
const source='\ufeffaaa\r\nbeta\r\ngamma\r\ndelta\nend'
const baseline:Baseline={root:'example',git:null,files:[
  {path,content:source,mode:420},{path:'new.txt',content:null,mode:0}
]}
const apply=(...changes:unknown[])=>expandEdits(baseline,[{path,changes}])[0].content
const change={before:'beta',after:'gamma'}

test('anchors use original text in any order and preserve BOM and untouched line endings',()=>{
  const other={before:'gamma\ndelta',after:'first\nsecond'}
  const expected='\ufeffaaa\r\ngamma\r\nfirst\r\nsecond\nend'
  assert.equal(apply(other,change),expected)
  assert.equal(apply(change,other),expected)
  assert.equal(baseline.files[0].content,source)
  assert.equal(apply({before:'delta\r\nend',after:'x\r\ny'}),source.replace('delta\nend','x\ny'))
  assert.equal(apply({before:'end',after:''}),source.slice(0,-3))
})

test('legacy full replacements and new files work alongside compact changes',()=>{
  const create={path:'new.txt',content:'new'}
  assert.deepEqual(expandEdits(baseline,[{path,content:'full'},create]),[{path,content:'full'},create])
  assert.deepEqual(expandEdits(baseline,[create,{path:'src\\test.txt',changes:[change]}]),
    [create,{path,content:source.replace('beta','gamma')}])
})

test('ambiguous, missing, overlapping, duplicate or malformed changes fail closed',()=>{
  assert.throws(()=>apply({before:'aa',after:'a'}),/ambiguous/i)
  assert.throws(()=>apply({before:'Beta',after:'b'}),/exact match/i)
  assert.throws(()=>apply(change,{before:'eta\ngamma',after:'x'}),/overlap/i)
  assert.throws(()=>apply(change,change),/overlap/i)
  for(const invalid of [null,{},'text',{before:'',after:'add'},{before:'end',after:1},{before:'end',after:'end'}])
    assert.throws(()=>apply(invalid))
  for(const invalid of [null,[],[null],[{path,changes:[]}],[{path,changes:[change],content:'x'}],
    [{path:'new.txt',changes:[change]}],[{path:'outside',changes:[change]}],
    [{path,content:'a'},{path:'src\\test.txt',changes:[change]}]])
    assert.throws(()=>expandEdits(baseline,invalid))
})

import {reviewBrief} from '../server/handoff.ts'
test('tracked changes use literal scoped Git diff and new files get a direct read',()=>{
 const git={top:'example',head:'abc123',index:'',branch:'main',status:'unrelated.txt'}
 const prompt=reviewBrief({baseline:{...baseline,git},patch:'large patch',modes:[],
   edits:[{path,content:'changed'},{path:'new.txt',content:'created'}]})
 assert.match(prompt,/--literal-pathspecs diff .*abc123 -- .*src\/test.txt/)
 assert.match(prompt,/untracked.*new.txt/)
 assert.doesNotMatch(prompt,/large patch|unrelated.txt/)
})
