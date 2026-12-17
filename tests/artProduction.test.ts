import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import png from 'pngjs'
import {Service} from '../server/service.ts'
import {art} from '../server/art.ts'
import {imageOutput} from '../server/artCodex.ts'
import {importedSpriteMeta} from '../server/artMetadata.ts'
import {checkArtwork,uri} from '../server/artFiles.ts'
import {readiness} from '../server/recovery.ts'
import {applyArt} from '../server/artTransfer.ts'
import {applyChanges,capture,diff} from '../server/changes.ts'
import type {Task} from '../src/domain.ts'
import type {ArtStudioState} from '../src/artTypes.ts'

function sample(index:number){
 const image=new png.PNG({width:10,height:12})
 for(let i=0;i<image.data.length;i+=4)image.data.set([i%255,index,120,255],i)
 return png.PNG.sync.write(image)
}
test('Only typed image output is accepted and arbitrary paths are rejected',()=>{
 assert.throws(()=>imageOutput({type:'agentMessage',result:sample(1).toString('base64')},''))
 assert.throws(()=>imageOutput({type:'imageGeneration',savedPath:'unrelated.png'},''))
 assert.deepEqual(imageOutput({type:'imageGeneration',result:sample(1).toString('base64')},''),sample(1))
})
test('Per-image reviews persist, do not regenerate accepted siblings and bind only selected hashes',async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'art-test-'))
 const root=join(tmp.path,'Example'),data=join(tmp.path,'private')
 mkdirSync(join(root,'Assets'),{recursive:true})
 writeFileSync(join(root,'ref.png'),sample(2))
 let service=new Service(data,()=>{})
 const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
 const prompts:string[]=[]
 const request=async(mode:string,args={})=>await art(service.work,{project,mode,...args},async(prompt,refs)=>{
   assert.ok(refs.length)
   prompts.push(prompt)
   return sample(prompts.length+10)
 }) as ArtStudioState
 try{
   assert.equal((await request('status')).enabled,false)
   await request('enable',{enabled:true})
   await assert.rejects(request('create',{names:['A'],brief:'B',references:['../ref.png']}))
   const start={names:['A','B','C'],brief:'Original drawings',references:['ref.png']}
   let batch=(await request('create',start)).batches[0]
   const [a,b,c]=batch.items
   const update=async(mode:string,body={})=>batch=(await request(mode,{batch:batch.id,revision:batch.revision,...body})).batches[0]
   await assert.rejects(update('generate',{items:[{item:a.id}]}))
   assert.equal(prompts.length,0)
   await update('generate',{confirm:true,items:[{item:a.id},{item:b.id}]})
   const original=batch.items[0].versions[0].id
   await update('decide',{item:a.id,decision:'approved',version:original})
   await update('decide',{item:c.id,decision:'skip'})
   await update('generate',{confirm:true,items:[{item:a.id,version:original,note:'more gold'},{item:b.id,version:batch.items[1].versions[0].id,note:'less sky'}]})
   assert.ok(prompts[2].includes('more gold')&&!prompts[2].includes('less sky'))
   assert.ok(prompts[3].includes('less sky')&&!prompts[3].includes('more gold'))
   assert.equal(batch.items[0].selected,original)
   assert.equal(batch.items[2].versions.length,0)
   await assert.rejects(request('approveRemaining',{batch:batch.id,revision:1}))
   service.db.close();service=new Service(data,()=>{})
   assert.deepEqual((await request('status')).batches[0],batch)
   await update('approveRemaining')
   const body={mode:'integrate',project,batch:batch.id,revision:batch.revision}
   const task=await art(service.work,body) as Task
   const t=service.db.task(task.id)
   assert.equal(t.art!.files.length,2)
   assert.equal(t.art!.files[0].version,original)
   assert.equal((await art(service.work,{...body,revision:batch.revision+1}) as Task).id,task.id)
   assert.deepEqual(readdirSync(join(root,'Assets')),[])
   assert.deepEqual(readiness(service.work,t,t.revision),{})
   const p=service.db.project(project)
   const file=t.plans.at(-1)!.files[0]
   const baseline=capture(root,[file])
   assert.throws(()=>applyArt(service.db,p,t,()=>{throw Error('Stop')}))
   assert.deepEqual(readdirSync(join(root,'Assets')),[])
   const receipt=applyArt(service.db,p,t,()=>applyChanges(root,baseline,[{path:file,content:'{}'}]))
   const dest=join(root,t.art!.files[0].path)
   assert.deepEqual(readFileSync(dest),sample(11))
   const before=diff(root,receipt)
   assert.ok(before.includes('PinewaterArt'))
   const first=t.art!.files[0]
   const metadata=receipt.assets!.find(a=>a.path===first.path+'.meta')!
   const expanded=importedSpriteMeta(first.guid,['DefaultTexturePlatform','Standalone','Android','iOS'])
   writeFileSync(dest+'.meta',expanded.replaceAll('\n','\r\n'))
   assert.equal(diff(root,receipt),before)
   assert.throws(()=>checkArtwork(root,[metadata]),/Unity artwork changed/)
   assert.throws(()=>checkArtwork(root,[...receipt.assets!,{...metadata,hash:'0'.repeat(64)}]),/Unity artwork changed/)
   for(const bad of [
     expanded.replace(first.guid,'0'.repeat(32)),expanded.replace('filterMode: 0','filterMode: 1'),
     expanded.replace('textureCompression: 0','textureCompression: 1'),expanded.replace('overridden: 0','overridden: 1'),
     expanded+'  unknownField: 1\n',expanded.replace('spriteMode: 1','spriteMode: 2'),
     importedSpriteMeta(first.guid,['DefaultTexturePlatform','Android','Android'])
   ]){
     writeFileSync(dest+'.meta',bad)
     assert.throws(()=>diff(root,receipt),/Unity artwork changed/)
   }
   writeFileSync(dest+'.meta',expanded)
   assert.equal(diff(root,receipt),before)
   writeFileSync(dest,sample(7))
   assert.throws(()=>diff(root,receipt))
 }finally{service.db.close()}
})
test('Failures stop queued generation and never silently repeat paid work',async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'art-stopped-'))
 const root=join(tmp.path,'Example')
 mkdirSync(root)
 const service=new Service(join(tmp.path,'private'),()=>{})
 try{
   const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
   await art(service.work,{project,mode:'enable',enabled:true})
   const batch=(await art(service.work,{project,mode:'create',names:['First','Second','Third'],brief:'Morning'}) as ArtStudioState).batches[0]
   const items=batch.items.map(i=>({item:i.id}))
   let calls=0
   const body={project,mode:'generate',batch:batch.id,revision:batch.revision,items,confirm:true}
   const result=await art(service.work,body,async()=>{calls++;if(calls===2)throw Error('Unavailable');return sample(1)}) as ArtStudioState
   assert.equal(calls,2)
   assert.equal(result.batches[0].items[0].versions.length,1)
   assert.match(result.batches[0].items[2].error!,/Not started/)
   await assert.rejects(art(service.work,body,async()=>{calls++;return sample(1)}))
   assert.equal(calls,2)
   const retry=result.batches[0]
   const imported=await art(service.work,{project,mode:'import',batch:retry.id,revision:retry.revision,item:items[1].item,data:uri(sample(3))}) as ArtStudioState
   assert.equal(imported.batches[0].items[1].versions[0].source,'import')
 }finally{service.db.close()}
})
