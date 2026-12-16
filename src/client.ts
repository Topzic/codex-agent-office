import {describeError,type Recovery} from './recovery'
import {useCallback,useEffect,useRef,useState} from 'react'
import type {Snapshot} from './domain'

const token=document.querySelector<HTMLMetaElement>('meta[name="studio-token"]')?.content||''
export type Action=(op:string,data?:Record<string,unknown>)=>Promise<any>
export async function request(op:string,data?:Record<string,unknown>,signal?:AbortSignal){
 if(!token)throw Error('Open Start Office.bat to connect the local service.')
 const result=await fetch('/api',{signal,method:'POST',headers:{'Content-Type':'application/json','X-Studio':token},body:JSON.stringify({...data,op})})
 const body=await result.json()
 if(!result.ok)throw Object.assign(Error(body.error||'Service unavailable.'),{issue:body.issue})
 return body.result
}

export function useOffice(){
 const [state,set]=useState<Snapshot>()
 const [error,setError]=useState('')
 const [issue,setIssue]=useState<Recovery>()
 const fail=useCallback((message:string,info?:Recovery)=>{setError(message);setIssue(info)},[])
 const version=useRef(0)
 const refresh=useCallback(async()=>{
   const id=++version.current
   try{
     const next=await request('state')
     if(id===version.current)set(next)
   }catch(e){fail((e as Error).message)}
 },[])
 const action:Action=useCallback(async(op,data)=>{
   try{
     if(op==='state')return refresh()
     const result=await request(op,data)
     if(!['voiceStatus','installWhisper','installVoice','speak','connection','scene','unityStatus','profile','guide','readme','search','shutdown','readiness'].includes(op))await refresh()
     return result
   }catch(e){if(!['voiceStatus','speak','connection','unityStatus'].includes(op))fail((e as Error).message,(e as {issue?:Recovery}).issue??describeError((e as Error).message));throw e}
 },[refresh])
 useEffect(()=>{
   refresh()
   if(!token)return
   const events=new EventSource('/events')
   events.onmessage=refresh
   events.onerror=()=>fail('Reconnecting to the office. If the server restarted, reload this tab.')
   return ()=>events.close()
 },[refresh])
 return {state,action,error,issue,fail}
}
