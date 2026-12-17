import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import type {Chat} from '../src/chatTypes.ts'
import type {AgentRequest} from '../server/agentSession.ts'
import type {Project} from '../src/domain.ts'
import {Service} from '../server/service.ts'

function setup(){
  const dir=mkdtempDisposableSync(join(tmpdir(),'pine-chat-suite-'))
  const data=join(dir.path,'office')
  const server=new Service(data,()=>{})
  function add(key:string){
    const root=join(dir.path,key)
    mkdirSync(root)
    writeFileSync(join(root,'README.md'),'Existing notes\n')
    return server.command('add',{root,preset:'general'}) as Project
  }
  const p=add('one'),other=add('two')
  const command=(op:string,extra:Record<string,unknown>)=>server.command(op,{project:p.id,...extra}) as Chat
  const send=(message:string,plan=false,extra:Record<string,unknown>={})=>command('chatSend',{message,submissionId:randomUUID(),plan,...extra})
  const get=(id:string)=>server.chats.list().find(c=>c.id===id)!
  async function wait(id:string,phase:Chat['phase']='idle'){
    for(let i=0;i<300;i++){
      const c=get(id)
      if(c.phase===phase&&(!['paused','idle'].includes(phase)||!server.chats.runs.has(id)))return c
      if(c.error&&phase!=='paused')throw Error(c.error)
      await sleep(10)
    }
    throw Error('Did not reach '+phase+' from '+get(id)?.phase)
  }
  return {data,server,p,other,command,send,get,wait,[Symbol.dispose](){server.db.close();dir[Symbol.dispose]()}}
}

const begin=(r:AgentRequest)=>r.tool('begin_task',{kind:'implementation',risk:'routine'})
async function edit(r:AgentRequest,path:string,after:string,before=''){
  const {hash}=JSON.parse(await r.tool('read_source',{path}))
  return r.tool('edit_source',{path,hash,before,after})
}

