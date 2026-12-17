// Opt-in only. Both lanes use local Codex and may consume account quota.
// node scripts/chat-benchmark.ts --live
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {lstatSync,mkdirSync,mkdtempDisposableSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import type {Chat} from '../src/chatTypes.ts'
import type {Project,TokenUsage} from '../src/domain.ts'

const before='# Dockside\n\nThe current demo color is saffron.\nKeep this line intact.\n'
const after=before.replace('saffron','teal')
const prompt='Implement this change now. In README.md replace the single word "saffron" with "teal". Keep all other bytes including the final LF exactly unchanged. Verify the resulting file and briefly report the result. Work only in this disposable project. No other edits, network, installs, commits or publishing.'
const limit=10*60*1000

function fixture(base:string,name:string){
  const root=join(base,name)
  mkdirSync(root)
  writeFileSync(join(root,'README.md'),before,{flag:'wx'})
  return root
}
function observation(){
  return {attempts:0,turns:0,commands:0,failedCommands:0,editCalls:0,usageReports:0,input:0,cached:0,output:0,
    status:'',interruptions:[] as string[],tasks:[] as {status:string;elapsedMs:number;verified:boolean}[]}
}
type Observation=ReturnType<typeof observation>
function usage(stats:Observation,u:TokenUsage){
  stats.usageReports++
  stats.input+=u.input??0
  stats.cached+=u.cached??0
  stats.output+=u.output??0
}

async function plain(root:string,stats:Observation){
  const cli=fileURLToPath(new URL('../node_modules/@openai/codex/bin/codex.js',import.meta.url))
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>
    /^(PATH|PATHEXT|COMSPEC|SYSTEMROOT|WINDIR|SYSTEMDRIVE|HOMEDRIVE|HOMEPATH|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES(?:\(X86\))?|TEMP|TMP|TMPDIR|LANG|LC_ALL|CODEX_HOME|USERNAME|USERDOMAIN)$/i.test(name)))
  const disabled=['apps','plugins','hooks','browser_use','computer_use','image_generation','multi_agent','multi_agent_v2',
    'shell_snapshot','skill_mcp_dependency_install','memories','code_mode','remote_control']
  const config=['windows.sandbox=elevated','web_search=disabled','sandbox_workspace_write.exclude_tmpdir_env_var=true',
    'sandbox_workspace_write.exclude_slash_tmp=true','shell_environment_policy.inherit=core','allow_login_shell=false',
    ...disabled.map(f=>'features.'+f+'=false')]
  stats.attempts++
  const child=spawn(process.execPath,[cli,'exec','--ignore-user-config','--ephemeral','--skip-git-repo-check',
    '--sandbox','workspace-write',...config.flatMap(x=>['-c',x]),'--json','-'],{cwd:root,env,windowsHide:true,stdio:['pipe','pipe','ignore']})
  const timeout=setTimeout(()=>{
    stats.interruptions.push('timeout')
    if(process.platform==='win32'&&child.pid)
      spawn('taskkill.exe',['/pid',String(child.pid),'/t','/f'],{windowsHide:true,stdio:'ignore'}).on('error',()=>child.kill())
    else child.kill()
  },limit)
  try{
    const finished=new Promise<number|null>((resolve,reject)=>{
      child.once('error',reject)
      child.once('close',resolve)
    })
    child.stdin.on('error',()=>stats.interruptions.push('stdin closed'))
    createInterface({input:child.stdout}).on('line',line=>{
      let event
      try{event=JSON.parse(line)}catch{return}
      if(event.type==='turn.started')stats.turns++
      if(event.type==='turn.completed'){
        const u=event.usage
        if(u)usage(stats,{input:u.input_tokens,cached:u.cached_input_tokens,output:u.output_tokens})
        stats.status='completed'
      }
      if(event.type==='turn.failed'||event.type==='error')stats.interruptions.push(event.type)
      if(event.type==='item.completed'){
        if(event.item?.type==='command_execution'){
          stats.commands++
          if(event.item.exit_code!==0)stats.failedCommands++
        }
        if(event.item?.type==='file_change')stats.editCalls++
      }
    })
    child.stdin.end(prompt)
    const code=await finished
    if(code!==0||!stats.status)stats.interruptions.push('process ended with code '+code)
  }finally{clearTimeout(timeout)}
}

