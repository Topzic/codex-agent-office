import {request} from './client'

export function localSpeech(status:(text:string)=>void,finish:(text:string,error?:string)=>void){
 const context=new AudioContext({sampleRate:16000})
 let stream:MediaStream|undefined,closed=false,heard=false
 const chunks:string[]=[]
 let timeout=setTimeout(stop,60000)
 function abort(){
   closed=true
   clearTimeout(timeout)
   stream?.getTracks().forEach(t=>t.stop())
   if(context.state!=='closed')void context.close()
 }
 async function stop(){
   if(closed)return
   abort()
   if(!heard)return finish('','No microphone signal. Check your input device and mute switch.')
   status('Transcribing on your PC…')
   try{finish(await request('transcribe',{audio:btoa(chunks.join(''))}))}
   catch(e){finish('',(e as Error).message)}
 }
 async function start(){
   try{
     await context.resume()
     if(closed)return
     stream=await navigator.mediaDevices.getUserMedia({audio:true})
     if(closed){abort();return}
     await context.audioWorklet.addModule('/pcm.js')
     if(closed)return
     clearTimeout(timeout)
     timeout=setTimeout(stop,60000)
     const node=new AudioWorkletNode(context,'pine-pcm')
     node.port.onmessage=({data}:{data:Int16Array})=>{
       if(closed)return
       const peak=data.reduce((a,b)=>Math.max(a,Math.abs(b)),0)
       heard ||= peak>100
       chunks.push(String.fromCharCode(...new Uint8Array(data.buffer)))
       if(chunks.length%3===0)status((peak>100?'Hearing audio':'Mic quiet')+' · '+Math.ceil(chunks.length/10)+'s / 60s · Tap stop to transcribe')
       if(chunks.length>=600)void stop()
     }
     context.createMediaStreamSource(stream).connect(node).connect(context.destination)
   }catch(e){
     if(closed)return
     abort()
     finish('',(e as Error).name==='NotAllowedError'?'Allow microphone access in site settings.':'Cannot open this microphone. Try keyboard dictation.')
   }
 }
 void start()
 return {abort,stop}
}
