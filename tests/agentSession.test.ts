import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {runAgentServer,type AgentRequest} from '../server/agentSession.ts'

// This is a local stdio peer, without sign-in, network access or model calls.
// Match @openai/codex 0.177.4 app-server generate-ts --experimental.
const peer=String.raw`
import {createInterface} from 'node:readline'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const root=process.cwd(),threadId='own',turnId='turn'
const send=p=>process.stdout.write(JSON.stringify(p)+'\n')
const event=(method,p)=>send({method,params:{threadId,turnId,...p}})
const ask=(id,method,p)=>send({id,method,params:{threadId,turnId,...p}})
const tool=(id,tool,args={},extra={})=>ask(id,'item/tool/call',{tool,arguments:args,callId:'call'+id,namespace:null,...extra})
const item=(id,type,text)=>event('item/completed',{item:{id,type,text}})
const done=(items=[])=>event('turn/completed',{turn:{id:turnId,status:'completed',items}})
let stage,profile,ready,steered,missing
function finishPlan(){
  if(!ready||!steered)return
  event('item/plan/delta',{itemId:'plan',delta:'first draft'})
  item('plan','plan','The final plan')
  done([{type:'plan',id:'plan',text:'A duplicate'}])
}
createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params:p,result,error}=JSON.parse(line)
 const reply=result=>send({id,result})
 if(method==='initialize'){
   assert.equal(p.capabilities.experimentalApi,true)
   assert.equal(process.env.PINEWATER_SECRET,undefined)
   assert.ok(process.argv.includes('features.prefer_mxc=true'))
   for(const f of ['plugins','apps','hooks','multi_agent','image_generation'])assert.ok(process.argv.includes('features.'+f+'=false'))
   reply({})
 }else if(method==='config/read')reply({config:{mcp_servers:{other:{enabled:true}}}})
 else if(method==='thread/read'){
   if(p.threadId==='missing'||p.threadId==='offline'){
     missing=p.threadId
     send({id,error:{code:-32600,message:'thread not loaded: '+missing}})
   }else reply({thread:{id:p.threadId,cwd:p.threadId==='wrong'?join(root,'other'):root}})
 }else if(method==='thread/start'||method==='thread/resume'){
   assert.equal(p.approvalPolicy,'never')
   assert.deepEqual(p.runtimeWorkspaceRoots,[root])
   assert.equal(p.config.mcp_servers.other.enabled,false)
   assert.equal(p.useSearchMcp,false)
   if(method==='thread/start')assert.equal(p.cwd,root)
   if(missing&&method==='thread/resume'){
     const message=missing==='missing'?'no rollout found for thread id '+missing:'Thread temporarily unavailable'
     return send({id,error:{code:-32600,message}})
   }
   profile=p.permissions
   const policy=p.config.permissions[profile]
   assert.equal(policy.network.enabled,false)
   const paths=policy.filesystem[':workspace_roots']
   assert.equal(paths['.'],'read')
   assert.equal(paths['.env*'],'deny')
   assert.equal(paths['**/.env*'],'deny')
   for(const entry of ['.git/config','.git/credentials']){
     assert.equal(paths[entry],undefined)
     assert.equal(paths['**/'+entry],'deny')
   }
   const writable=Object.keys(paths).filter(k=>paths[k]==='write')
   if(method==='thread/start'){
     assert.equal(p.ephemeral,false)
     assert.ok(p.dynamicTools.some(t=>t.name==='edit_source'&&t.type==='function'&&!t.deferLoading))
     assert.deepEqual(writable,[])
   }else{
     assert.equal(p.threadId,'own')
     assert.deepEqual(writable,['dist'])
   }
   const sandbox=writable.length?{type:'workspaceWrite',networkAccess:false,excludeSlashTmp:true,excludeTmpdirEnvVar:true,writableRoots:[join(root,'dist')]}:{type:'readOnly',networkAccess:false}
   if(p.model==='unsafe')sandbox.networkAccess=true
   reply({thread:{id:threadId},cwd:root,model:'chosen',approvalPolicy:'never',activePermissionProfile:{id:profile},sandbox})
 }else if(method==='mcpServerStatus/list')reply({data:[{name:'other',runtimeStatus:'disabled'}]})
 else if(method==='turn/start'){
   stage=p.input[0].text.split('\n')[0]
   if(stage==='no-ack')return send({id,error:{code:-32600,message:'Turn refused'}})
   if(stage==='recover'){
      assert.ok(process.argv.includes('web_search=live'))
      assert.match(p.input[0].text,/previous context/)
      assert.equal(missing,'missing')
   }else{
      assert.ok(process.argv.includes('web_search=disabled'))
      assert.doesNotMatch(p.input[0].text,/previous context/)
   }
   assert.equal(p.permissions,profile)
   assert.deepEqual(p.collaborationMode.settings,{model:'chosen',reasoning_effort:null,developer_instructions:null})
   assert.equal(p.additionalContext.pinewater.value,'fresh role')
   assert.equal(p.collaborationMode.mode,stage==='execute'?'default':'plan')
   reply({turn:{id:turnId}})
   if(stage==='plan'){
     assert.equal(p.input[1].url,'data:image/png;base64,AAAA')
     event('item/agentMessage/delta',{itemId:'one',delta:'Thinking'})
     item('one','agentMessage','Here is my advice')
     ask('question','item/tool/requestUserInput',{questions:[{id:'size',header:'Scope',question:'Size?',options:[{label:'Small',description:'Faster'}]}]})
     tool('deny','edit_source')
     tool('bad','read_source',{},{threadId:'other'})
     ask('approval','item/commandExecution/requestApproval',{})
   }else if(stage==='execute'){
     const stats=(input,total)=>event('thread/tokenUsage/updated',{tokenUsage:{last:{inputTokens:input,cachedInputTokens:2,outputTokens:1},total:{inputTokens:total}}})
     stats(10,410);stats(10,410);stats(12,422)
     event('item/completed',{item:{id:'command',type:'commandExecution',command:'npm test',exitCode:0}})
     tool('first','edit_source',{line:'old'})
   }else if(stage==='cancel')ask('question','item/tool/requestUserInput',{questions:[{id:'a',header:'Help',question:'Ready?'}]})
   else if(stage==='recover')done([{id:'response',type:'agentMessage',text:'Resumed'}])
   else if(stage==='error')event('turn/completed',{turn:{id:turnId,status:'failed',error:{message:'Rate limit exceeded'}}})
   else if(stage==='fallback')done([{id:'text',type:'agentMessage',text:'<proposed_plan>\nAnswer\n</proposed_plan>'}])
   else process.exit(2)
 }else if(method==='turn/interrupt'){
   writeFileSync('interrupted',p.threadId+' '+p.turnId)
   tool('late','read_source')
 }else if(method==='turn/steer'){
   assert.equal(p.expectedTurnId,turnId)
   assert.equal(p.input[0].text,'Include tests')
   reply({turnId})
   steered=true;finishPlan()
 }else if(!method){
   if(id==='question'){
     assert.deepEqual(result.answers.size,{answers:['custom size']})
     tool('read','read_source')
   }else if(id==='deny')assert.equal(result.success,false)
   else if(id==='bad'||id==='approval')assert.ok(error)
   else if(id==='read'){
     assert.equal(result.contentItems[0].text,'contents')
     ready=true;finishPlan()
   }else if(id==='first'){
     assert.equal(result.success,false)
     assert.match(result.contentItems[0].text,/Read again/)
     tool('second','edit_source',{line:'new'})
   }else if(id==='second'){
     assert.equal(result.success,true)
     tool('duplicate','edit_source',{},{callId:'callsecond'})
   }else if(id==='duplicate'){
     assert.equal(result.success,false)
     event('turn/completed',{threadId:'other',turn:{id:turnId,status:'failed'}})
     item('reply','agentMessage','Verified')
     done()
   }
 }
})
`

