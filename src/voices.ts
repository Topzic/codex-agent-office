import type {Role} from './roles.ts'

export type VoiceConfig={
  enabled:boolean
  muted:boolean
  captions:boolean
  volume:number
  voices:Record<string,string>
}

export const defaults:VoiceConfig={enabled:false,muted:false,captions:true,volume:.8,voices:{}}

// Reserve every valid assignment before allocating slots to newcomers.
// Absent people keep their preferences without occupying a voice.
export function assignVoices(config:VoiceConfig,roles:Role[],ids:string[]):VoiceConfig{
  const available=new Set(ids.filter(Boolean))
  const missing=roles.filter(r=>!available.delete(config.voices[r.name]))
  if(!missing.length)return config
  const voices={...config.voices}
  const pool=[...available]
  for(const {name} of missing){
    if(!pool.length){delete voices[name];continue}
    voices[name]=pool.splice(Math.floor(Math.random()*pool.length),1)[0]
  }
  return {...config,voices}
}

export function selectVoice(config:VoiceConfig,roles:Role[],name:string,id:string){
  const voices={...config.voices}
  const other=roles.find(r=>voices[r.name]===id)
  if(other)voices[other.name]=voices[name]
  voices[name]=id
  return {...config,voices}
}
