import {useEffect,useRef,useState} from 'react'
import type {PointerEvent,ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {ChevronLeft,ChevronRight,Minus,Plus,X} from 'lucide-react'

// Use a top-layer dialog so previews can expand outside the office sheet.
export function ArtModal({name,close,children,wide=false}:{name:string;close:()=>void;children:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
   const element=ref.current!
   element.showModal()
   return ()=>element.close()
 },[])
 return createPortal(<dialog className={wide?'art-modal art-viewer':'art-modal'} ref={ref} aria-label={name}
   onCancel={e=>{e.preventDefault();e.stopPropagation();close()}}
   onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget&&!wide)close()}}
   onKeyDown={e=>e.stopPropagation()}>{children}</dialog>,document.body)
}

export type Slide={name:string;src:string;previous?:{name:string;src:string}}
const ratios:Record<string,number>={'16:9':16/9,'16:10':16/10,'4:3':4/3,'21:9':21/9}
type Size={w:number;h:number}
type Pan={x:number;y:number;z:number}
const home={x:0,y:0,z:1}
const clamp=(v:number,limit:number)=>Math.max(-limit,Math.min(limit,v))
function dimensions(image:Size,area:Size,crop:string){
 const ratio=ratios[crop]||image.w/image.h
 if(crop==='64 × 36')return {w:64,h:36,scale:Math.max(64/image.w,36/image.h)}
 const w=Math.min(area.w,area.h*ratio)
 const h=w/ratio
 const scale=Math.max(w/image.w,h/image.h)
 return {w,h,scale}
}

function Frame({slide,crop,overlay}:{slide:Pick<Slide,'name'|'src'>;crop:string;overlay:boolean}){
 const pane=useRef<HTMLDivElement>(null)
 const [area,setArea]=useState({w:1,h:1})
 const [image,setImage]=useState({w:1,h:1})
 const [view,setView]=useState(home)
 const points=useRef(new Map<number,{x:number;y:number}>())
 useEffect(()=>{
   const observer=new ResizeObserver(([e])=>setArea({w:e.contentRect.width,h:e.contentRect.height}))
   observer.observe(pane.current!)
   return ()=>observer.disconnect()
 },[])
 const fit=dimensions(image,area,crop)
 const frame={w:Math.min(area.w,fit.w*view.z),h:Math.min(area.h,fit.h*view.z)}
 const scale=fit.scale*view.z
 const menuScale=Math.min(fit.w/1672,fit.h/941)
 const x=clamp(view.x,(fit.w*view.z-frame.w)/2),y=clamp(view.y,(fit.h*view.z-frame.h)/2)
 function zoom(z:number,focusX=0,focusY=0){
   z=Math.min(Math.max(12,1/fit.scale),Math.max(Math.min(.25,1/fit.scale),z))
   const factor=z/view.z
   setView({z,x:x*factor+focusX*(1-factor),y:y*factor+focusY*(1-factor)})
 }
 function gesture(){
   const [a,b]=points.current.values()
   return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:{...a,d:0}
 }
 function move(e:PointerEvent<HTMLDivElement>){
   if(!points.current.has(e.pointerId))return
   const start=gesture()
   points.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
   const end=gesture()
   if(start.d&&end.d){
     const r=e.currentTarget.getBoundingClientRect()
     zoom(view.z*end.d/start.d,end.x-r.x-r.width/2,end.y-r.y-r.height/2)
   }else setView({...view,x:x+end.x-start.x,y:y+end.y-start.y})
 }
 return <div className="art-frame">
   <div className="art-frame-caption">{slide.name} · {image.w} × {image.h}</div>
   <div className="art-canvas" ref={pane}
     onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);points.current.set(e.pointerId,{x:e.clientX,y:e.clientY})}}
     onPointerMove={move} onLostPointerCapture={e=>points.current.delete(e.pointerId)}
     onWheel={e=>{const r=e.currentTarget.getBoundingClientRect();zoom(view.z*Math.exp(-e.deltaY*.001),e.clientX-r.x-r.width/2,e.clientY-r.y-r.height/2)}}>
     <div style={{width:frame.w,height:frame.h}}>
       <div style={{width:fit.w,height:fit.h,transform:'translate('+x+'px,'+y+'px) scale('+view.z+')'}}>
         <img src={slide.src} alt={slide.name} draggable="false" onLoad={e=>setImage({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight})}/>
         {overlay&&<div aria-hidden className="art-menu" style={{transform:'scale('+menuScale+')'}}>
           <strong>Menu</strong><span>Continue</span><span>New game</span><span>Settings</span>
         </div>}
       </div>
     </div>
   </div>
   <div className="art-controls">
     <button aria-label="Zoom out" onClick={()=>zoom(view.z/1.4)}><Minus/></button>
     <button onClick={()=>setView(home)}>Fit</button>
     <button onClick={()=>zoom(1/fit.scale)} title="Original pixels">1:1</button>
     <button aria-label="Zoom in" onClick={()=>zoom(view.z*1.4)}><Plus/></button>
     <small>{Math.round(scale*100)}%</small>
   </div>
 </div>
}

export default function ArtViewer({slides,initial,close}:{slides:Slide[];initial:number;close:()=>void}){
 const [index,select]=useState(initial)
 const [crop,setCrop]=useState('Original')
 const [overlay,toggle]=useState(false),[compare,showBoth]=useState(false)
 const slide=slides[index]
 const step=(n:number)=>select((index+n+slides.length)%slides.length)
 return <ArtModal name="Expanded artwork" close={close} wide>
   <div className="art-view" onKeyDown={e=>{
     if(e.target instanceof HTMLSelectElement)return
     if(e.key==='ArrowLeft')step(-1)
     if(e.key==='ArrowRight')step(1)
   }}>
     <div className="art-controls">
       <button aria-label="Previous image" disabled={slides.length<2} onClick={()=>step(-1)}><ChevronLeft/></button>
       <span aria-live="polite">{index+1} / {slides.length}</span>
       <button aria-label="Next image" disabled={slides.length<2} onClick={()=>step(1)}><ChevronRight/></button>
       <button aria-label="Close preview" onClick={close}><X/></button>
     </div>
     <div className="art-frames">
       {slide.previous&&compare&&<Frame key={'left'+index+crop} slide={slide.previous} crop={crop} overlay={overlay}/>}
       <Frame key={'right'+index+crop} slide={slide} crop={crop} overlay={overlay}/>
     </div>
     <div className="art-controls">
       <select aria-label="Preview ratio" value={crop} onChange={e=>setCrop(e.target.value)}>
         {['Original',...Object.keys(ratios),'64 × 36'].map(r=><option key={r}>{r}</option>)}
       </select>
       <button aria-pressed={overlay} onClick={()=>toggle(!overlay)}>Menu mockup</button>
       {slide.previous&&<button aria-pressed={compare} onClick={()=>showBoth(!compare)}>Compare</button>}
     </div>
   </div>
 </ArtModal>
}