function fixture(root:string,prompt:string,changes:Partial<AgentRequest>={}){
  const entry=join(root,'peer.mjs')
  writeFileSync(entry,peer)
  return runAgentServer({
    root,mode:'plan',prompt,signal:AbortSignal.timeout(10000),instructions:'fresh role',
    tools:['read_source','edit_source'].map(name=>({name,description:'test',inputSchema:{type:'object'}})),
    writeRoots:['dist','../dist','.git','src','build'],
    onThread(){},onUsage(){},onSteer(){},onStatus(){},onText(){},
    ask:async()=>{throw Error('unexpected question')},
    tool:async()=>{throw Error('unexpected tool')},
    ...changes
  },entry)
}

test('Plan mode streams complete messages, answers native questions and rejects unauthorized tool calls',async()=>{
  using folder=mkdtempDisposableSync(join(tmpdir(),'pine-chat-'))
  mkdirSync(join(folder.path,'dist'))
  const messages:string[]=[],calls:string[]=[]
  const saved=process.env.PINEWATER_SECRET
  process.env.PINEWATER_SECRET='test-value'
  try{
    const answer=await fixture(folder.path,'plan',{
      images:['data:image/png;base64,AAAA'],
      onThread:id=>assert.equal(id,'own'),
      onText:(s,final)=>messages.push((final?'final ':'live ')+s),
      onSteer:fn=>{void fn('Include tests')},
      ask:async questions=>{
        assert.equal(questions[0].options?.[0].label,'Small')
        return {size:'custom size'}
      },
      tool:async n=>{calls.push(n);return 'contents'}
    })
    assert.deepEqual(calls,['read_source'])
    assert.ok(messages.includes('live Thinking'))
    assert.deepEqual(messages.filter(s=>s.startsWith('final')),['final Here is my advice','final The final plan'])
    assert.equal(answer.plan,'The final plan')
  }finally{
    if(saved===undefined)delete process.env.PINEWATER_SECRET
    else process.env.PINEWATER_SECRET=saved
  }
})

