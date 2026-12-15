import {execFile} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {promisify} from 'node:util'

const run=promisify(execFile)
const options={windowsHide:true,timeout:240000}
let setup:Promise<void>|undefined

export function installAudio(){
 if(setup)return setup
 setup=install().finally(()=>{setup=undefined})
 return setup
}

async function install(){
 const root=resolve('runtime')
 const config=join(root,'sound-python.local')
 if(existsSync(config))throw Error('Check the existing sound-python.local configuration on the office PC.')
 mkdirSync(root,{recursive:true})
 const dir=mkdtempSync(join(root,'audio-'))
 const python=join(dir,process.platform==='win32'?'Scripts/python.exe':'bin/python')
 const packages=['numpy==2.4.6','scipy==1.17.1','soundfile==0.14.0','imageio-ffmpeg==0.8.2']
 try{
   let uv=true
   try{await run('uv',['--version'],options)}catch{uv=false}
   if(uv){
     await run('uv',['venv','--python','3.11',dir],options)
     await run('uv',['pip','install','--python',python,...packages],options)
   }else{
     await run(process.platform==='win32'?'py':'python3',['-m','venv',dir],options)
     await run(python,['-I','-m','pip','install','--only-binary=:all:',...packages],options)
   }
   await run(python,['-I','-c','import numpy, scipy.signal, soundfile, imageio_ffmpeg; imageio_ffmpeg.get_ffmpeg_version()'],options)
   writeFileSync(config,python,{flag:'wx'})
 }catch{throw Error('Audio setup failed. Check internet access and install uv or Python 3.11–3.13 on the office PC, then retry.')}
}
