import {useEffect,useRef,useState} from 'react'
import './ambience.css'

type Mode='auto'|'forest'|'rain'
type Prefs={enabled:boolean;mode:Mode;level:number;typing:number}
type Props={weather?:string;working:boolean;quiet:boolean;settings:boolean}
const key='pinewater.ambience.v1'
const defaults:Prefs={enabled:false,mode:'auto',level:24,typing:16}
function load():Prefs{
 try{
   const value=JSON.parse(localStorage.getItem(key)??'null')
   const valid=(x:number)=>Number.isFinite(x)&&x>=0&&x<=100
   if(typeof value?.enabled==='boolean'&&['auto','forest','rain'].includes(value.mode)&&valid(value.level)&&valid(value.typing))return value
 }catch{/* Local preferences are optional. */}
 return defaults
}

function mixer(){
 const context=new AudioContext()
 const ambient=context.createGain(),keys=context.createGain()
 ambient.gain.value=keys.gain.value=0
 ambient.connect(context.destination)
 keys.connect(context.destination)
 const clips=new Map<string,Promise<AudioBuffer>>()
 function clip(name:string){
   const cached=clips.get(name)
   if(cached)return cached
   const pending=fetch('/audio/'+name).then(response=>{
     if(!response.ok)throw Error('Missing recording')
     return response.arrayBuffer()
   }).then(data=>context.decodeAudioData(data)).catch(error=>{clips.delete(name);throw error})
   clips.set(name,pending)
   return pending
 }
 return {context,ambient,keys,clip}
}

export function useAmbience({weather,working,quiet,settings}:Props){
 const [prefs,set]=useState(load)
 const [audio,connect]=useState<ReturnType<typeof mixer>>()
 const [error,fail]=useState('')
 const [visible,show]=useState(!document.hidden)
 const previous=useRef(working)
 const track=prefs.mode==='auto'?(weather==='rain'?'rain':'forest'):prefs.mode
 const enabled=prefs.enabled
 const update=(next:Partial<Prefs>)=>{
   const value={...prefs,...next}
   set(value)
   try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Keep session settings. */}
 }
 useEffect(()=>{
   const change=()=>show(!document.hidden)
   document.addEventListener('visibilitychange',change)
   return ()=>document.removeEventListener('visibilitychange',change)
 },[])
 useEffect(()=>{
   if(!enabled){connect(undefined);fail('');return}
   let node:ReturnType<typeof mixer>
   try{node=mixer()}catch{fail('Audio is unavailable in this browser.');return}
   connect(node)
   const unlock=()=>{
     if(node.context.state==='suspended'&&!document.hidden)
       void node.context.resume().catch(()=>fail('Tap the page to enable playback.'))
   }
   unlock()
   document.addEventListener('pointerdown',unlock)
   document.addEventListener('keydown',unlock)
   return ()=>{
     document.removeEventListener('pointerdown',unlock)
     document.removeEventListener('keydown',unlock)
     void node.context.close()
   }
 },[enabled])
 useEffect(()=>{
   if(!audio||!enabled)return
   const {ambient,keys,context}=audio
   const scale=visible?(quiet ? .12 : 1):0
   ambient.gain.setTargetAtTime(scale*prefs.level/100,context.currentTime,.055)
   keys.gain.setTargetAtTime(scale*prefs.typing/100,context.currentTime,.025)
 },[audio,prefs,visible,quiet,enabled])
 useEffect(()=>{
   if(!audio||!enabled||!visible)return
   let cancelled=false,source:AudioBufferSourceNode|undefined
   fail('')
   audio.clip(track+'.mp3').then(buffer=>{
     if(cancelled)return
     source=audio.context.createBufferSource()
     source.buffer=buffer
     source.loop=true
     source.connect(audio.ambient)
     source.start()
   }).catch(()=>{if(!cancelled)fail('Could not load the '+track+' recording.')})
   return ()=>{cancelled=true;source?.stop()}
 },[audio,enabled,track,visible])
 useEffect(()=>{
   const started=working&&!previous.current
   previous.current=working
   if(!started||!audio||!visible||!enabled||audio.context.state!=='running')return
   let cancelled=false,source:AudioBufferSourceNode|undefined
   audio.clip('typing.wav').then(buffer=>{
     if(cancelled)return
     source=audio.context.createBufferSource()
     source.buffer=buffer
     source.connect(audio.keys)
     source.start()
   }).catch(()=>{if(!cancelled)fail('Could not load the typing recording.')})
   return ()=>{cancelled=true;source?.stop()}
 },[working,audio,enabled,visible])

 const controls=settings?<section className="ambience-plugin" aria-label="Office ambience">
   <label><strong>Office ambience</strong><input type="checkbox" checked={enabled} onChange={e=>update({enabled:e.target.checked})}/></label>
   <small>Local recordings · Saved on this device · No AI usage</small>
   {enabled&&<>
     <label>Background
       <select value={prefs.mode} onChange={e=>update({mode:e.target.value as Mode})}>
         <option value="auto">Weather · {track==='rain'?'Rain':'Forest'}</option>
         <option value="forest">Forest</option>
         <option value="rain">Rain</option>
       </select>
     </label>
     <label>Ambience · {prefs.level}%<input type="range" aria-label="Ambience volume" min={0} max={100} value={prefs.level} onChange={e=>update({level:Number(e.target.value)})}/></label>
     <label>Typing · {prefs.typing}%<input type="range" aria-label="Typing volume" min={0} max={100} value={prefs.typing} onChange={e=>update({typing:Number(e.target.value)})}/></label>
     <small>Typing plays when work starts. Sounds soften during speech and pause when this tab is hidden.</small>
     {error&&<small role="alert">{error}</small>}
   </>}
 </section>:null
 return {enabled,controls,enable:(enabled:boolean)=>update({enabled})}
}
