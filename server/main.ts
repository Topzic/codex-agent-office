import {resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {createOffice} from './http.ts'

const port=Number(process.env.STUDIO_PORT||5190)
const address='http://127.0.0.1:'+port
function show(){
 console.log('Studio Office · '+address)
 if(process.argv.includes('--open')&&process.env.STUDIO_NO_BROWSER!=='1'&&process.platform==='win32')spawn('rundll32.exe',['url.dll,FileProtocolHandler',address],{windowsHide:true,stdio:'ignore'}).unref()
}
const existing=await fetch(address+'/health',{signal:AbortSignal.timeout(1000)}).then(r=>r.json()).catch(()=>null)
if(existing?.name==='Pinewater Office'){show()}else{
 const office=createOffice(resolve(process.env.STUDIO_DATA||'data'),resolve('dist'),port)
 office.server.on('error',e=>{console.error(e.message);process.exitCode=1})
 office.server.listen(port,'127.0.0.1',show)
 process.once('SIGINT',office.stop);process.once('SIGTERM',office.stop)
}
