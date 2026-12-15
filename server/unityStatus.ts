import {visible} from './visible.ts'
import {spawn} from 'node:child_process'
import {lstatSync,readFileSync,realpathSync} from 'node:fs'
import {homedir} from 'node:os'
import {dirname,isAbsolute,join} from 'node:path'
import {createInterface} from 'node:readline'

function sameProject(root:string,candidate:unknown){
  if(typeof candidate!=='string'||!isAbsolute(candidate)||!isAbsolute(root)
    ||realpathSync.native(candidate)!==realpathSync.native(root))
    throw Error('Unity gateway project does not match the selected project.')
}

// Accept only the known literal relay declaration. Never run a command from
// the project, interpret shell expressions, or inherit project launch options.
export function gatewayConfig(source:string,home:string,root:string){
  const sections=source.split(/(?=^[ \t]*\[)/m).filter(s=>/^[ \t]*\[mcp_servers\.unity-mcp-gateway\][ \t]*\r?$/m.test(s))
  if(sections.length!==1)throw Error('Unity gateway configuration unavailable.')
  const entries=sections[0].split(/\r?\n/).slice(1).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#'))
  const field=(name:string)=>{
    const lines=entries.filter(line=>line.split('=')[0].trim()===name)
    if(lines.length!==1)throw Error('Unity gateway configuration is incomplete.')
    return lines[0].slice(lines[0].indexOf('=')+1).trim()
  }
  const exe=join(home,'.unity','relay','relay_win.exe')
  const path=field('args').match(/^\[\s*'--mcp'\s*,\s*'--project-path'\s*,\s*'([^']+)'\s*\]$/)?.[1]
  if(field('enabled')!=='true'||field('command')!=="'"+exe+"'"||!path)
    throw Error('Expected the enabled Unity relay for this account.')
  sameProject(root,path)
  return {exe,args:['--mcp','--project-path',path]}
}

type Message={jsonrpc:string;method:string;id?:number;params?:object}
export async function probeUnity(root:string,lines:AsyncIterator<string>,send:(msg:Message)=>void,capture:boolean | 'logs'=false){
  let id=0
  async function request(method:string,params:object){
    send({jsonrpc:'2.0',id:++id,method,params})
    while(true){
      const line=await lines.next()
      if(line.done)throw Error('Unity gateway closed before returning a status.')
      const msg=JSON.parse(line.value)
      if(msg.jsonrpc!=='2.0'||msg.id!==id){
        if(msg.jsonrpc==='2.0'&&msg.id===undefined&&typeof msg.method==='string')continue
        throw Error('Unexpected Unity gateway response.')
      }
      if(msg.error||!msg.result||(msg.result.isError))throw Error('Unity gateway request failed.')
      return msg.result
    }
  }
  const init=await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'Pinewater',version:'1.0'}})
  if(!init.capabilities?.tools)throw Error('Unity MCP bridge has no tools. Check that the Editor bridge is running.')
  send({jsonrpc:'2.0',method:'notifications/initialized'})
  const {tools}=await request('tools/list',{})
  const name='Unity_ManageEditor'
  const schema=Array.isArray(tools)&&tools.find(t=>t.name===name)?.inputSchema
  const actions=schema?.properties?.Action?.enum
  if(!Array.isArray(actions)||!actions.includes('GetProjectRoot')||!actions.includes('GetState')
    ||schema.required?.some((key:string)=>key!=='Action'))
    throw Error('Unity MCP bridge has no compatible editor status tool. Check that the bridge is running.')
  async function read(Action:'GetProjectRoot'|'GetState'){
    const {content}=await request('tools/call',{name,arguments:{Action}})
    if(!Array.isArray(content)||content.length!==1||content[0].type!=='text')throw Error('Unexpected Unity editor response.')
    const result=JSON.parse(content[0].text)
    if(result?.success!==true||!result.data)throw Error('Unity editor status unavailable.')
    return result.data
  }
  sameProject(root,(await read('GetProjectRoot')).projectRoot)
  const {IsPlaying:playing,IsCompiling:compiling,IsUpdating:updating}=await read('GetState')
  if(typeof playing!=='boolean'||typeof compiling!=='boolean'||typeof updating!=='boolean')
    throw Error('Incomplete Unity editor state.')
  if(capture==='logs'){
    const name='Unity_GetConsoleLogs'
    if(!tools.some((t:{name:string})=>t.name===name))throw Error('Console unavailable.')
    const {content}=await request('tools/call',{name,arguments:{maxEntries:10,includeStackTrace:false,logTypes:'Error,Warning,Exception'}})
    return {playing,compiling,updating,logs:content[0].text.slice(0,3000)}
  }
  if(capture){
    if(compiling||updating)throw Error('Wait for Unity to finish updating before capturing.')
    const name='Unity_Camera_Capture'
    const camera=tools.find((t:{name:string})=>t.name===name)?.inputSchema
    if(!camera?.properties?.cameraInstanceID||camera.required?.length)throw Error('Unity Scene view capture is unavailable.')
    async function render(args:object){
    const {content}=await request('tools/call',{name,arguments:args})
    const frame=content?.find((c:{type:string})=>c.type==='image')
    if(!frame||typeof frame.data!=='string'||frame.data.length>6000000||!(/^[A-Za-z0-9+/]+=*$/.test(frame.data)))
      throw Error('Unity did not return a supported screenshot.')
    const mime=frame.data.startsWith('iVBORw0KGgo')?'image/png':frame.data.startsWith('/9j/')?'image/jpeg':''
    if(!mime)throw Error('Expected a PNG or JPEG screenshot.')
    return 'data:'+mime+';base64,'+frame.data
    }
    const scene=await render({})
    if(visible(scene))return {playing,compiling,updating,image:scene}
    const finder=tools.find((t:{name:string})=>t.name==='Unity_ManageGameObject')
    if(finder?.inputSchema?.properties?.action?.enum?.includes('find')){
      const reply=await request('tools/call',{name:finder.name,arguments:{action:'find',search_method:'by_name',search_term:'Main Camera'}})
      const result=JSON.parse(reply.content[0].text)
      const main=result.success&&Array.isArray(result.data)&&result.data.find((c:any)=>c.activeInHierarchy&&c.tag==='MainCamera')
      if(Number.isSafeInteger(main?.instanceID)){
        const image=await render({cameraInstanceID:main.instanceID})
        if(visible(image))return {playing,compiling,updating,image,main:true}
      }
    }
    throw Error('Unity returned a blank view. Open a visible scene in Unity and capture again.')
  }
  return {playing,compiling,updating}
}

