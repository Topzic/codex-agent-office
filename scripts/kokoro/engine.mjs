import {env} from '@huggingface/transformers'
import {KokoroTTS} from 'kokoro-js'
env.allowRemoteModels=false
env.localModelPath=process.cwd()
env.useFSCache=false
const model=await KokoroTTS.from_pretrained('model',{dtype:'q8',device:'cpu'})
process.on('message',async ({text,voice})=>{
 try{
   const parts=[]
   while(text){
     const end=text.length<=200?text.length:Math.max(100,text.lastIndexOf(' ',200))
     const chunk=text.slice(0,end).trim()
     text=text.slice(end).trim()
     if(chunk)parts.push(Buffer.from((await model.generate(chunk,{voice})).toWav()))
   }
   const wav=Buffer.concat(parts.map((part,i)=>i?part.subarray(44):part))
   if(wav.toString('ascii',36,40)!=='data')throw Error('Unexpected audio format')
   wav.writeUInt32LE(wav.length-8,4)
   wav.writeUInt32LE(wav.length-44,40)
   process.send({audio:'data:audio/wav;base64,'+wav.toString('base64')})
 }catch{process.send({error:true})}
})
process.on('disconnect',()=>process.exit())
