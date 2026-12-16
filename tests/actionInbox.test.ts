import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inbox} from '../src/inbox.ts'
import type {Source,AudioItem,Category} from '../src/inboxTypes.ts'

const task=(id:string,status:string,updated=1,more:Partial<Source>={}):Source=>({
  id,project:'desk',title:'Brief '+id,status,owner:'Editor',updated,reason:'Review '+id,...more
})
const sound=(id:string,pending=true,updated=9):AudioItem=>({
  id,project:'desk',title:'Sounds '+id,owner:'Producer',updated,pending
})

test('inbox prioritizes dependencies, approvals, tests, pauses and sounds with newest items first',()=>{
 const tasks=[task('a','draft'),task('b','decision',2),task('c','implemented'),task('d','paused',10),
    task('e','blocked',7),task('f','draft',2,{needsPlaytest:true,dependency:true}),task('g','blocked',6,{needsPlaytest:true})]
 const audio=[sound('g'),sound('h',false)]
 const copy=structuredClone({tasks,audio})
 const items=inbox(tasks,audio,'','all')
 assert.deepEqual(items.map(i=>i.category+' '+i.id),['blocked e','blocked f','approval b','approval a','playtest g','playtest c','paused d','audio g'])
 for(const item of items){
   const source=item.category==='audio'?audio[0]:tasks.find(t=>t.id===item.id)!
   assert.equal(item.owner,source.owner)
   assert.equal(item.title,source.title)
   if('reason' in source)assert.equal(item.reason,source.reason)
   assert.ok(item.action.trim()&&item.reason.trim())
 }
 for(const category of ['blocked','playtest','audio','paused','approval'] as Category[]){
   assert.deepEqual(inbox(tasks,audio,'desk',category),items.filter(i=>i.category===category))
 }
 assert.deepEqual({tasks,audio},copy)
})
test('inbox drops stale snapshots before applying category, trash and pending filters',()=>{
 const tasks=[task('a','completed',4),task('a','paused'),task('b','paused'),task('b','draft',4,{trashed:true}),task('c','draft',3),task('c','paused')]
 const audio=[sound('a',false,12),sound('a')]
 assert.deepEqual(inbox(tasks,audio,'','paused'),[])
 assert.deepEqual(inbox(tasks,audio,'','all').map(i=>i.id),['c'])
})
test('inbox isolates projects and separates sound and assignment keys',()=>{
 const tasks=[task('a','decision'),task('a','draft',2,{project:'other'}),task('a','decision',3,{project:'other'})]
 const audio=[sound('a')]
 assert.equal(inbox(tasks,audio,'','all').length,3)
 assert.deepEqual(inbox(tasks,audio,'other','all').map(i=>i.updated),[3])
 assert.equal(inbox(tasks,audio,'desk','all').length,2)
 assert.deepEqual(inbox(tasks,audio,'absent','all'),[])
})
test('inbox excludes in-flight, unknown, terminal and trashed states even when recovery flags linger',()=>{
 const tasks=['planning','running','reviewing','working','completed','cancelled','unknown'].map(s=>task(s,s,1,{dependency:true,needsPlaytest:true}))
 tasks.push(task('trash','blocked',1,{trashed:true}))
 assert.deepEqual(inbox(tasks,[],'','all'),[])
 assert.deepEqual(inbox([],[],'','all'),[])
})
