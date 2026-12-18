import {useState,type CSSProperties} from 'react'
import type {ArtStudioState,ArtVersion} from './artTypes'
import {request} from './client'
import './pixels.css'

type Run=(mode:string,args?:object)=>Promise<ArtStudioState|undefined>
const lines=(s:string)=>s.split('\n').map(x=>x.trim()).filter(Boolean)
export function PixelSettings({studio,run,busy}:{studio:ArtStudioState;run:Run;busy:boolean}){
 const [size,resize]=useState(32),[names,name]=useState(''),[brief,write]=useState('')
 const [style,edit]=useState(studio.pixelStyle??''),[refs,change]=useState(studio.pixelRefs?.join('\n')??'')
 const [saved,mark]=useState(false)
 return <div className="art-stack">
  <strong>{studio.aseprite?'Aseprite detected':'Aseprite unavailable'}</strong>
  <small>{studio.aseprite?'Native RGBA · up to 32 opaque colors · transparent background':'Set ASEPRITE_PATH to your executable and restart Pinewater. PNG imports still work.'}</small>
  <details><summary>Project sprite style</summary>
    <label>Style notes<textarea value={style} maxLength={2000} onChange={e=>{edit(e.target.value);mark(false)}}/></label>
    <label>Reference PNG paths · one per line<textarea placeholder="Art/Inventory/Bowl.png" value={refs} onChange={e=>{change(e.target.value);mark(false)}}/></label>
    <small>Use up to six project sprites. The artist receives their color and size data and the latest reference image.</small>
    <button disabled={busy} onClick={async()=>mark(!!await run('pixelProfile',{style,references:lines(refs)}))}>{saved?'Style saved':'Save style'}</button>
  </details>
  <div className="pixel-sizes">{[16,32,48,64].map(n=><button key={n} aria-pressed={n===size} onClick={()=>resize(n)}>{n}×{n}</button>)}</div>
  <label>Canvas size in pixels<input type="number" min={8} max={128} value={size||''} onChange={e=>resize(Number(e.target.value))}/></label>
  <label>Sprite names · one per line, up to 16<textarea placeholder="Beetroot Stew" value={names} onChange={e=>name(e.target.value)}/></label>
  <label>Art direction<textarea placeholder="A warm terracotta bowl with ruby beet cubes and parsley" value={brief} maxLength={4000} onChange={e=>write(e.target.value)}/></label>
  <small>Approve the first sprite before generating the rest. Creating a batch uses no Codex tokens.</small>
  <button className="primary" disabled={busy||!brief.trim()||!lines(names).length||!Number.isInteger(size)||size<8||size>128} onClick={async()=>{
    if((style!==studio.pixelStyle||refs!==studio.pixelRefs?.join('\n'))&&!await run('pixelProfile',{style,references:lines(refs)}))return
    if(await run('create',{pixel:size,names:lines(names),brief,references:lines(refs)})){name('');write('')}
  }}>Create {size}×{size} batch</button>
 </div>
}

export function PixelPreview({v,src,reference,project,batch,item}:{v:ArtVersion;src:string;reference?:string;project:string;batch:string;item:string}){
 const [grid,toggle]=useState(false),[check,background]=useState(true),[error,fail]=useState('')
 const zoom=Math.max(1,Math.floor(192/v.width))
 async function source(open:boolean){
   try{
    fail('')
    const data=await request('art',{project,batch,item,version:v.id,mode:open?'pixelOpen':'pixelSource'})
    if(!open){
      const link=document.createElement('a')
      link.download='sprite-'+v.id.slice(0,8)+'.aseprite'
      link.href='data:application/octet-stream;base64,'+data
      link.click()
    }
   }catch(e){fail((e as Error).message)}
 }
 return <section className="pixel-proof">
   <div className={'pixel-board'+(check?' checks':'')}>
     <div className={'pixel-canvas'+(grid?' gridded':'')} style={{'--cell':zoom+'px',backgroundSize:(2*zoom)+'px '+(2*zoom)+'px'} as CSSProperties}>
       <img src={src} alt="Enlarged sprite" width={v.width*zoom}/>
     </div>
     <div><img className="pixel-actual" src={src} width={v.width} alt="Actual size"/><small>1×</small></div>
     {reference&&<div><img src={reference} width={64} alt="Reference sprite"/><small>Reference</small></div>}
   </div>
   <div className="pixel-sizes"><button aria-pressed={grid} onClick={()=>toggle(!grid)}>Grid</button><button aria-pressed={check} onClick={()=>background(!check)}>Checkerboard</button></div>
   <div className="pixel-colors">{v.colors?.map(c=><i key={c} title={'#'+c} style={{background:'#'+c}}/>)}</div>
   <small>{v.colors?.length} colors · {v.bounds&&((v.bounds[2]-v.bounds[0]+1)+' × '+(v.bounds[3]-v.bounds[1]+1))} visible · Hard edges</small>
   {v.sourceId&&<><button onClick={()=>source(false)}>Download .aseprite</button><button onClick={()=>source(true)}>Open copy in Aseprite</button><small>Save your copy and import the edited PNG as a new version.</small></>}
   {error&&<small role="alert">{error}</small>}
 </section>
}
