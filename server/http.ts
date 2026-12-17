import {accountLimits} from './limits.ts'
import {readiness,why} from './recovery.ts'
import {sounds} from './sounds.ts'
import {connection} from './connection.ts'
import {conversation} from './conversation.ts'
import {kokoroStatus,installKokoro,speak,voices} from './kokoro.ts'
import {transcribe,localSpeechAvailable,whisperStatus,installWhisper} from './speech.ts'
import {visible} from './visible.ts'
import {unityStatus} from './unityStatus.ts'
import {text} from './work.ts'
import {blocker} from '../src/blockers.ts'
import {createServer,type ServerResponse} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync,statSync} from 'node:fs'
import {extname,resolve,sep} from 'node:path'
import {Service} from './service.ts'

const mime:Record<string,string>={'.mp3':'audio/mpeg','.wav':'audio/wav','.js':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.svg':'image/svg+xml','.html':'text/html'}
export function createOffice(dir:string,dist:string,port:number){
 const clients=new Set<ServerResponse>()
 const token=randomBytes(32).toString('hex')
 function emit(){for(const res of clients)res.write('data: refresh\n\n')}
 const service=new Service(dir,emit)
 const server=createServer(async(req,res)=>{
   const send=(status:number,value:unknown)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))}
   res.setHeader('X-Content-Type-Options','nosniff')
   res.setHeader('X-Frame-Options','DENY')
   res.setHeader('Cache-Control','no-store')
   res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' data: blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
   const host='127.0.0.1:'+port
   if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!=='http://'+host))return send(403,'Local access only.')
   try{
     const path=new URL(req.url!,'http://'+host).pathname
     if(path==='/health')return send(200,{name:'Pinewater Office',version:2})
     if(path==='/events'){
       if(!req.headers.cookie?.split('; ').includes('studio='+token))return send(403,'Reload office.')
       res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
       res.write('retry: 2000\ndata: refresh\n\n')
       clients.add(res);res.once('close',()=>clients.delete(res));return
     }
     if(path==='/api'){
       if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['x-studio']!==token||req.headers['content-type']!=='application/json')return send(403,{error:'Reload the local office to reconnect.'})
       let raw=''
       req.setEncoding('utf8')
       for await(const chunk of req){raw+=chunk;if(raw.length>12_000_000)throw Error('Request too large.')}
       const {op,...body}=JSON.parse(raw)
       if(op==='voiceStatus')return send(200,{result:{...kokoroStatus(),voices,whisper:whisperStatus()}})
       if(op==='installWhisper'){installWhisper();return send(200,{result:true})}
       if(op==='installVoice'){
         void installKokoro().catch(()=>{})
         return send(200,{result:true})
       }
       if(op==='speak')return send(200,{result:await speak(text(body.text,500),text(body.voice,80))})
       if(op==='connection'){
         if(body.test===true&&service.work.jobs.size)throw Error('Wait for the current work to finish.')
         return send(200,{result:await connection(body.test===true)})
       }
       if(op==='talk'){
         const controller=new AbortController()
         res.once('close',()=>controller.abort())
         return send(200,{result:await conversation(service.work,body,controller)})
       }
       if(op==='accountLimits')return send(200,{result:await accountLimits()})
       if(op==='transcribe')return send(200,{result:await transcribe(body.audio)})
       if(op==='previewOfficeFix'||op==='applyOfficeFix'){
         const controller=new AbortController()
         res.once('close',()=>controller.abort())
         const {repair}=await import('./repair.ts')
         return send(200,{result:await repair(service.work,body,controller)})
       }
       if(op==='reviewPreview'){
         const t=service.db.task(text(body.id))
         if(!t.receipt||t.trashed||t.revision!==body.revision||!['blocked','paused'].includes(t.status))throw Error('Reopen the saved review.')
         const {currentReviewPreview}=await import('./reviewResume.ts')
         return send(200,{result:await currentReviewPreview(service.work,t,service.db.project(t.project))})
       }
       if(op==='readiness')return send(200,{result:readiness(service.work,service.db.task(text(body.id)),body.revision)})
       if(op==='art'){
         const {art}=await import('./art.ts')
         return send(200,{result:await art(service.work,body)})
       }
       if(op==='sounds')return send(200,{result:await sounds(service.work,body)})
       if(op==='shutdown'){
         if(body.confirm!==true||service.work.jobs.size)throw Error('Confirm shutdown after all work stops.')
         send(200,{result:true})
         setImmediate(stop)
         return
       }
       if(op==='scene'||op==='captureScene'||op==='uploadScene'){
         const t=service.db.task(text(body.id))
         if(op==='scene'){
           if(!body.frame||!t.log.some(e=>e.frame===body.frame))throw Error('Screenshot unavailable.')
           const image=service.db.get<string>('scene:'+body.frame,'')
           return send(200,{result:visible(image)?image:null})
         }
         if(t.status!=='blocked'||t.revision!==body.revision||!blocker(t)?.unity)throw Error('Reopen this blocked Unity assignment.')
         const image=op==='uploadScene'?text(body.image,6000000):undefined
         if(image&&(!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(image)||!visible(image)))throw Error('Choose a visible screenshot.')
         return send(200,{result:await service.work.frame(t,undefined,image)})
       }
       if(op==='unityStatus'){
         const task=service.db.task(text(body.id))
         if(!blocker(task)?.unity)throw Error('Open a blocked Unity assignment.')
         return send(200,{result:await unityStatus(service.db.project(task.project).root)})
       }
       if(op==='resolveScope'&&body.runCheck===true)await (await import('quickjs-emscripten')).getQuickJS()
       const result=service.command(op,body)
       if(!['state','search','profile','guide','readme'].includes(op))emit()
       return send(200,{result})
     }
     if(req.method!=='GET')return send(405,'GET only')
     const file=resolve(dist,path==='/'?'index.html':decodeURIComponent(path.slice(1)))
     if(!file.startsWith(resolve(dist)+sep)||!mime[extname(file)]||!statSync(file,{throwIfNoEntry:false})?.isFile())return send(404,'Missing asset')
     let content=readFileSync(file)
     // Mobile media players probe a small range before starting playback.
     if(extname(file)==='.mp3'){
       res.setHeader('Accept-Ranges','bytes')
       if(req.headers.range){
         const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
         const length=content.length
         const start=range?.[1]?Number(range[1]):Math.max(0,length-Number(range?.[2]))
         const end=range?.[1]&&range[2]?Math.min(Number(range[2]),length-1):length-1
         if(!range||start>end||!Number.isSafeInteger(start)){
           res.writeHead(416,{'Content-Range':'bytes */'+length});res.end();return
         }
         res.writeHead(206,{'Content-Type':'audio/mpeg','Content-Range':'bytes '+start+'-'+end+'/'+length,'Content-Length':end-start+1})
         res.end(content.subarray(start,end+1));return
       }
     }
     if(extname(file)==='.html'){
       res.setHeader('Set-Cookie','studio='+token+'; Path=/; HttpOnly; SameSite=Strict')
       content=Buffer.from(content.toString().replace('<head>','<head><meta name="office-api" content="2">'+(localSpeechAvailable?'<meta name="local-speech">':'')+'<meta name="studio-token" content="'+token+'">'))
     }
     res.writeHead(200,{'Content-Type':mime[extname(file)]})
     res.end(content)
   }catch(e){send(400,{error:e instanceof Error?e.message:'Invalid request',issue:why(e)})}
 })
 const heartbeat=setInterval(()=>{for(const res of clients)res.write(': keep-alive\n\n')},20000).unref()
 function stop(){
   for(const job of service.work.jobs.values())job.stop.abort()
   clearInterval(heartbeat)
   for(const c of clients)c.end()
   server.close(()=>service.db.close())
 }
 return {server,service,stop}
}
