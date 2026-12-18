import {execFile,spawn} from 'node:child_process'
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {isAbsolute,join} from 'node:path'
import {promisify} from 'node:util'
import png from 'pngjs'
import {digest,picture,readSimple,uri} from './artFiles.ts'
import {structured} from './codex.ts'
import type {Work} from './work.ts'
import type {Generate} from './artCodex.ts'

export const executable=()=>[process.env.ASEPRITE_PATH,join(homedir(),'Desktop','aseprite','build','bin','aseprite.exe'),
 'C:/Program Files/Aseprite/Aseprite.exe','C:/Program Files (x86)/Steam/steamapps/common/Aseprite/Aseprite.exe']
 .find((s):s is string=>!!s&&isAbsolute(s)&&existsSync(s))

export function pixelSize(brief:string,size?:number){
 const m=brief.match(/\b(\d{1,4})\s*[x×]\s*(\d{1,4})\b/i)
 if(size===undefined&&!/\bpixel[ -]?art\b|\bpixel sprite/i.test(brief))return
 const n=size??Number(m?.[1]??32)
 if(!Number.isInteger(n)||n<8||n>128||m&&(Number(m[1])!==n||Number(m[2])!==n))throw Error('Use a matching square canvas from 8 to 128 pixels.')
 return n
}
export function inspectPixels(bytes:Buffer,size?:number){
 const {width,height}=picture(bytes)
 if(size&&(width!==size||height!==size))throw Error('Expected '+size+' × '+size+' native pixels.')
 if(width*height>1048576)throw Error('Choose a sprite reference up to one megapixel.')
 const {data}=png.PNG.sync.read(bytes)
 const counts=new Map<string,number>()
 let left=width,right=-1,top=height,bottom=-1,clear=0
 for(let i=0;i<data.length;i+=4){
   if(!data[i+3]){clear++;continue}
   if(size&&data[i+3]!==255)throw Error('Remove partially transparent pixels.')
   const x=i/4%width,y=Math.floor(i/4/width)
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
   const c=data.toString('hex',i,i+3)
   counts.set(c,(counts.get(c)??0)+1)
 }
 if(size&&(!clear||right<0||counts.size>32))throw Error('Use transparent space and 4–32 opaque colors.')
 return {palette:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,32).map(([c])=>c),bounds:[left,top,right,bottom],width,height}
}
const symbols='123456789ABCDEFGHIJKLMNOPQRSTUVW'
type Drawing={palette:string[];layers:{name:string;rows:string[]}[]}
export async function assemble(size:number,d:Drawing,signal:AbortSignal){
 const exe=executable()
 if(!exe)throw Error('Install Aseprite or configure ASEPRITE_PATH and restart the office.')
 pixelSize('',size)
 if(!Array.isArray(d.palette)||!d.palette.length||d.palette.length>32||d.palette.some(c=>typeof c!=='string'||!/^#[a-f0-9]{6}$/i.test(c))||
    !Array.isArray(d.layers)||!d.layers.length||d.layers.length>8)throw Error('Invalid palette or layers.')
 const lines=['local s=Sprite('+size+','+size+',ColorMode.RGB)','local layer','local img']
 const expected=Buffer.alloc(size*size*4)
 for(const [i,l] of d.layers.entries()){
   if(!Array.isArray(l.rows)||l.rows.slice(size).some(row=>typeof row!=='string'||/[^.]/.test(row)))throw Error('Layer exceeds canvas height.')
   const name=String(l.name).replace(/[^a-z0-9 _-]/gi,'').slice(0,36)||'Layer'
   lines.push('layer='+(i?'s:newLayer()':'s.layers[1]'),'layer.name="'+name+'"','img=Image(s.spec)')
   for(const [y,row] of l.rows.slice(0,size).entries()){
     if(typeof row!=='string'||row.length>size&&/[^.]/.test(row.slice(size)))throw Error('Drawing exceeds canvas width.')
     for(const [x,ch] of [...row.slice(0,size)].entries()){
       if(ch==='.')continue
       const color=d.palette[symbols.indexOf(ch)]
       if(!color)throw Error('Unknown palette index '+ch)
       const rgb=Buffer.from(color.slice(1),'hex')
       expected.set([...rgb,255],4*(y*size+x))
       lines.push('img:drawPixel('+x+','+y+',app.pixelColor.rgba('+rgb.join(',')+',255))')
     }
   }
   lines.push('s:newCel(layer,1,img)')
 }
 lines.push('s:saveAs("sprite.aseprite")','s:flatten()','s:saveAs("sprite.png")')
 const dir=mkdtempSync(join(tmpdir(),'pine-pixels-'))
 try{
   writeFileSync(join(dir,'draw.lua'),lines.join('\n'))
   await promisify(execFile)(exe,['-b','--script','draw.lua'],{cwd:dir,windowsHide:true,timeout:30000,signal,env:{...process.env,APPDATA:dir}})
   const bytes=readSimple(join(dir,'sprite.png')),source=readSimple(join(dir,'sprite.aseprite'))
   const stats=inspectPixels(bytes,size)
   if(!png.PNG.sync.read(bytes).data.equals(expected)||source.readUInt16LE(4)!==0xa5e0)throw Error('Aseprite export differs from the design.')
   return {bytes,source,stats}
 }finally{rmSync(dir,{recursive:true,force:true})}
}
export function openCopy(bytes:Buffer){
 const exe=executable()
 if(!exe)throw Error('Aseprite unavailable.')
 const dir=mkdtempSync(join(tmpdir(),'pine-edit-')),file=join(dir,'sprite.aseprite')
 writeFileSync(file,bytes,{flag:'wx'})
 const child=spawn(exe,[file],{cwd:dir,stdio:'ignore',env:{...process.env,APPDATA:dir}})
 return new Promise<void>((resolve,reject)=>{child.once('error',reject);child.once('spawn',()=>{child.unref();resolve()})})
}
export function pixelRenderer(work:Work,project:string,size:number,saveId:(id:string)=>void):Generate{
 return async (brief,images,model,signal,usage)=>{
   const refs=images.map(b=>inspectPixels(b))
   const dir=mkdtempSync(join(tmpdir(),'pine-layout-'))
   try{
     const prompt=['Design one native '+size+' by '+size+' pixel inventory sprite. Return only JSON. No tools, code, files or image generation.',
       'Use 4-32 distinct #RRGGBB palette entries. Use 2-5 named transparent layers bottom to top. Each layer has rows of characters starting at top left. Dot is transparent. Palette indices in order: '+symbols+'. Omit trailing dots or empty bottom rows. No spaces. Keep all pixels inside the canvas.',
       'Example format {"palette":["#442233","#dd3344"],"layers":[{"name":"Outline","rows":["....","..111"]},{"name":"Fill","rows":["....","...2"]}]}',
       'Match the scale, highlights, silhouette, outline and colors of references where applicable. Reference metrics: '+JSON.stringify(refs),brief].join('\n')
     const result=await work.run(dir,prompt,signal,(_,u)=>{if(u)usage(u)},false,images.length?uri(images.at(-1)!):undefined,model)
     const drawing=structured(result) as Drawing
     const {bytes,source}=await assemble(size,drawing,signal)
     const id=digest(source)
     work.db.put('pixel-source:'+project+':'+id,source.toString('base64'))
     saveId(id)
     return bytes
   }finally{rmSync(dir,{recursive:true,force:true})}
 }
}
