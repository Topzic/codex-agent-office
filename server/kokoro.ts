import {execFile,fork,type ChildProcess} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,createReadStream} from 'node:fs'
import {copyFile,mkdir,rename,writeFile} from 'node:fs/promises'
import {resolve,dirname,join} from 'node:path'
import {promisify} from 'node:util'

export const voices='af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_emma bf_isabella bm_george bm_lewis bf_alice bf_lily bm_daniel bm_fable'.split(' ')
const dir=resolve('runtime/kokoro')
const files={
 'config.json':'DF34B4F930B23447CD4DC410FABFB42EB3F24E803E6C3F97D618FB359380A36F',
 'tokenizer.json':'77A02C8E164413299B4B4C403B14F8E0E1C1B727DB4D46A09D6327B861060A34',
 'tokenizer_config.json':'BE1CB066D6EF6B074B3F15E6A6DD21AC88FF3CDAEDF325F0AAED686C70F75D20',
 'onnx/model_quantized.onnx':'FBAE9257E1E05FFC727E951EF9B9C98418E6D79F1C9B6B13BD59F5C9028A1478'
}
const revision='1939ad2a8e416c0acfeecc08a694d14ef25f2231'
const ready=join(dir,'ready-v1')
const run=promisify(execFile)
let error:string|undefined
let installation:Promise<void>|undefined
export function kokoroStatus(){
 const installed=existsSync(ready)&&existsSync(join(dir,'engine.mjs'))&&existsSync(join(dir,'node_modules/kokoro-js/package.json'))&&Object.keys(files).every(f=>existsSync(join(dir,'model',f)))
 return {installed,installing:!!installation,error,size:'92 MB model · about 520 MB installed'}
}
async function digest(path:string){
 const hash=createHash('sha256')
 for await(const chunk of createReadStream(path))hash.update(chunk)
 return hash.digest('hex').toUpperCase()
}
async function setup(){
 await mkdir(join(dir,'model/onnx'),{recursive:true})
 for(const f of ['package.json','package-lock.json','engine.mjs'])await copyFile(resolve('scripts/kokoro',f),join(dir,f))
 const npm=join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
 await run(process.execPath,[npm,'ci','--ignore-scripts','--no-audit','--no-fund'],{cwd:dir,windowsHide:true,timeout:600000})
 for(const [name,hash] of Object.entries(files)){
   const path=join(dir,'model',name)
   if(existsSync(path)&&await digest(path)===hash)continue
   const url='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/'+revision+'/'+name
   await run(process.platform==='win32'?'curl.exe':'curl',['-q','-fsSL','--proto','=https','--retry','2','--max-time','300','-o',path+'.part',url],{windowsHide:true,timeout:960000})
   if(await digest(path+'.part')!==hash)throw Error('Checksum mismatch.')
   await rename(path+'.part',path)
 }
 await synthesize('Ready.','af_heart')
 await writeFile(ready,revision)
}
export async function installKokoro(){
 if(installation)return installation
 if(kokoroStatus().installed)return
 error=undefined
 installation=setup().catch(()=>{
   error='Kokoro installation failed. Check internet access, npm, and free disk space, then retry.'
   throw Error(error)
 }).finally(()=>{installation=undefined})
 return installation
}

let worker:ChildProcess|undefined
let idle:ReturnType<typeof setTimeout>|undefined
function synthesize(text:string,voice:string){
 clearTimeout(idle)
 const child=worker??=fork(join(dir,'engine.mjs'),[],{cwd:dir,execArgv:[],stdio:['ignore','ignore','ignore','ipc']})
 return new Promise<string>((resolve,reject)=>{
   function finish(audio?:string){
     clearTimeout(timer)
     child.off('error',fail).off('exit',fail).off('message',receive)
     if(!audio){
       worker=undefined
       child.kill()
       reject(Error('Local voice generation failed. Try a shorter phrase.'))
       return
     }
     idle=setTimeout(()=>{child.kill();worker=undefined},90000)
     child.unref()
     child.channel?.unref()
     idle.unref()
     resolve(audio)
   }
   const fail=()=>finish()
   const receive=(result:{audio?:string})=>finish(result.audio)
   const timer=setTimeout(fail,90000)
   child.ref()
   child.channel?.ref()
   child.once('error',fail).once('exit',fail).once('message',receive)
   child.send({text,voice})
 })
}
let queue=Promise.resolve()
let waiting=0
export async function speak(text:string,voice:string):Promise<string>{
 if(typeof text!=='string'||!text.trim()||text.length>500||!voices.includes(voice))throw Error('Choose a listed voice and 1–500 characters.')
 if(!kokoroStatus().installed)throw Error('Install Kokoro first.')
 if(waiting>=8)throw Error('Local speech is busy.')
 waiting++
 const task=queue.then(()=>synthesize(text.trim(),voice))
 queue=task.then(()=>{},()=>{})
 try{return await task}finally{waiting--}
}
