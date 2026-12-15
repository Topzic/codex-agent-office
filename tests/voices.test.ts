import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,assignVoices,selectVoice} from '../src/voices.ts'
import {rolesFor} from '../src/roles.ts'

const roles=rolesFor('game')
const ids=roles.map((_,i)=>'voice-'+i)
test('voice assignment covers a full team once and survives reorder and staff changes',()=>{
 const cfg=assignVoices(defaults,roles,ids)
 assert.equal(defaults.enabled,false)
 assert.deepEqual(defaults.voices,{})
 assert.deepEqual(new Set(Object.values(cfg.voices)),new Set(ids))
 assert.equal(assignVoices(cfg,[...roles].reverse(),ids),cfg)
 const custom=[{...roles[0],name:'Ivy'},...roles.slice(1)]
 const next=assignVoices(cfg,custom,ids)
 assert.equal(next.voices.Ivy,cfg.voices.Rowan)
 assert.equal(assignVoices(next,roles,ids),next)
})
test('selecting another voice swaps owners and repairs duplicate or obsolete voices',()=>{
 const cfg=assignVoices(defaults,roles,ids)
 const next=selectVoice(cfg,roles,'Rowan',cfg.voices.Ada)
 assert.equal(next.voices.Ada,cfg.voices.Rowan)
 assert.equal(next.voices.Rowan,cfg.voices.Ada)
 next.voices.June=next.voices.Ada
 next.voices.Theo='removed'
 assert.deepEqual(new Set(Object.values(assignVoices(next,roles,ids).voices)),new Set(ids))
})
