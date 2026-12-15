import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {execFile} from 'node:child_process'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'

const cli=resolve('runtime/whisper/Release/whisper-cli.exe')
const model=resolve('runtime/whisper/small.en.bin')
export let localSpeechAvailable=existsSync(cli)&&existsSync(model)
let installing=false
let message=''
export function whisperStatus(){return {installed:localSpeechAvailable,installing,message}}
export function installWhisper(){
 if(installing||localSpeechAvailable)return
 if(process.platform!=='win32')throw Error('Local dictation requires Windows.')
 installing=true
 message=''
 execFile('powershell.exe',['-NoProfile','-NonInteractive','-File',resolve('scripts/setup-speech.ps1')],{windowsHide:true,timeout:900000},error=>{
   installing=false
   localSpeechAvailable=!error&&existsSync(cli)&&existsSync(model)
   if(!localSpeechAvailable)message='Installation failed. Check your connection, disk space and PowerShell script permissions.'
 })
}
let running=false

// Only 16 kHz mono signed PCM is accepted. Build the WAV header here so
// neither file paths nor decoder parameters come from the browser.
export async function transcribe(audio:unknown){
 if(!localSpeechAvailable||typeof audio!=='string'||audio.length>2560000||!/^[A-Za-z0-9+/]+={0,2}$/.test(audio))throw Error('Invalid audio or missing speech engine.')
 const pcm=Buffer.from(audio,'base64')
 if(pcm.length<9600||pcm.length%2)throw Error('Record a longer phrase.')
 if(running)throw Error('Local dictation is busy. Try again shortly.')
 const header=Buffer.from('524946460000000057415645666d74201000000001000100803e0000007d0000020010006461746100000000','hex')
 header.writeUInt32LE(pcm.length+36,4)
 header.writeUInt32LE(pcm.length,40)
 const dir=mkdtempSync(resolve(tmpdir(),'pine-speech-'))
 const file=resolve(dir,'clip.wav')
 running=true
 try{
   writeFileSync(file,Buffer.concat([header,pcm]),{flag:'wx',mode:0o600})
   return await new Promise<string>((resolve,reject)=>{
     const child=execFile(cli,['-m',model,'-f',file,'-nt','-np','-l','en'],{windowsHide:true,timeout:90000},(err,out)=>{
       if(err)reject(Error('Local transcription failed. Try a shorter phrase.'))
       else resolve(out.trim().replace(/\s+/g,' '))
     })
     child.stdin?.end()
   })
 }finally{
   running=false
   if(existsSync(file))unlinkSync(file)
   rmdirSync(dir)
 }
}