test('Resume changes mode, limits output roots, recovers from tool errors, and counts only this turn',async()=>{
  using folder=mkdtempDisposableSync(join(tmpdir(),'pine-chat-'))
  mkdirSync(join(folder.path,'dist'))
  mkdirSync(join(folder.path,'src'))
  const calls:unknown[]=[],usage:unknown[]=[],commands:unknown[]=[]
  const answer=await fixture(folder.path,'execute',{
    thread:'own',mode:'default',history:'previous context',onUsage:u=>usage.push(u),onCommand:c=>commands.push(c),
    tool:async(n,args)=>{
      calls.push([n,args.line])
      if(args.line==='old')throw Error('Read again')
      return 'Saved'
    }
  })
  assert.deepEqual(calls,[['edit_source','old'],['edit_source','new']])
  assert.deepEqual(usage,[{input:22,cached:4,output:2}])
  assert.deepEqual(commands,[{command:'npm test',exitCode:0}])
  assert.deepEqual(answer,{text:'Verified'})
})

test('Only a confirmed missing rollout uses local history and new IDs are saved after turn acknowledgement',async()=>{
  using folder=mkdtempDisposableSync(join(tmpdir(),'pine-chat-'))
  const ids:string[]=[],status:string[]=[]
  const options={history:'previous context',onThread:(id:string)=>ids.push(id),onStatus:(s:string)=>status.push(s)}
  await assert.rejects(fixture(folder.path,'no-ack',options),/Turn refused/)
  await assert.rejects(fixture(folder.path,'recover',{...options,thread:'offline'}),/temporarily unavailable/)
  assert.deepEqual(ids,[])
  const reply=await fixture(folder.path,'recover',{...options,thread:'missing',web:true})
  assert.equal(reply.text,'Resumed')
  assert.deepEqual(ids,['own'])
  assert.equal(status.length,1)
})

test('An interrupted question sends an interrupt and ignores late calls',async()=>{
  using folder=mkdtempDisposableSync(join(tmpdir(),'pine-chat-'))
  const ctl=new AbortController(),path=join(folder.path,'interrupted')
  const calls:string[]=[]
  await assert.rejects(fixture(folder.path,'cancel',{
    signal:ctl.signal,ask:async()=>{ctl.abort();return {a:'never'}},tool:async name=>{calls.push(name);return ''}
  }),/Stopped/)
  for(let i=0;i<100&&!existsSync(path);i++)await delay(20)
  assert.equal(readFileSync(path,'utf8'),'own turn')
  assert.deepEqual(calls,[])
})

test('Missing permissions, project mismatches, server failures and empty connections never start a fallback turn',async()=>{
  using folder=mkdtempDisposableSync(join(tmpdir(),'pine-chat-'))
  await assert.rejects(fixture(folder.path,'bad',{model:'unsafe'}),/permissions/)
  await assert.rejects(fixture(folder.path,'bad',{thread:'wrong'}),/different project/)
  await assert.rejects(fixture(folder.path,'error'),/Rate limit exceeded/)
  await assert.rejects(fixture(folder.path,'gone'),/disconnected/)
  assert.equal((await fixture(folder.path,'fallback')).plan,'Answer')
})
