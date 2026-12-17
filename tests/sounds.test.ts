import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdtempDisposableSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Service} from '../server/service.ts'
import {sounds,recipe} from '../server/sounds.ts'
import type {Studio} from '../src/soundTypes.ts'

test('sound recipes only allow known sources, bounded controls and explicit model access',()=>{
 const base={name:'Call',source:'synth'}
 assert.throws(()=>recipe({...base,source:'creature',gesture:'../bad'},[],false))
 assert.throws(()=>recipe({...base,source:'creature',gesture:'grunt',breath:3},[],false))
 assert.equal(recipe({...base,source:'creature',gesture:'rumble',textures:['../file']},[],false).textures,undefined)
 for(const r of [{source:'../a'},{source:'stable',prompt:'bird'},{step:1},{pitch:90},{gain:NaN},{cutoff:-2},{duration:6},{seed:1.2},{notes:[20000]}]){
   assert.throws(()=>recipe({...base,...r},[],false))
 }
 assert.equal(recipe({...base,source:'Trail-A',step:0},['Trail-A'],false).step,0)
 assert.equal(recipe({...base,source:'stable',prompt:'bird'},[],true).prompt,'bird')
})
test('project batches isolate preview files and export only the chosen revision', {skip:!existsSync('runtime/sound-python.local')},async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'office-audio-'))
 const root=join(tmp.path,'Demo'),other=join(tmp.path,'Other')
 mkdirSync(root);mkdirSync(other)
 const service=new Service(join(tmp.path,'store'),()=>{})
 try{
   const add=(root:string)=>(service.command('add',{root,preset:'game'}) as {id:string}).id
   const project=add(root),second=add(other)
   const call=async(mode:string,body={})=>await sounds(service.work,{mode,project,...body}) as Studio
   const brief='Magic'
   await assert.rejects(call('render',{brief}))
   await call('enable',{enabled:true})
   let calls=0
   service.work.run=async(_,prompt)=>{
     calls++
     if(calls===2){
       assert.match(prompt,/Second/)
       assert.doesNotMatch(prompt,/First cue/)
     }
     return JSON.stringify({clips:(calls===1?['First cue','Second']:['Softer']).map(name=>({source:'synth',name}))})
   }
   const a=await call('render',{brief,designer:true})
   const batch=a.batches[0].id
   const originalClips=(await call('status')).batches[0].clips
   const archived=(await call('archive',{batch,archived:true})).batches[0]
   assert.equal(archived.archived,true)
   assert.equal(service.state().pendingAudio?.length,0)
   assert.equal(service.state().archivedAudio?.[0].id,batch)
   await assert.rejects(call('archive',{batch,archived:false}))
   const restored=(await call('archive',{batch,archived:false,revision:archived.revision})).batches[0]
   assert.equal(service.state().pendingAudio?.length,1)
   assert.equal(service.state().archivedAudio?.length,0)
   assert.deepEqual(restored.clips,originalClips)
   await assert.rejects(call('listen',{batch,index:0,project:second}))
   await assert.rejects(call('approve',{batch,revision:restored.revision,selected:[9]}))
   const saved=(await call('approve',{batch,revision:restored.revision,selected:[0],feedback:'softer'})).batches[0]
   assert.deepEqual(readdirSync(saved.folder!).sort(),['1-First-cue.wav','manifest.json'])
   const file=join(saved.folder!,saved.clips[0].file!)
   const original=readFileSync(file)
   await assert.rejects(call('approve',{batch,revision:saved.revision,selected:[1]}))
   const revised=await call('render',{batch,revision:saved.revision,brief:'softer',designer:true})
   assert.equal(revised.batches[0].clips.length,1)
   assert.deepEqual(readFileSync(file),original)
   const changed=revised.batches[0].id
   // A corrupted preview must never be promoted.
   writeFileSync(join(service.db.dir,'sounds',project,changed,'0.wav'),'invalid')
   await assert.rejects(call('approve',{batch:changed,selected:[0]}))
   const mix=await call('render',{brief:'Animal cues',recipes:['rumble','grunt','squeal'].map(gesture=>({source:'creature',gesture,name:gesture}))})
   const id=mix.batches[0].id
   await assert.rejects(call('approve',{batch:id,selected:[0],revise:[0,1]}))
   await assert.rejects(call('approve',{batch:id,selected:[0],revise:[9]}))
   const choice=(await call('approve',{batch:id,selected:[0],revise:[1]})).batches[0]
   assert.deepEqual(choice.clips.map(c=>c.decision),['approved','revise','skip'])
   assert.deepEqual(readdirSync(choice.folder!).sort(),['1-rumble.wav','manifest.json'])
   service.work.run=async(_,prompt)=>{
     assert.match(prompt,/For creature vocals/)
     const list=JSON.parse(prompt.split('one replacement per take: ')[1].split('\n')[0])
     assert.deepEqual(list.map((r:{name:string})=>r.name),['grunt'])
     return JSON.stringify({clips:[{name:'Fresh grunt',source:'creature',gesture:'grunt',breath:.8}]})
   }
   const retry=await call('render',{brief:'Softer',batch:id,designer:true})
   assert.equal(retry.batches[0].clips.length,1)
   assert.equal(retry.batches[0].clips[0].recipe.name,'Fresh grunt')
   assert.deepEqual(readdirSync(choice.folder!).sort(),['1-rumble.wav','manifest.json'])
   assert.deepEqual(readdirSync(root),[])
 }finally{service.db.close()}
})
test('Rowan can route twelve private previews to the designer only after approval',{skip:!existsSync('runtime/sound-python.local')},async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'office-design-'))
 const root=join(tmp.path,'Demo')
 mkdirSync(root)
 const service=new Service(join(tmp.path,'store'),()=>{})
 try{
   const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
   await sounds(service.work,{mode:'enable',enabled:true,project})
   let calls=0
   service.work.run=async(_,prompt)=>{
     if(++calls===1){
       assert.match(prompt,/choose kind "audio"/)
       return JSON.stringify({kind:'audio',agents:['Ben'],body:'Twelve cues',count:12,stable:true,files:[]})
     }
     assert.match(prompt,/exactly 12/)
     return JSON.stringify({clips:Array.from({length:12},(_,i)=>({source:'synth',name:'Cue '+i,notes:[300+i*30]}))})
   }
   const {id}=service.command('request',{project,request:'Produce twelve cues'}) as {id:string}
   const ready=async()=>{
     for(let i=0;i<500&&service.work.jobs.has(id);i++)await new Promise(r=>setTimeout(r,30))
     return service.db.task(id)
   }
   const t=await ready(),plan=t.plans[0]
   assert.equal(t.status,'draft',t.log.at(-1)?.text)
   assert.equal(plan.stable,false)
   assert.equal(calls,1)
   assert.throws(()=>service.command('approve',{id,revision:t.revision,plan:{...plan,stable:true}}))
   service.command('approve',{id,revision:t.revision,plan})
   const done=await ready()
   assert.equal(done.status,'completed',done.log.at(-1)?.text)
   const a=await sounds(service.work,{mode:'status',project}) as Studio
   assert.equal(a.batches[0].id,done.productionBatch)
   assert.equal(a.batches[0].clips.length,12)
   assert.equal(a.batches[0].folder,undefined)
   assert.equal(calls,2)
   const revision=await sounds(service.work,{mode:'render',project,batch:done.productionBatch,redo:true,brief:'Second pass',recipes:a.batches[0].clips.map(c=>c.recipe)}) as Studio
   assert.equal(revision.batches.length,1)
   assert.equal(revision.batches[0].origin,done.productionBatch)
   await assert.rejects(sounds(service.work,{mode:'approve',project,batch:done.productionBatch,selected:[0]}))
   assert.deepEqual(readdirSync(root),[])
 }finally{service.db.close()}
})
