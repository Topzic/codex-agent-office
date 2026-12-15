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
   await assert.rejects(call('listen',{batch,index:0,project:second}))
   await assert.rejects(call('approve',{batch,selected:[9]}))
   const saved=(await call('approve',{batch,selected:[0],feedback:'softer'})).batches[0]
   assert.deepEqual(readdirSync(saved.folder!).sort(),['1-First-cue.wav','manifest.json'])
   const file=join(saved.folder!,saved.clips[0].file!)
   const original=readFileSync(file)
   await assert.rejects(call('approve',{batch,selected:[1]}))
   const revised=await call('render',{batch,brief:'softer',designer:true})
   assert.equal(revised.batches[0].clips.length,1)
   assert.deepEqual(readFileSync(file),original)
   const changed=revised.batches[0].id
   // A corrupted preview must never be promoted.
   writeFileSync(join(service.db.dir,'sounds',project,changed,'0.wav'),'invalid')
   await assert.rejects(call('approve',{batch:changed,selected:[0]}))
   assert.deepEqual(readdirSync(root),[])
 }finally{service.db.close()}
})
