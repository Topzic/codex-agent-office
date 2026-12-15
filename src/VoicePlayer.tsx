import {useCallback,useEffect,useRef,useState} from 'react'
import {request} from './client'
import type {Role} from './roles'
import type {Task} from './domain'
import {announcement,type Line} from './announcements'
import {defaults,assignVoices,type VoiceConfig} from './voices'

const key='pinewater.voices.v1'
function readConfig(){
 try{return {...defaults,...JSON.parse(localStorage.getItem(key)||'{}')} as VoiceConfig}
 catch{return defaults}
}
export function useVoices(project:string,roles:Role[],tasks:Task[],suspend:boolean){
 const [config,set]=useState(readConfig)
 const [line,show]=useState<Line>()
 const [problem,warn]=useState('')
 const [recording,record]=useState(false)
 const last=useRef<{project:string;tasks:Task[]}|undefined>(undefined)
 const ctx=useRef<AudioContext|undefined>(undefined)
 const node=useRef<AudioBufferSourceNode|undefined>(undefined)
 const pending=useRef<Line[]>([])
 const version=useRef(0)
 const active=useRef(false)
 const live=useRef(config)
 live.current=config
 const stop=useCallback(()=>{
   version.current++
   pending.current=[]
   active.current=false
   node.current?.stop()
   node.current=undefined
   show(undefined)
   warn('')
 },[])
 const save=useCallback((value:VoiceConfig)=>{
   set(value)
   try{localStorage.setItem(key,JSON.stringify(value))}catch{}
 },[])
 useEffect(()=>{
   let disposed=false
   if(config.enabled)request('voiceStatus').then(s=>{
     if(disposed||!s.installed)return
     const next=assignVoices(live.current,roles,s.voices)
     if(next!==live.current)save(next)
   }).catch(()=>{})
   return ()=>{disposed=true}
 },[roles,config.enabled,project])
 useEffect(()=>{
   if(!config.enabled||config.muted||!config.volume)return
   function unlock(){
     try{
       ctx.current??=new AudioContext()
       if(ctx.current.state==='suspended')void ctx.current.resume().catch(()=>{})
     }catch{}
   }
   document.addEventListener('pointerdown',unlock)
   document.addEventListener('keydown',unlock)
   return ()=>{document.removeEventListener('pointerdown',unlock);document.removeEventListener('keydown',unlock)}
 },[config.enabled,config.muted,config.volume])
 useEffect(()=>{
   function hide(){if(document.hidden)stop()}
   document.addEventListener('visibilitychange',hide)
   return ()=>{document.removeEventListener('visibilitychange',hide);stop();void ctx.current?.close()}
 },[])
 useEffect(()=>{stop()},[project,config.enabled,config.muted,config.volume,suspend,recording])
 const play=useCallback(async function pump(){
   if(active.current)return
   const item=pending.current.shift()
   if(!item)return
   const v=version.current
   const voice=live.current.voices[item.name]
   if(!voice){void pump();return}
   if(!live.current.enabled||live.current.muted||!live.current.volume||document.hidden)return
   active.current=true
   show(item)
   warn('')
   function done(){
     if(v!==version.current)return
     active.current=false
     node.current=undefined
     show(undefined)
     void pump()
   }
   try{
     const data:string=await request('speak',{text:item.text,voice})
     if(v!==version.current)return
     const audio=ctx.current??=new AudioContext()
     if(audio.state!=='running'){
       warn('Tap to play')
       return
     }
     const samples=await audio.decodeAudioData(Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0)).buffer)
     if(v!==version.current)return
     const source=audio.createBufferSource()
     const gain=audio.createGain()
     gain.gain.value=live.current.volume
     source.buffer=samples
     source.connect(gain).connect(audio.destination)
     source.onended=done
     node.current=source
     source.start()
   }catch{
     if(v===version.current)warn('Voice unavailable · Retry')
   }
 },[])
 const say=useCallback((item:Line)=>{
   pending.current=[...pending.current.slice(-2),item]
   void play()
 },[play])
 useEffect(()=>{
   const prev=last.current
   last.current={project,tasks}
   if(!prev||prev.project!==project||!config.enabled||suspend||recording||document.hidden)return
   const old=new Map(prev.tasks.map(t=>[t.id,t]))
   for(const t of tasks){
     const update=announcement(old.get(t.id),t)
     if(update&&roles.some(r=>r.name===update.name))say(update)
   }
 },[tasks,project,config.enabled,suspend,recording])
 const controls=line&&<div className="office-speaking" aria-live="polite">
   <span><b>{line.name}</b> {config.captions?line.text:'· Voice'}</span>
   {problem&&<button onClick={()=>{stop();say(line)}}>{problem}</button>}
   <button onClick={stop} aria-label="Stop voice">Stop</button>
 </div>
 return {config,save,stop,say,controls,record,quiet:!!line||recording}
}
