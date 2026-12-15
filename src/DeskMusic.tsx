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
 const bands=new Float32Array(16)
 const data=new Uint8Array(analyser.frequencyBinCount)
 const gain=context.createGain()
 context.createMediaElementSource(audio).connect(analyser).connect(gain).connect(context.destination)
 return {audio,context,gain,spectrum(){
   analyser.getByteFrequencyData(data)
   let start=1
   for(let i=0;i<bands.length;i++){
     const end=Math.max(start+1,Math.round(2**((i+1)*9/16)))
     let peak=0
     for(;start<end;start++)peak=Math.max(peak,data[start])
     bands[i]=Math.min(1,Math.max(0,(peak-45)/(198-i*5)))
   }
   return bands
 }}
}

export function useDeskMusic(quiet:boolean){
 const source=useRef<ReturnType<typeof mixer>|null>(null)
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
 const controls=<section className="ambience-plugin" aria-label="Desk music">
   <strong>Lo-fi · Sound &amp; play</strong>
   <small>Tap the audio desk or either speaker to play and pause. Music follows you across rooms.</small>
   <button aria-pressed={playing} onClick={toggle}><Music2 size={16}/>{playing?'Pause lo-fi':loading?'Cancel playback':'Play lo-fi'}</button>
   <label>Music · {volume}%<input aria-label="Music volume" type="range" value={volume} min={0} max={100} onChange={e=>{
     adjust(Number(e.target.value));localStorage.setItem('office.music.volume',e.target.value)
   }}/></label>
   <small>Chill lofi inspired · omfgdude · CC0</small>
   {error&&<small role="alert">Music could not play. Tap play to retry.</small>}
 </section>
 return {toggle,controls,playing,spectrum:()=>source.current?.spectrum()}
}

// Only replace the track lanes, leaving the editor chrome and pop filter intact.
export function monitorSpectrum(g:Phaser.GameObjects.Graphics,bands?:Float32Array){
 g.fillStyle(0x191833).fillRect(531,359,100,60)
 for(let row=0;row<11;row++){
   g.fillStyle(0x30294a).fillRect(533,414-row*5,95,3)
 }
 for(let i=0;i<16;i++){
   const height=Math.round(10*(bands?.[i]??.48+.25*Math.cos(i*1.4)))
   const x=533+i*6
   for(let row=0;row<=height;row++){
     const color=row>=9?0xff987c:row>=7?0xffca72:row>=5?0x71ebc3:row>=3?0x44bfe4:row>=1?0x8176dc:0xb16ad7
     g.fillStyle(color).fillRect(x,414-row*5,5,3)
   }
 }
}