test('chat keeps discussion task-free, switches modes in one thread, persists the choice and deduplicates a lost response',async()=>{
  using f=setup()
  const calls:string[]=[]
  f.server.chats.turn=async r=>{
    calls.push(r.mode)
    if(calls.length>1)assert.equal(r.thread,'private-codex-thread')
    r.onThread('private-codex-thread')
    r.onUsage({input:40,output:10})
    assert.doesNotMatch(r.instructions,/Do not delegate to additional staff/)
    return {text:'Answer'}
  }
  const ticket=randomUUID()
  const {id}=f.send('What does this do?',false,{submissionId:ticket})
  assert.equal(f.send('What does this do?',false,{submissionId:ticket}).id,id)
  assert.throws(()=>f.send('Another request',false,{submissionId:ticket}),/changed/)
  await f.wait(id)
  assert.equal(f.server.db.project(f.p.id).planMode,false)
  assert.throws(()=>f.command('chatMeta',{id,project:f.other.id,title:'wrong'}))
  f.command('chatMeta',{id,pin:true,favorite:true,title:'Ideas'})
  f.command('setPlanMode',{id,plan:true})
  f.send('What about this idea?',true,{id})
  const saved=await f.wait(id)
  assert.deepEqual(calls,['default','plan'])
  assert.equal(saved.messages.length,4)
  assert.equal(saved.title,'Ideas')
  assert.equal(f.server.db.tasks().length,0)
  assert.equal(f.server.state().talkUsage?.[f.p.id].length,2)
  assert.doesNotMatch(JSON.stringify(f.server.state()),/private-codex-thread|submissions|internal"/)
  f.command('chatMeta',{id,archived:true})
  assert.equal(f.get(id).archived,true)
})

test('plan questions, free answers, revisions and approval are scoped, stable and single use',async()=>{
  using f=setup()
  let turns=0
  f.server.chats.turn=async r=>{
    turns++
    if(r.mode==='plan'){
      await assert.rejects(()=>begin(r),/read-only/)
      await assert.rejects(()=>edit(r,'bad.ts','bad'),/read-only/)
      if(turns===1){
        const response=await r.ask([{id:'color',header:'Color',question:'Which color?'}])
        assert.equal(response.color,'violet')
      }
      return {text:'',plan:'Build color '+turns}
    }
    assert.match(r.prompt,/Edited version/)
    await edit(r,'discovered.ts','export const color="violet"')
    return {text:'Finished'}
  }
  const {id}=f.send('Suggest a color',true)
  const q=(await f.wait(id,'waiting')).question!
  assert.throws(()=>f.command('chatAnswer',{id,questionId:'old',answers:{color:'red'}}))
  f.command('chatAnswer',{id,questionId:q.id,answers:{color:'violet'}})
  assert.throws(()=>f.command('chatAnswer',{id,questionId:q.id,answers:{color:'red'}}))
  const old=(await f.wait(id)).proposal!
  f.send('Revise',true,{id})
  const draft=(await f.wait(id)).proposal!
  assert.equal(old.task,draft.task)
  const approve={id,proposalId:draft.id,body:'Edited version'}
  assert.throws(()=>f.command('chatApprove',{...approve,proposalId:old.id}))
  f.command('setPlanMode',{id,plan:false})
  assert.equal(existsSync(join(f.p.root,'discovered.ts')),false)
  f.command('chatApprove',approve)
  await f.wait(id)
  assert.throws(()=>f.command('chatApprove',approve))
  assert.equal(f.server.db.task(draft.task).plans.length,3)
  assert.equal(f.server.db.task(draft.task).status,'implemented')
  assert.throws(()=>f.command('approve',{id:draft.task}),/linked/)
  assert.match(readFileSync(join(f.p.root,'discovered.ts'),'utf8'),/violet/)
  f.command('chatFinish',{id,taskId:draft.task})
  assert.equal(f.server.db.task(draft.task).verified,false)
})

test('delegated edits are real and named. A high-risk review drives a repair and another test',async()=>{
  using f=setup()
  let reviews=0,checked=0
  f.server.chats.turn=async r=>{
    if(r.prompt==='Suggest a name')return {text:'Consider Lake.'}
    if(r.prompt==='Write the name'){
      await edit(r,'name.txt','Lake')
      return {text:'Created the file.'}
    }
    if(r.prompt.startsWith('Independently')){
      await assert.rejects(()=>edit(r,'mistake.txt','bad'))
      return {text:++reviews===1?'FIX uppercase expected':'PASS verified'}
    }
    if(r.prompt.startsWith('Fix this')){
      await edit(r,'name.txt','LAKE','Lake')
    }else{
      await r.tool('consult_staff',{names:['Theo'],brief:'Suggest a name'})
      await r.tool('begin_task',{kind:'implementation',risk:'high'})
      await r.tool('delegate_work',{name:'Theo',brief:'Write the name'})
    }
    r.onCommand?.({command:'node --test',exitCode:0});checked++
    await r.tool('report_checks',{result:'passed',evidence:'Test passed.'})
    return {text:'Done'}
  }
  const c=await f.wait(f.send('Implement the name').id)
  const t=f.server.db.task(c.tasks[0])
  assert.equal(t.plans.length,0)
  assert.equal(checked,2)
  assert.equal(reviews,2)
  assert.equal(t.verified,true)
  assert.deepEqual(t.writers,['Theo','Rowan'])
  assert.match(t.patch!,/LAKE/)
  assert.ok(c.messages.some(m=>m.by==='Theo'&&m.text.includes('Consider')))
})

test('writer queues are per project, chats run in parallel and a pending playtest releases the files',async()=>{
  using f=setup()
  let release!:()=>void
  const latch=new Promise<void>(resolve=>{release=resolve})
  f.server.chats.turn=async r=>{
    await begin(r)
    if(r.prompt.startsWith('first'))await latch
    if(r.prompt.startsWith('second'))await edit(r,'README.md','New','Existing')
    return {text:'Ready to test.'}
  }
  const first=f.send('first').id
  const second=f.send('second').id
  await f.wait(second,'queued')
  const other=f.send('third',false,{project:f.other.id}).id
  await f.wait(other)
  release()
  await f.wait(first);await f.wait(second)
  assert.equal(readFileSync(join(f.p.root,'README.md'),'utf8'),'New notes\n')
  assert.equal(f.server.chats.writers.size,0)
})

test('pause, stale answers, steering, retry and restart keep the conversation and existing edits',async()=>{
  using f=setup()
  let received=''
  f.server.chats.turn=async r=>{
    if(r.prompt.startsWith('Resume')){
      assert.match(r.prompt,/notes\.txt/)
      return {text:'Continued'}
    }
    r.onSteer(async msg=>{received=msg})
    await begin(r)
    await edit(r,'notes.txt','Saved')
    await r.ask([{id:'direction',header:'Choice',question:'Which way?'}])
    return {text:'Done'}
  }
  const {id}=f.send('Write notes')
  await f.command('chatSteer',{id,message:'Keep short'})
  await f.wait(id,'waiting')
  assert.equal(received,'Keep short')
  f.command('chatPause',{id})
  await f.wait(id,'paused')
  const db=f.server.db
  const saved=db.get<any>('rowan:'+id,{})
  db.put('rowan:'+id,{...saved,phase:'working'})
  f.server.chats.recover()
  assert.equal(f.get(id).phase,'paused')
  f.command('chatResume',{id})
  const complete=await f.wait(id)
  assert.equal(complete.tasks.length,1)
  assert.match(db.task(complete.tasks[0]).patch!,/Saved/)
})

test('approved research in the same thread has no capability to edit or request generation',async()=>{
  using f=setup()
  f.server.chats.turn=async r=>{
    if(r.mode==='plan')return {text:'',plan:'Read-only research into local naming.'}
    assert.deepEqual(r.writeRoots,[])
    assert.equal(f.server.chats.writers.size,0)
    await begin(r)
    await assert.rejects(()=>edit(r,'protected.ts','unexpected'))
    await assert.rejects(()=>r.tool('produce_previews',{type:'art',brief:'New art',names:['Sun']}))
    return {text:'Inspected the names.'}
  }
  const {id}=f.send('Research names',true)
  const draft=(await f.wait(id)).proposal!
  assert.equal(draft.research,true)
  f.command('chatApprove',{id,proposalId:draft.id,body:draft.body,research:true})
  await f.wait(id)
  assert.equal(f.server.db.task(draft.task).status,'completed')
  assert.equal(existsSync(join(f.p.root,'protected.ts')),false)
})

test('version probes do not pass verification, and failures retry with the changed files intact',async()=>{
  using f=setup()
  let attempts=0
  f.server.chats.turn=async r=>{
    if(!attempts++)await begin(r)
    r.onCommand?.({command:'npm --version',exitCode:0})
    if(!r.prompt.startsWith('Fix this'))await edit(r,'file.ts','// existing work')
    await r.tool('report_checks',{result:'passed',evidence:'Checked manually.'})
    return {text:'Ready for testing.'}
  }
  const first=await f.wait(f.send('Add comment').id)
  assert.equal(f.server.db.task(first.tasks[0]).verified,false)
  f.server.chats.turn=async r=>{
    await begin(r)
    r.onCommand?.({command:'node --test',exitCode:0})
    r.onCommand?.({command:'npm test',exitCode:1})
    await r.tool('report_checks',{result:'failed',evidence:'Test failed.'})
    return {text:'I found a defect.'}
  }
  const next=await f.wait(f.send('Test this change').id,'paused')
  assert.match(next.error!,/three repair attempts/)
  assert.equal(f.server.db.task(next.tasks[0]).verified,undefined)
  assert.equal(f.server.chats.writers.size,0)
  assert.equal(readFileSync(join(f.p.root,'file.ts'),'utf8'),'// existing work')
})

test('closing the dashboard does not affect a question, and stopping cancels a pending child',async()=>{
  using f=setup()
  let stopped=false
  f.server.chats.turn=async r=>{
    if(r.prompt==='Ask about color'){
      try{await r.tool('ask_director',{question:'Blue?',options:['Yes','No']})}finally{stopped=r.signal.aborted}
    }else{
      await begin(r)
      await r.tool('delegate_work',{name:'Theo',brief:'Ask about color'})
    }
    return {text:'Nothing changed.'}
  }
  const {id}=f.send('Have Theo prepare a color')
  const waiting=await f.wait(id,'waiting')
  assert.equal(waiting.question!.by,'Theo')
  assert.equal(f.server.chats.writers.size,0)
  f.command('chatStop',{id})
  const done=await f.wait(id)
  assert.equal(stopped,true)
  assert.equal(f.server.db.task(done.tasks[0]).status,'cancelled')
  assert.equal(f.server.chats.writers.size,0)
})
