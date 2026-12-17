import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdtempDisposableSync,mkdirSync,realpathSync,readdirSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import png from 'pngjs'
import type {ArtStudioState} from '../src/artTypes.ts'
import type {Project} from '../src/domain.ts'
import type {Studio} from '../src/soundTypes.ts'
import {art} from '../server/art.ts'
import {sounds} from '../server/sounds.ts'
import {Store,type RecordTask} from '../server/store.ts'
import {Work,profiles} from '../server/work.ts'
import {generate} from '../server/team.ts'
import {produce,selected,installSelection} from '../server/chatCreative.ts'

function fixture(){
  const tmp=mkdtempDisposableSync(join(tmpdir(),'chat-previews-'))
  const root=join(realpathSync.native(tmp.path),'Example')
  mkdirSync(join(root,'Assets'),{recursive:true})
  const db=new Store(join(tmp.path,'data'))
  const p:Project={id:randomUUID(),name:'Example',root,preset:'game',profile:'Demo'}
  db.put('projects',[p])
  generate(profiles(db,p.id),p.root,p.preset,p.profile)
  const work=new Work(db,()=>{},async()=>{throw Error('Unexpected model call.')})
  const task:RecordTask={id:randomUUID(),chatId:randomUUID(),project:p.id,created:1,updated:1,status:'working',
    request:'Make preview assets',revision:1,plans:[],active:[],log:[],tags:[],pin:false,favorite:false}
  db.save(task)
  const control=new AbortController()
  work.jobs.set('thread:'+task.chatId,{project:p.id,stop:control})
  work.jobs.set('thread:other',{project:p.id,stop:new AbortController()})
  const gallery=async(mode:string,props={})=>await art(work,{mode,project:p.id,...props}) as ArtStudioState
  const audio=async(mode:string,props={})=>await sounds(work,{mode,project:p.id,...props}) as Studio
  return {work,p,task,control,gallery,audio,[Symbol.dispose]:()=>{db.close();tmp.remove()}}
}
function picture(index:number){
  const image=new png.PNG({width:10,height:12})
  for(let i=0;i<image.data.length;i+=4)image.data.set([i%255,index,120,255],i)
  return png.PNG.sync.write(image)
}

test('chat previews share the existing gallery, require final picks, preserve exact bytes and never repeat',async()=>{
  using f=fixture()
  const {work,p,task,control,gallery}=f
  const input={type:'art' as const,brief:'Forest trail',names:['Pine','Lake']}
  let calls=0
  const request=()=>produce(work,p,task,control,input,async(prompt,images,model,signal)=>{
    assert.equal(signal,control.signal)
    assert.ok(work.jobs.has('art:'+p.id))
    await assert.rejects(gallery('preferences',{style:'late change'}),/active work/)
    return picture(++calls)
  })
  await assert.rejects(request(),/Enable/)
  await gallery('enable',{enabled:true})
  const [first,second]=await Promise.all([request(),request()])
  const {batch}=first
  assert.equal(second.batch,batch)
  assert.equal(calls,2)
  const group=(await gallery('status')).batches[0]
  assert.equal(group.task,task.id)
  assert.equal(selected(work,p,task,'art',batch),false)
  assert.throws(()=>installSelection(work,p,task,'art',batch),/review/)
  const one=(await gallery('decide',{batch,revision:group.revision,item:group.items[0].id,decision:'approved',version:group.items[0].versions[0].id})).batches[0]
  assert.equal(selected(work,p,task,'art',batch),false)
  await gallery('decide',{batch,revision:one.revision,item:group.items[1].id,decision:'skip'})
  assert.equal(selected(work,p,task,'art',batch),true)
  assert.equal(selected(work,p,{...task,chatId:undefined},'art',batch),false)
  assert.equal(selected(work,{...p,id:randomUUID()},task,'art',batch),false)
  assert.deepEqual(readdirSync(join(p.root,'Assets')),[])
  const put=work.db.put.bind(work.db)
  work.db.put=(id,value)=>{
    if(id.includes(':installed:'))throw Error('Interrupted receipt')
    put(id,value)
  }
  assert.throws(()=>installSelection(work,p,task,'art',batch),/Interrupted receipt/)
  work.db.put=put
  assert.deepEqual(readdirSync(join(p.root,'Assets')),[])
  assert.equal((await gallery('status')).batches[0].integration,undefined)
  const summary=installSelection(work,p,task,'art',batch)
  assert.match(summary,/Pine · Assets\/PinewaterArt.*GUID [a-f0-9]{32}/)
  assert.doesNotMatch(summary,/Lake/)
  assert.equal(installSelection(work,p,task,'art',batch),summary)
  const output=join(p.root,'Assets','PinewaterArt','PW_'+group.items[0].id+'.png')
  assert.deepEqual(readFileSync(output),picture(1))
  assert.equal(readdirSync(join(p.root,'Assets','PinewaterArt')).length,2)
  assert.equal((await gallery('status')).batches[0].integration,task.id)
  writeFileSync(output,picture(9))
  assert.throws(()=>installSelection(work,p,task,'art',batch),/changed/)
  assert.deepEqual(readFileSync(output),picture(9))
})

