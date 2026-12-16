import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'

const cli=fileURLToPath(new URL('../node_modules/@openai/codex/bin/codex.js',import.meta.url))
const label=(v:unknown)=>typeof v==='string'&&/^[\w .+/-]{1,100}$/.test(v)?v:undefined
export function normalizeLimits(result:any){
 const all:any[]=Object.values(result?.rateLimitsByLimitId??{})
 const base=result?.rateLimits
 if(base&&!all.some(row=>row?.limitId===base.limitId))all.unshift(base)
 const groups=all.filter(Boolean).map(row=>{
   const windows=[row.primary,row.secondary,...Object.values(row).filter((v:any)=>v!==row.primary&&v!==row.secondary&&typeof v?.usedPercent==='number')].flatMap(w=>{
     if(!Number.isFinite(w?.usedPercent)||w.usedPercent<0)return []
     return [{left:Math.max(0,100-w.usedPercent),minutes:Number.isFinite(w.windowDurationMins)?w.windowDurationMins:null,reset:Number.isFinite(w.resetsAt)?w.resetsAt*1000:null}]
   })
   return {name:label(row.limitName)||label(row.limitId)||'Codex',windows}
 }).filter(g=>g.windows.length)
 const credits=base?.credits??all.find(r=>r?.credits)?.credits
 return {plan:label(base?.planType??all.find(r=>r?.planType)?.planType),groups,credits:credits?.unlimited?'Unlimited':credits?.balance!=null&&/^\d+(\.\d+)?$/.test(String(credits.balance))?String(credits.balance):undefined,at:Date.now()}
}

let pending:Promise<ReturnType<typeof normalizeLimits>>|undefined
export function accountLimits(){
 if(pending)return pending
 pending=new Promise<ReturnType<typeof normalizeLimits>>((resolve,reject)=>{
   const proc=spawn(process.execPath,[cli,'app-server','--listen','stdio://'],{windowsHide:true,stdio:['pipe','pipe','ignore']})
   const lines=createInterface({input:proc.stdout})
   const send=(m:object)=>proc.stdin.write(JSON.stringify(m)+'\n')
   const timer=setTimeout(()=>{finish();if(proc.pid&&!proc.exitCode){
     if(process.platform==='win32')spawn('taskkill.exe',['/pid',String(proc.pid),'/t','/f'],{windowsHide:true,stdio:'ignore'}).on('error',()=>proc.kill())
     else proc.kill()
   }},20000)
   let done=false
   function finish(data?:unknown){
     if(done)return
     done=true;clearTimeout(timer);lines.close();proc.stdin.end()
     if(data)resolve(normalizeLimits(data))
     else reject(Error('Codex limits unavailable. Check your ChatGPT sign-in and connection, then refresh.'))
   }
   proc.on('error',()=>finish()).on('close',()=>finish())
   proc.stdin.on('error',()=>finish())
   lines.on('line',line=>{
     let msg
     try{msg=JSON.parse(line)}catch{return}
     if(msg.id===1&&msg.result){
       send({method:'initialized'})
       send({id:2,method:'account/rateLimits/read'})
     }else if(msg.id===2||msg.id===1&&msg.error)finish(msg.result)
   })
   send({id:1,method:'initialize',params:{clientInfo:{name:'office_usage',title:'Office usage',version:'1.0.0'}}})
 }).finally(()=>{pending=undefined})
 return pending
}
