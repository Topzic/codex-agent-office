import {useEffect,useRef,useState} from 'react'
import type Phaser from 'phaser'
import {Music2} from 'lucide-react'

function mixer(){
 const context=new AudioContext()
 const audio=new Audio('/audio/lofi.mp3')
 audio.loop=true
 const analyser=context.createAnalyser()
 analyser.fftSize=2048
 analyser.smoothingTimeConstant=.74
 const bands=new Float32Array(20)
 const data=new Uint8Array(analyser.frequencyBinCount)
 const gain=context.createGain()
 context.createMediaElementSource(audio).connect(analyser).connect(gain).connect(context.destination)
 return {audio,context,gain,spectrum(){
   analyser.getByteFrequencyData(data)
   let start=1
   for(let i=0;i<bands.length;i++){
     const end=Math.max(start+1,Math.round(2**((i+1)*9/bands.length)))
     let peak=0
     for(;start<end;start++)peak=Math.max(peak,data[start])
     bands[i]=Math.min(1,Math.max(0,(peak-45)/(198-i*4)))
   }
   return bands
 }}
}

export function useDeskMusic(quiet:boolean){
 const source=useRef<ReturnType<typeof mixer>|null>(null)
 const [enabled,enable]=useState(()=>localStorage.getItem('office.music.enabled')==='true'||(localStorage.getItem('office.music.enabled')===null&&localStorage.getItem('office.music.volume')!==null))
 const [volume,adjust]=useState(()=>Number(localStorage.getItem('office.music.volume')??25))
 const [playing,set]=useState(false)
 const [error,fail]=useState(false)
 const [loading,wait]=useState(false)
 useEffect(()=>()=>{
   source.current?.audio.pause()
   void source.current?.context.close()
 },[])
 useEffect(()=>{
   function mix(){
     const player=source.current
     if(!player)return
     const level=document.hidden?0:volume/100*(quiet ? .12 : 1)
     player.gain.gain.setTargetAtTime(level,player.context.currentTime,.08)
   }
   mix()
   document.addEventListener('visibilitychange',mix)
   return ()=>document.removeEventListener('visibilitychange',mix)
 },[playing,volume,quiet])
 async function toggle(){
   if(!enabled)return
   if(playing||loading){
     source.current?.audio.pause()
     set(false);wait(false);return
   }
   fail(false)
   wait(true)
   try{
     const player=source.current??=mixer()
     player.gain.gain.value=0
     player.audio.onpause=()=>set(false)
     player.audio.onerror=()=>{fail(true);set(false)}
     await Promise.all([player.context.resume(),player.audio.play()])
     set(!player.audio.paused)
   }catch(e){if((e as Error).name!=='AbortError')fail(true)}
   finally{wait(false)}
 }
 function setEnabled(next:boolean){
   if(!next){
     source.current?.audio.pause()
     set(false);wait(false);fail(false)
   }
   enable(next)
   localStorage.setItem('office.music.enabled',String(next))
 }
 const controls=<section className="ambience-plugin" aria-label="Desk music">
   <strong>Lo-fi · Sound &amp; play</strong>
   <label>Enable desk music<input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/></label>
   <small>Tap the audio desk or either speaker to play and pause. Music follows you across rooms.</small>
   <button disabled={!enabled} aria-pressed={playing} onClick={toggle}><Music2 size={16}/>{playing?'Pause lo-fi':loading?'Cancel playback':'Play lo-fi'}</button>
   <label>Music · {volume}%<input aria-label="Music volume" type="range" value={volume} min={0} max={100} onChange={e=>{
     adjust(Number(e.target.value));localStorage.setItem('office.music.volume',e.target.value)
   }}/></label>
   <small>Chill lofi inspired · omfgdude · CC0</small>
   {error&&<small role="alert">Music could not play. Tap play to retry.</small>}
 </section>
 return {enabled,setEnabled,toggle,controls,playing,spectrum:()=>source.current?.spectrum()}
}

// Right edge of the glass in two-pixel strips around the pop filter.
// Leave those pixels transparent so the original day/night foreground shows.
const glass = [
 [344,360,661], [360,362,656], [362,364,652], [364,366,649],
 [366,368,647], [368,370,645], [370,373,643], [373,376,642],
 [376,392,641], [392,396,642], [396,399,644], [399,401,646],
 [401,403,648], [403,405,651], [405,407,655], [407,424,661]
]
const rows=Array.from({length:15},(_,row)=>{
 const y=419-row*5
 const edge=Math.min(...glass.filter(([a,b])=>a<y+3&&b>y).map(strip=>strip[2]))
 return {y,edge}
})

export function monitorSpectrum(g:Phaser.GameObjects.Graphics,bands?:Float32Array,playing=false){
 g.fillStyle(0x191833)
 for(const [top,bottom,edge] of glass)g.fillRect(498,top,edge-498,bottom-top)
 for(let i=0;i<20;i++){
   const height=playing?Math.round(14*(bands?.[i]??.48+.25*Math.cos(i*1.4))):0
   const x=500+i*8
   for(let row=0;row<=height;row++){
     const {y,edge}=rows[row]
     const width=Math.min(6,edge-x-1)
     if(width<=0)continue
     const color=row>=13?0xff987c:row>=10?0xffca72:row>=7?0x71ebc3:row>=4?0x44bfe4:row>=1?0x8176dc:0xb16ad7
     g.fillStyle(color).fillRect(x,y,width,3)
   }
 }
}