// Only invoked by an explicit status check. One short-lived stdio session.
export async function unityStatus(root:string,capture:boolean | 'logs'=false):Promise<{playing:boolean;compiling:boolean;updating:boolean;image?:string;main?:boolean;logs?:string}>{
  const home=homedir()
  const {exe,args}=gatewayConfig(readFileSync(join(home,'.codex','config.toml'),'utf8'),home,root)
  const info=lstatSync(exe)
  if(!info.isFile()||realpathSync.native(exe)!==exe)throw Error('Expected the installed Unity relay.')
  const child=spawn(exe,args,{cwd:dirname(exe),windowsHide:true,stdio:['pipe','pipe','ignore']})
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
  let timer:NodeJS.Timeout|undefined
  const failure=new Promise<never>((_,reject)=>{
    const fail=()=>reject(Error('Could not connect to the Unity MCP gateway.'))
    child.on('error',fail)
    child.stdin.on('error',fail)
    lines.on('error',fail)
    timer=setTimeout(()=>reject(Error('Unity MCP status check timed out.')),15000)
  })
  try{
    return await Promise.race([failure,probeUnity(root,lines[Symbol.asyncIterator](),msg=>child.stdin.write(JSON.stringify(msg)+'\n'),capture)])
  }finally{
    clearTimeout(timer)
    lines.close()
    child.stdin.end()
    child.stdout.destroy()
    if(child.exitCode===null&&!child.killed)child.kill()
  }
}
