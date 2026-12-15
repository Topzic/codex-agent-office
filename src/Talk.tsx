import {useEffect,useRef,useState} from 'react'
import {request} from './client'
import Dictation from './Dictation'
import type {useVoices} from './VoicePlayer'
import './talk.css'

type Message={speaker:'Director'|'Rowan';message:string}
export default function Talk({mic,project,player,plugins,back,startListening}:{mic:boolean;startListening:boolean;project:string;player:ReturnType<typeof useVoices>;plugins:()=>void;back:()=>void}){
 const [history,update]=useState<Message[]>([])
 const [draft,write]=useState('')
 const [pending,wait]=useState(false)
 const [error,fail]=useState('')
 const [direct,enable]=useState(false)
 const active=useRef<AbortController|null>(null)
 const end=useRef<HTMLDivElement>(null)
 useEffect(()=>()=>{active.current?.abort();player.stop()},[])
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'})},[history,pending])
 async function ask(question=draft){
   if(!question.trim()||active.current)return
   if(question.length>2400){write(question);fail('Keep each question under 2,400 characters.');return}
   player.stop()
   const controller=new AbortController()
   active.current=controller
   wait(true);fail('');write('')
   try{
     const message=await request('talk',{project,question,history:history.slice(-6)},controller.signal)
     if(controller.signal.aborted)return
     update(old=>[...old,{speaker:'Director',message:question},{speaker:'Rowan',message}])
     player.say({name:'Rowan',text:message})
   }catch(e){
     write(question)
     if(!controller.signal.aborted)fail((e as Error).message)
   }finally{active.current=null;wait(false)}
 }
 return <section className="talk">
   <button onClick={back}>← Manager</button>
   <small>Only Rowan replies. Each question uses Codex and a short project status summary. No assignments or changes. Closing clears the conversation.</small>
   {(!player.config.enabled||player.config.muted)&&<button onClick={plugins}>Enable spoken replies in Plugins</button>}
   <div className="talk-log" aria-live="polite">
     {history.map((m,i)=><div className="bubble" key={i}><strong>{m.speaker==='Rowan'?'Rowan':'You'}</strong><p>{m.message}</p></div>)}
     {pending&&<button onClick={()=>active.current?.abort()}>Rowan is thinking · Cancel</button>}
     <div ref={end}/>
   </div>
   {error&&<small role="alert">{error}</small>}
   <Dictation mic={mic} startListening={startListening} current sending={pending} draft={draft} write={write} submit={()=>void ask()} chat
     recording={player.record} direct={direct&&!draft.trim()?q=>void ask(q):undefined}/>
   {mic&&document.querySelector('meta[name=local-speech]')&&<label>Send speech when I stop recording
     <input type="checkbox" checked={direct} disabled={pending||player.quiet} onChange={e=>enable(e.target.checked)}/>
   </label>}
   {mic&&<small>Tap the mic to interrupt a spoken reply. {direct?'Start with an empty box to send on stop.':'Review the text and tap the arrow to ask.'}</small>}
 </section>
}
