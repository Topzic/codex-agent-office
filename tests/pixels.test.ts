import test from 'node:test'
import {pixelGroups} from '../src/pixelGroups.ts'
import {expandSprite} from '../server/pixelGroups.ts'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import png from 'pngjs'
import {Service} from '../server/service.ts'
import {art} from '../server/art.ts'
import {normalizeDrawing,executable,inspectPixels,pixelSize} from '../server/pixels.ts'
import type {ArtStudioState} from '../src/artTypes.ts'

test('pixel art requests and imports enforce the native grid and binary alpha',()=>{
 assert.equal(pixelSize('Native 32×32 pixel art'),32)
 assert.equal(pixelSize('a landscape illustration'),undefined)
 assert.throws(()=>pixelSize('16x32 pixel art'))
 const image=new png.PNG({width:32,height:32})
 for(let i=0;i<16;i++)image.data.set([20+i*10,100,64,255],4*(33+i))
 const bytes=()=>png.PNG.sync.write(image)
 assert.deepEqual(inspectPixels(bytes(),32).bounds,[1,1,16,1])
 assert.throws(()=>inspectPixels(bytes(),16))
 image.data[3]=128
 assert.throws(()=>inspectPixels(bytes(),32),/transparent/)
})
test('Aseprite renders a layered sample and waits for approval before the next sprite',{skip:!executable()},async()=>{
 using temp=mkdtempDisposableSync(join(tmpdir(),'pixel-test-'))
 const root=join(temp.path,'art')
 mkdirSync(root)
 const service=new Service(join(temp.path,'office'),()=>{})
 try{
  const project=(service.command('add',{root,preset:'game'}) as {id:string}).id
  const call=async(mode:string,args={})=>await art(service.work,{project,mode,...args}) as ArtStudioState
  await call('pixelEnable',{enabled:true})
  const created=await call('create',{names:['A','B','C'],brief:'32x32 pixel art'})
  const batch=created.batches[0]
  let calls=0
  service.work.run=async()=>{calls++;return JSON.stringify({palette:['#562b21','#ff9900','#33cc22','#ffffff'],layers:[{name:'Outline',rows:['...1111111','...1111111','...1111111']},{name:'Light',rows:['....234']}]})}
  const generate=(i:number)=>call('generate',{batch:batch.id,revision:batch.revision,confirm:true,items:[{item:batch.items[i].id}]})
  await assert.rejects(generate(1),/first sample/)
  assert.equal(calls,0)
  const saved=(await generate(0)).batches[0]
  const first=saved.items[0],v=first.versions[0]
  assert.ok(v,first.error)
  assert.equal(v.width,32)
  assert.equal(v.colors?.length,4)
  const binary=await art(service.work,{mode:'pixelSource',project,batch:batch.id,item:first.id,version:v.id})
  assert.equal(Buffer.from(String(binary),'base64').readUInt16LE(4),0xa5e0)
  assert.equal(calls,1)
  assert.equal(saved.items[1].versions.length,0)
  const approved=await call('decide',{batch:batch.id,revision:saved.revision,item:first.id,decision:'approved',version:v.id})
  const valid=service.work.run
  let attempts=0
  service.work.run=async(...args)=>{
    if(++attempts>1)return valid(...args)
    args[3]('done',{input:100,output:50})
    return JSON.stringify({palette:{A:'#332211',B:'#ff0000',C:'#0000ff',D:'#998855'},
      parts:{base:{name:'Plate',rows:['AAAAAAA','AAAAAAA','AAAAAAA']}},
      sprites:[{id:2,layers:['base',{name:'Detail',rows:['.BCD']}]},{id:1,layers:['missing','base']}]})
  }
  const result=(await call('generate',{batch:batch.id,revision:approved.batches[0].revision,confirm:true,items:saved.items.slice(1).map(i=>({item:i.id}))})).batches[0]
  assert.equal(attempts,1)
  assert.equal(service.db.get<unknown[]>('artUsage:'+project,[]).length,1)
  assert.match(result.items[1].error!,/shared layer/)
  assert.equal(result.items[2].versions.length,1)
  assert.equal(result.items[0].selected,v.id)
  const retry=(await call('generate',{batch:batch.id,revision:result.revision,confirm:true,items:[{item:result.items[1].id}]})).batches[0]
  assert.equal(attempts,2)
  assert.equal(retry.items[1].versions.length,1)
  assert.equal(retry.items[2].versions[0].id,result.items[2].versions[0].id)
 }finally{service.db.close()}
})

test('normalizes keyed palettes and repairs only supported gaps',()=>{
 const make=(row:string)=>normalizeDrawing(32,{palette:{R:'ff1234',B:'#123456'},layers:[{name:'food',rows:[row]}]}).layers[0].rows[0]
 assert.equal(make(' rORb0'),'.1112.')
 assert.throws(()=>make('ROB'),/neighbor/)
 assert.equal(make('..'+'R'.repeat(32)),'1'.repeat(32))
 assert.throws(()=>make('R'.repeat(33)),/exceed/)
})

test('request groups respect canvas limits, related subjects and revision boundaries',()=>{
 const rows=['Lake','Spring','Berry Pie','Apple Pie','Meat Pie'].map(name=>({item:{name}}))
 assert.deepEqual(pixelGroups(rows,32).map(g=>g.length),[2,3])
 assert.ok(pixelGroups(rows,48).every(g=>g.length<=2))
 assert.equal(pixelGroups(rows,64).length,5)
 assert.deepEqual(pixelGroups([rows[0],{...rows[1],version:'prior'},...rows.slice(2)],32).map(g=>g.length),[1,1,3])
})
test('named reusable layers expand independently and reject duplicate response IDs',()=>{
 const layer={name:'Base',rows:['AA']}
 const data={palette:{A:'#112233',B:'#ffff00'},parts:{base:layer},sprites:[
   {id:1,layers:['base',{name:'Light',rows:['B']}]},{id:2,layers:['base',{name:'Shade',rows:['.B']}]}]}
 const a=expandSprite(32,data,1),b=expandSprite(32,data,2)
 assert.deepEqual(a.layers[0],b.layers[0])
 assert.notDeepEqual(a.layers[1],b.layers[1])
 assert.throws(()=>expandSprite(32,{...data,sprites:[...data.sprites,data.sprites[1]]},2),/ambiguous/)
})
