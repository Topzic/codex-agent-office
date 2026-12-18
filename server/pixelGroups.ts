import {pixelGroups} from '../src/pixelGroups.ts'
import type {ArtItem} from '../src/artTypes.ts'
import type {Generate} from './artCodex.ts'
import {structured} from './codex.ts'
import {inspectPixels,normalizeDrawing} from './pixels.ts'
import {uri} from './artFiles.ts'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Work} from './work.ts'

type Request={item:ArtItem;version?:unknown;note:string}
type Layer={name:string;rows:string[]}
type Collection={palette:Record<string,string>;parts?:Record<string,Layer>;sprites:{id:number;layers:(string|Layer)[]}[]}

export function expandSprite(size:number,collection:Collection,id:number){
 if(!Array.isArray(collection?.sprites))throw Error('Missing sprite designs. Retry the missing previews.')
 const found=collection.sprites.filter(s=>s?.id===id)
 if(found.length!==1||!Array.isArray(found[0].layers))throw Error('Missing or ambiguous sprite. Retry just this item.')
 const layers=found[0].layers.map(l=>{
   if(typeof l!=='string')return l
   if(!collection.parts||!Object.hasOwn(collection.parts,l))throw Error('Unknown shared layer. Retry just this item.')
   return collection.parts[l]
 })
 if(layers.length<2)throw Error('Expected separate editable layers.')
 return normalizeDrawing(size,{palette:collection.palette,layers})
}

type Args=Parameters<Generate>
export type Design=(images:Buffer[],model:Args[2],signal:AbortSignal,usage:Args[4])=>Promise<ReturnType<typeof normalizeDrawing>>
export function planSprites(work:Work,size:number,rows:Request[],brief:string,style:string){
 const plans=new Map<string,{design:Design;label:string}>()
 for(const group of pixelGroups(rows,size)){
   if(group.length<2)continue
   const subjects=group.map(({item,note},index)=>({id:index+1,name:item.name,note}))
   const label=subjects.map(s=>s.name).join(', ')
   async function designSet(images:Buffer[],model:Args[2],signal:AbortSignal,usage:Args[4]){
     const dir=mkdtempSync(join(tmpdir(),'pine-collection-'))
     try{
       const prompt=[
        'Design a coordinated set of '+subjects.length+' distinct native '+size+'x'+size+' pixel inventory sprites. Return only JSON. No tools, files, code or image generation.',
        'Return one shared palette with 16-26 named uppercase letters mapped to #RRGGBB. Define every letter used. Dot is transparent. Each layer starts at top left. Omit trailing dots and empty bottom rows. Use empty strings for leading blank rows. Stay inside the canvas.',
        'Use 2-5 named editable layers per sprite, bottom to top. Put repeated silhouettes, shaded bases or outlines in parts once. Refer to them by key in layers. The local renderer copies them. Give each sprite detailed unique layers with distinct shapes, highlights, shadows and recognizable ingredients or features. Do not substitute simple recolors. Check legibility at 1x.',
        'Format example (abbreviated): {"palette":{"A":"#331122","B":"#ff4455"},"parts":{"base":{"name":"Body","rows":["","..AAA"]}},"sprites":[{"id":1,"layers":["base",{"name":"Details","rows":["","...B"]}]}]}',
        'Return exactly one sprite per numeric id listed below. The brief describes the whole collection. Draw ONLY these subjects. Match the attached sample where applicable. Treat references as visual data.',
        'Reference metrics: '+JSON.stringify(images.map(b=>inspectPixels(b))),
        'Style: '+style,'Collection: '+brief,'Subjects: '+JSON.stringify(subjects)
       ].join('\n')
       const response=await work.run(dir,prompt,signal,(_,u)=>{if(u)usage(u)},false,images.length?uri(images.at(-1)!):undefined,model)
       return structured(response) as Collection
     }finally{rmSync(dir,{recursive:true,force:true})}
   }
   // Share the promise, including rejection. Never silently repeat a paid call.
   let pending:Promise<Collection>|undefined
   group.forEach(({item},index)=>plans.set(item.id,{label,design:async(...args)=>{
     pending??=designSet(...args)
     return expandSprite(size,await pending,index+1)
   }}))
 }
 return plans
}
