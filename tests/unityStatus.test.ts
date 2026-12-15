import png from 'pngjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {join} from 'node:path'
import {gatewayConfig,probeUnity} from '../server/unityStatus.ts'

const root=process.cwd()
const other=join(root,'src')
const exe=join(root,'.unity','relay','relay_win.exe')
const source="[mcp_servers.unity-mcp-gateway]\r\ncommand = '"+exe+"'\r\nargs = ['--mcp', '--project-path', '"+root+"']\r\nenabled = true\r\n"
test('Unity status accepts only the approved local relay and project arguments',()=>{
  assert.deepEqual(gatewayConfig(source+'[other]\nenabled = false\n',root,root),
    {exe,args:['--mcp','--project-path',root]})
  for(const bad of [source+source,source.replace('true','false'),source.replace(exe,'other.exe'),
    source.replace('--mcp','--other'),source.replace("']","', '--other']"),source.replace('command','program')])
    assert.throws(()=>gatewayConfig(bad,root,root))
  assert.throws(()=>gatewayConfig(source,root,other),/project does not match/)
})

const tool={name:'Unity_ManageEditor',inputSchema:{required:['Action'],properties:{Action:{enum:['GetProjectRoot','GetState','Play']}}}}
const result=(data:unknown)=>({content:[{type:'text',text:JSON.stringify({success:true,data})}]})
const state={IsPlaying:true,IsCompiling:false,IsUpdating:false}
function fixture(tools:unknown[]=[tool],projectRoot=root,response:unknown=result(state),image?:unknown){
  const messages:{method:string;params?:object}[]=[]
  async function* replies(){
    yield JSON.stringify({jsonrpc:'2.0',method:'notifications/message'})
    let id=0
    for(const entry of [{capabilities:{tools:{}}},{tools},result({projectRoot}),response,image])
      yield JSON.stringify({jsonrpc:'2.0',id:++id,result:entry})
  }
  return {messages,check:()=>probeUnity(root,replies(),msg=>messages.push(msg),!!image)}
}

test('status discovers the schema and confirms the open project before reading state',async()=>{
  const f=fixture()
  assert.deepEqual(await f.check(),{playing:true,compiling:false,updating:false})
  assert.deepEqual(f.messages.map(m=>m.method),['initialize','notifications/initialized','tools/list','tools/call','tools/call'])
  assert.deepEqual(f.messages.slice(3).map(m=>m.params),['GetProjectRoot','GetState'].map(Action=>({name:tool.name,arguments:{Action}})))
})

test('no editor operation runs without the expected schema, or after the wrong project responds',async()=>{
  for(const tools of [[],[{...tool,name:'Unity_RunCommand'}],[{...tool,inputSchema:{properties:{Action:{enum:['GetState']}}}}]]){
    const f=fixture(tools)
    await assert.rejects(f.check(),/no compatible/)
    assert.equal(f.messages.length,3)
  }
  const f=fixture([tool],other)
  await assert.rejects(f.check(),/project does not match/)
  assert.equal(f.messages.length,4)
})

test('invalid or failed Unity replies never indicate a ready editor',async()=>{
  for(const reply of [{isError:true},{content:[]},result({}),result({...state,IsPlaying:'false'})])
    await assert.rejects(fixture([tool],root,reply).check())
})

test('Scene capture uses only a compatible camera and rejects busy editors and text',async()=>{
 const camera={name:'Unity_Camera_Capture',inputSchema:{properties:{cameraInstanceID:{type:'integer'}}}}
 const picture=new png.PNG({width:4,height:1})
 const encode=()=>({content:[{type:'image',data:png.PNG.sync.write(picture).toString('base64')}]})
 await assert.rejects(fixture([tool,camera],root,result(state),encode()).check(),/blank view/)
 picture.data.set([0,0,0,255,50,0,0,255,100,0,0,255,150,0,0,255])
 const image=encode()
 const f=fixture([tool,camera],root,result(state),image)
 assert.match((await f.check()).image!,/^data:image\/png/)
 assert.deepEqual(f.messages.at(-1)?.params,{name:camera.name,arguments:{}})
 await assert.rejects(fixture([tool],root,result(state),image).check(),/unavailable/)
 await assert.rejects(fixture([tool,camera],root,result({...state,IsUpdating:true}),image).check(),/Wait/)
 await assert.rejects(fixture([tool,camera],root,result(state),result({})).check(),/supported/)
})
import {editorContext} from '../server/codex.ts'
import {writerBrief} from '../server/handoff.ts'
test('workers receive scoped editor evidence separately from implementation permission',async()=>{
 const log:string[]=[]
 const state=await editorContext(root,s=>log.push(s),async path=>{
   assert.equal(path,root)
   return {playing:false,compiling:false,updating:true}
 })
 assert.match(state,/Edit Mode · updating/)
 assert.match(state,/connection evidence only/)
 const pending=await editorContext(root,s=>log.push(s),async()=>{throw Error('wrong project')})
 assert.doesNotMatch(pending,/confirmed/)
 assert.match(pending,/missing verification separately/)
 assert.equal(log.length,2)
 const brief=writerBrief({root,files:[],git:null})
 assert.match(brief,/Editor checks afterward/)
 assert.match(brief,/blocked true with no edits/)
})
