import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdtempDisposableSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {Service} from '../server/service.ts'
import {sounds,recipe} from '../server/sounds.ts'
import type {Studio} from '../src/soundTypes.ts'

test('audio desk keeps individual choices, isolated drafts, prior versions and immutable exports',async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'office-takes-'))
 const root=join(tmp.path,'Demo')
 mkdirSync(root)
 const service=new Service(join(tmp.path,'store'),()=>{})
 try{
   const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
   const call=async(mode:string,body={})=>await sounds(service.work,{mode,project,...body}) as Studio
   await call('enable',{enabled:true})
   const batch=randomUUID(),dir=join(service.db.dir,'sounds',project,batch)
   mkdirSync(dir)
   const clips=[0,1,2,3].map(i=>{
     const wav=Buffer.alloc(140)
     wav.write('RIFF');wav.write('WAVE',8)
     wav.writeUInt16LE(1,22);wav.writeUInt32LE(48000,24);wav.writeUInt16LE(24,34)
     wav.writeUInt16LE(i,48)
     writeFileSync(join(dir,i+'.wav'),wav)
     return {recipe:recipe({name:'Tone '+i,source:'synth'},[],false),hash:createHash('sha256').update(wav).digest('hex')}
   })
   service.db.put('sounds:'+project,[{id:batch,at:Date.now(),clips,brief:'Four short tones'}])
   assert.equal((await call('preference',{preference:'Gentle sounds',expected:''})).preference,'Gentle sounds')
   await assert.rejects(call('preference',{expected:'',preference:'Brighter'}))
   const picked=(await call('pick',{batch,index:0,choice:'approved',versionHash:clips[0].hash})).batches[0]
   assert.equal(picked.clips[0].decision,'approved')
   assert.equal(picked.clips[1].decision,undefined)
   await assert.rejects(call('pick',{batch,index:1,choice:'approved'}),/changed/)
   await assert.rejects(call('pick',{batch,index:0,choice:'skip',revision:1}),/pending/)
   await assert.rejects(call('approve',{batch,revision:1,selected:[1]}),/Keep approved/)
   await assert.rejects(call('approve',{batch,revision:1,selected:[0],revise:[1],notes:{2:'wrong'}}))
   const exported=(await call('approve',{batch,revision:1,selected:[0,3],revise:[1],feedback:'soft',notes:{1:'a little longer'}})).batches[0]
   assert.deepEqual(exported.clips.map(c=>c.decision),['approved','revise','skip','approved'])
   assert.equal(exported.clips[1].feedback,'a little longer')
   assert.equal(exported.clips[0].feedback,undefined)
   await assert.rejects(call('approve',{batch,selected:[1],revision:1}))
 }finally{service.db.close()}
})

test('multi-item audio revisions match notes to slots, carry other picks forward and restore without model calls',{skip:!existsSync('runtime/sound-python.local')},async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'office-revise-'))
 const root=join(tmp.path,'Demo')
 mkdirSync(root)
 const service=new Service(join(tmp.path,'store'),()=>{})
 try{
   const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
   const call=async(mode:string,body={})=>await sounds(service.work,{mode,project,...body}) as Studio
   await call('enable',{enabled:true})
   const original=(await call('render',{brief:'Soft UI cues',recipes:[0,1,2,3].map(i=>({source:'synth',name:'Cue '+i,notes:[130*i+380]}))})).batches[0]
   const batch=original.id
   await call('pick',{batch,index:0,choice:'approved'})
   const payload={batch,revision:1,designer:true,redo:true,brief:'Quiet',notes:{1:'Lower',3:'Shorter'},revise:[1,3]}
   let calls=0
   service.work.run=async(_,prompt)=>{
     calls++
     assert.match(prompt,/Original production brief: Soft UI cues/)
     const list=JSON.parse(prompt.split('one replacement per take: ')[1].split('\n')[0])
     assert.deepEqual(list.map((r:{slot:number;change:string})=>[r.slot,r.change]),[[1,'Lower'],[3,'Shorter']])
     return JSON.stringify({clips:[{slot:3,name:'Short',source:'synth'},{slot:1,name:'Low',source:'synth'}]})
   }
   await assert.rejects(call('render',{...payload,revise:[0]}))
   const revised=(await call('render',payload)).batches[0]
   await assert.rejects(call('render',payload))
   assert.deepEqual(revised.clips.map(c=>c.recipe.name),['Cue 0','Low','Cue 2','Short'])
   assert.equal(revised.clips[0].decision,'approved')
   assert.equal(revised.clips[2].hash,original.clips[2].hash)
   assert.equal(revised.clips[1].history?.[0].notes,'Lower')
   assert.equal(revised.clips[3].history?.[0].notes,'Shorter')
   const from={batch:revised.id,index:1,version:0}
   assert.equal(typeof await call('listen',from),'string')
   await assert.rejects(call('restore',from))
   const restored=(await call('restore',{...from,confirm:true})).batches[0]
   assert.equal(restored.clips[1].hash,original.clips[1].hash)
   assert.equal(restored.clips[1].history?.length,2)
   assert.equal(restored.clips[0].decision,'approved')
   assert.equal(calls,1)
 }finally{service.db.close()}
})
