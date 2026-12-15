import {useEffect,useState,type ReactNode} from 'react'
import type {Action} from './client'

export function Scene({id,frame,action,children}:{children?:ReactNode;id:string;frame:string;action:Action}){
 const [src,set]=useState('')
 const [expanded,toggle]=useState(false)
 useEffect(()=>{
   let live=true
   action('scene',{id,frame}).then(value=>{if(live)set(value||'missing')},()=>{if(live)set('missing')})
   return ()=>{live=false}
 },[id,frame,action])
 if(!src||src==='missing')return <small>{src?'No visible screenshot. Capture again with the scene visible in Unity.':'Loading Scene view…'}</small>
 return <><button type="button" aria-expanded={expanded} onClick={()=>toggle(!expanded)}
   style={{display:'grid',maxWidth:'100%',width:expanded?'100%':'180px',gap:4,padding:5}}>
   <img src={src} alt="Unity screenshot" style={{width:'100%',minWidth:0}}/>
   {expanded?'Collapse screenshot':'Expand screenshot'}
 </button>{children}</>
}
