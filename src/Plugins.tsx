import {useEffect,useRef,useState} from 'react'
import {Download,Volume2,Square,Shuffle} from 'lucide-react'
import type {Role} from './roles'
import type {Action} from './client'
import {assignVoices,selectVoice,type VoiceConfig} from './voices'
import './plugins.css'

type Status={whisper?:{installed:boolean;installing:boolean;message:string};installed:boolean;installing:boolean;error?:string;size:string;voices:string[]}
type Props={page?:'Staff voices'|'Dictation';action:Action;roles:Role[];config:VoiceConfig;save:(v:VoiceConfig)=>void}

function voiceLabel(id:string){
 const [prefix,...parts]=id.split('_')
 if(!parts.length)return id
 return parts.map(part=>part.charAt(0).toUpperCase()+part.slice(1)).join(' ')+(prefix[0]==='a'?' · US':prefix[0]==='b'?' · UK':'')
}

export default function Plugins({page,action,roles,config,save}:Props){
 const [status,setStatus]=useState<Status>()
 const [check,refresh]=useState(0)
 const [error,fail]=useState('')
 const [starting,start]=useState(false)
 const [playing,play]=useState('')
 const [manual,showPlayer]=useState(false)
 const audio=useRef<HTMLAudioElement>(null)
 const ticket=useRef(0)
 const ids=status?.voices??[]
 const enough=new Set(ids).size>=roles.length
 const key=JSON.stringify([roles.map(r=>r.name),ids,config.voices])

 useEffect(()=>{
   let closed=false
   let timer:ReturnType<typeof setTimeout>
   async function poll(){
     try{
       const result:Status=await action('voiceStatus')
       if(closed)return
       setStatus(result)
       if(result.whisper?.installed&&!document.querySelector('meta[name=local-speech]')){
         const meta=document.createElement('meta');meta.name='local-speech';document.head.append(meta)
       }
       if(result.installing||result.whisper?.installing)timer=setTimeout(poll,1800)
     }catch{if(!closed)fail('Unable to check the voice plugin.')}
   }
   void poll()
   return ()=>{closed=true;clearTimeout(timer)}
 },[action,check])

 useEffect(()=>{
   if(config.enabled&&status?.installed&&enough){
     const next=assignVoices(config,roles,ids)
     if(next!==config)save(next)
   }
 },[key,config.enabled,status?.installed])

 function stop(){
   ticket.current++
   audio.current?.pause()
   play('')
   showPlayer(false)
 }
 useEffect(()=>{
   const player=audio.current
   return ()=>{ticket.current++;player?.pause()}
 },[])
 useEffect(()=>{
   if(audio.current)audio.current.volume=config.volume
   if(!config.enabled||config.muted||!config.volume)stop()
 },[config.volume,config.enabled,config.muted])

 async function preview(name:string,voice:string){
   stop()
   if(playing===name)return
   const current=ticket.current
   play(name)
   fail('')
   try{
     const src=await action('speak',{text:"Hi, I'm "+name+". I'm ready for the next assignment.",voice})
     const player=audio.current
     if(!player||current!==ticket.current)return
     player.src=src
     await player.play()
   }catch(e){
     if(current!==ticket.current)return
     if(e instanceof Error&&e.name==='NotAllowedError')showPlayer(true)
     else{stop();fail('Could not play the voice. Try previewing again.')}
   }
 }
 async function install(){
   start(true)
   fail('')
   try{
     await action('installVoice')
     setStatus(old=>old&&{...old,installing:true,error:undefined})
     refresh(i=>i+1)
   }catch{fail('Download could not start. Check the office connection.')}
   finally{start(false)}
 }
 const busy=starting||status?.installing
 const change=(patch:Partial<VoiceConfig>)=>save({...config,...patch})
 return <section className="voice-plugin" aria-label={page??"Kokoro voice plugin"}>
     {error&&<><small role="alert">{error}</small><button onClick={()=>{fail('');refresh(i=>i+1)}}>Check again</button></>}
   {page==='Dictation'&&!error&&!status?.whisper&&<small>{status?'Whisper is unavailable on this PC.':'Checking installation…'}</small>}
   {page!=='Dictation'&&<div className="voice-card">
     <strong><Volume2 size={19}/> Kokoro staff voices</strong>
     <small>English · Generated on your office PC · No audio API charges</small>
     <small>Hear task updates and handoffs. Idle staff stay silent.</small>
     {!status&&!error&&<small>Checking installation…</small>}
     {status&&!status.installed&&<button className="primary" disabled={!!busy} onClick={install}>
       <Download size={17}/>{busy?'Installing Kokoro…':'Download Kokoro · '+status.size}
     </button>}
     {status?.installed&&<label>Enable staff voices
       <input type="checkbox" checked={config.enabled} disabled={!enough&&!config.enabled}
         onChange={e=>save(assignVoices({...config,enabled:e.target.checked},roles,ids))}/>
     </label>}
     {status?.installed&&!enough&&<small>There are too few unique voices for this team.</small>}
     {status?.error&&!busy&&<small role="alert">{status.error}</small>}
   <audio ref={audio} hidden={!manual} controls={manual} onEnded={stop}/>
   {status?.installed&&config.enabled&&enough&&<>
     <label>Mute voices<input type="checkbox" checked={config.muted} onChange={e=>change({muted:e.target.checked})}/></label>
     <label>Show captions<input type="checkbox" checked={config.captions} onChange={e=>change({captions:e.target.checked})}/></label>
     <label>Volume · {Math.round(config.volume*100)}%
       <input aria-label="Voice volume" type="range" min="0" max="1" step=".01" value={config.volume} onChange={e=>change({volume:Number(e.target.value)})}/>
     </label>
     <div className="voice-heading"><strong>Team voices</strong>
       <button onClick={()=>{
         stop()
         const voices={...config.voices}
         for(const r of roles)delete voices[r.name]
         save(assignVoices({...config,voices},roles,ids))
       }}><Shuffle size={16}/> Shuffle</button>
     </div>
     <small>Each person has a different voice. Picking an assigned voice swaps the two.</small>
     {roles.map(({name})=>{
       const active=playing===name
       const voice=config.voices[name]
       return <div key={name} className="voice-row">
         <span>{name}</span>
         <select aria-label={'Voice for '+name} value={voice||''} onChange={e=>{stop();save(selectVoice(config,roles,name,e.target.value))}}>
           {ids.map(id=>{
             const other=roles.find(r=>r.name!==name&&config.voices[r.name]===id)
             return <option key={id} value={id}>{voiceLabel(id)}{other?' ↔ '+other.name:''}</option>
           })}
         </select>
         <button aria-label={(active?'Stop preview for ':'Preview voice for ')+name} disabled={!voice||config.muted||!config.volume} onClick={()=>preview(name,voice)}>
           {active?<Square size={16}/>:<Volume2 size={18}/>}
         </button>
       </div>
     })}
   </>}
   </div>}
   {page!=='Staff voices'&&status?.whisper&&<div className="voice-card">
     <strong>Whisper dictation</strong>
     {status.whisper.installed?<small>Installed · Speech is transcribed on the office PC. Open Manager → Talk to Rowan for a conversation.</small>:<>
       <small>Optional local English recognition. Without it, your browser may send audio to its speech service.</small>
       <button disabled={status.whisper.installing} onClick={()=>action('installWhisper').then(()=>refresh(i=>i+1)).catch(()=>fail('Could not start dictation setup.'))}>
         {status.whisper.installing?'Installing Whisper…':'Download Whisper · 488 MB model'}
       </button>
       {status.whisper.message&&<small role="alert">{status.whisper.message}</small>}
     </>}
   </div>}
 </section>
}
