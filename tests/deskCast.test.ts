import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deskCast} from '../src/deskCast.ts'
import {customTeam,rolesFor} from '../src/roles.ts'
import {schedule} from '../src/view.ts'
import type {Chat} from '../src/chatTypes.ts'

const chat:Chat={id:'c',project:'p',phase:'working',title:'Studio',plan:false,updated:1,active:['Rowan'],tasks:[],
  messages:[{id:'1',kind:'message',by:'Director',at:1,text:'Fix the inventory menu layout'}]}
test('Rowan code and interface work animates desks without changing chat participants',()=>{
 const team=rolesFor('game')
 const cast=deskCast(chat,team)
 assert.deepEqual(cast,new Set(['Rowan','June','Theo']))
 assert.deepEqual(chat.active,['Rowan'])
 assert.deepEqual(deskCast({...chat,phase:'reviewing'},team),new Set(['Rowan','Arun']))
 for(const phase of ['idle','waiting','queued','paused'] as const)assert.equal(deskCast({...chat,phase},team).size,0)
})
test('custom employees use their own roles and avatar desks, even with no standard programmer',()=>{
 const team=customTeam(['Rowan'],[{name:'Sam',role:'Developer',description:'Writes software'},{name:'Bee',role:'Composer',description:'Music'}],'game')
 const cast=deskCast({...chat,live:'Fix audio playback'},team)
 assert.deepEqual(cast,new Set(['Rowan','Sam','Bee']))
 const desks=schedule(team.map(r=>({...r,state:cast.has(r.name)?'working':'idle'})))
 assert.equal(desks.flat().filter(r=>r?.state==='working').length,3)
})
test('named staff, current file and live participants override older chat topics',()=>{
 const team=rolesFor('game')
 const cast=deskCast({...chat,active:['Rowan','Ada'],live:'Maya is helping',messages:[...chat.messages,
 {id:'2',kind:'progress',by:'Rowan',at:2,text:'Edited Assets/Store.cs'}]},team)
 assert.deepEqual(cast,new Set(['Rowan','Ada','Maya','Theo']))
 assert.deepEqual(deskCast({...chat,phase:'thinking',messages:[]},team),new Set(['Rowan']))
})