async function studio(root:string,stats:Observation,data:string){
  const {Service}=await import('../server/service.ts')
  const service=new Service(data,()=>{})
  let chat:Chat|undefined
  const turn=service.chats.turn
  // Count all real manager and specialist turns once, regardless of which
  // task or chat usage log the service ultimately attributes them to.
  service.chats.turn=req=>{
    stats.turns++
    return turn({...req,
      onUsage:u=>{usage(stats,u);req.onUsage(u)},
      onCommand:result=>{
        stats.commands++
        if(result.exitCode!==0)stats.failedCommands++
        req.onCommand?.(result)
      },
      tool:(name,args)=>{
        if(name==='edit_source')stats.editCalls++
        return req.tool(name,args)
      }
    })
  }
  try{
    const project=(await service.command('add',{root,preset:'general'})) as Project
    const started=Date.now()
    stats.attempts++
    chat=(await service.command('chatSend',{project:project.id,message:prompt,plan:false,submissionId:randomUUID()})) as Chat
    while(!['idle','paused','waiting'].includes(chat.phase)&&Date.now()-started<limit){
      await wait(100)
      const next=service.state().chats?.find(c=>c.id===chat?.id)
      if(!next)throw Error('Missing chat')
      chat=next
    }
    stats.status=chat.phase
    if(chat.phase!=='idle')stats.interruptions.push(chat.phase==='waiting'||chat.phase==='paused'?chat.phase:'timeout')
    if(chat.error)stats.interruptions.push('chat error')
    if(chat.proposal)stats.interruptions.push('unexpected plan approval')
    stats.tasks=service.db.tasks(project.id).map(t=>({
      status:t.status,elapsedMs:(t.finished??t.updated)-t.created,verified:t.verified===true
    }))
    if(!stats.tasks.length||stats.tasks.some(t=>!['decision','implemented','completed'].includes(t.status)))
      stats.interruptions.push('no delivered task')
  }finally{
    if(chat&&chat.phase!=='idle'){
      try{await service.command('chatStop',{project:chat.project,id:chat.id})}
      catch{for(const job of service.work.jobs.values())job.stop.abort()}
    }
    while(service.work.jobs.size)await wait(50)
    service.db.close()
  }
}

async function measure(root:string,run:(stats:Observation)=>Promise<void>){
  const stats=observation(),start=Date.now()
  try{await run(stats)}
  catch(e){stats.interruptions.push(e instanceof Error?e.name:'run failed')}
  const path=join(root,'README.md'),file=lstatSync(path,{throwIfNoEntry:false})
  const exactBytes=!!file?.isFile()&&file.nlink===1&&file.size===Buffer.byteLength(after)&&readFileSync(path).equals(Buffer.from(after))
  const unexpectedEntries=readdirSync(root).filter(file=>file!=='README.md').length
  const {input,cached,output,...metrics}=stats
  return {...metrics,elapsedMs:Date.now()-start,
    tokens:stats.usageReports?{input,cached,output,uncachedPlusOutput:input-cached+output}:null,
    exactBytes,unexpectedEntries,accepted:exactBytes&&!unexpectedEntries&&!stats.interruptions.length}
}

if(process.argv.length!==3||process.argv[2]!=='--live'){
  console.log('No agents started. To run the disposable pair using Codex quota, use node scripts/chat-benchmark.ts --live')
}else{
  using folder=mkdtempDisposableSync(join(tmpdir(),'pine-pair-'))
  const base=realpathSync.native(folder.path)
  const first=fixture(base,'plain'),second=fixture(base,'studio')
  console.log('Running one direct README edit per lane with the default model. This is a single observation.')
  const codex=await measure(first,s=>plain(first,s))
  const pinewater=await measure(second,s=>studio(second,s,join(base,'service')))
  console.log(JSON.stringify({codex,pinewater},null,2))
  if(!codex.accepted||!pinewater.accepted)process.exitCode=1
}