test('failed artwork stays available for repair. Cancellation and unrelated assignments cannot install it',async()=>{
  using f=fixture()
  const {work,p,task,control,gallery}=f
  await gallery('enable',{enabled:true})
  let calls=0
  const {batch,summary}=await produce(work,p,task,control,{type:'art',brief:'A dawn sky',names:['One','Two']},async()=>{
    if(++calls===2)throw Error('Unavailable')
    return picture(1)
  })
  assert.match(summary,/1 of 2.*Unavailable/)
  assert.equal(selected(work,p,task,'art',batch),false)
  const saved=(await gallery('status')).batches[0]
  assert.equal(saved.items[0].versions.length,1)
  assert.equal(saved.items[1].versions.length,0)
  control.abort()
  await assert.rejects(produce(work,p,task,control,{type:'art',brief:'Sky',names:['Three']},async()=>picture(3)),/abort/i)
  work.db.save({...task,status:'cancelled'})
  assert.throws(()=>installSelection(work,p,task,'art',batch),/conversation/)
  assert.deepEqual(readdirSync(join(p.root,'Assets')),[])
})

test('chat sounds use named previews and only install approved exports after pending revisions finish',{skip:!existsSync('runtime/sound-python.local')},async()=>{
  using f=fixture()
  const {work,p,task,control,audio}=f
  await audio('enable',{enabled:true})
  let calls=0
  work.run=async(_,prompt)=>{
    if(++calls===1){
      assert.ok(work.jobs.has('audio:'+p.id))
      assert.match(prompt,/Bell.*Chime/)
      return JSON.stringify({clips:[{name:'One',source:'synth'},{name:'Two',source:'synth'}]})
    }
    return JSON.stringify({clips:[{name:'Chime revised',source:'synth',notes:[392]}]})
  }
  const input={type:'audio' as const,names:['Bell','Chime'],brief:'Interaction notifications'}
  const {batch}=await produce(work,p,task,control,input)
  assert.equal((await produce(work,p,task,control,input)).batch,batch)
  assert.equal(calls,1)
  const preview=(await audio('status')).batches[0]
  assert.equal(preview.chatTask,task.id)
  assert.deepEqual(preview.clips.map(c=>c.recipe.name),input.names)
  await audio('pick',{batch,index:0,choice:'approved'})
  assert.equal(selected(work,p,task,'audio',batch),false)
  const partial=(await audio('approve',{batch,revision:1,selected:[0],revise:[1]})).batches[0]
  assert.equal(selected(work,p,task,'audio',batch),false)
  const revised=(await audio('render',{batch,revision:partial.revision,brief:'Softer',designer:true})).batches[0]
  assert.equal(revised.chatTask,task.id)
  assert.equal(selected(work,p,task,'audio',batch),false)
  await audio('approve',{batch:revised.id,selected:[0]})
  assert.equal(selected(work,p,task,'audio',batch),true)
  const summary=installSelection(work,p,task,'audio',batch)
  assert.match(summary,/Bell.*GUID [a-f0-9]{32}/)
  assert.match(summary,/Chime revised.*Resources key/)
  assert.equal(installSelection(work,p,task,'audio',batch),summary)
  assert.equal(readdirSync(join(p.root,'Assets','PinewaterAudio','Resources')).length,4)
})
