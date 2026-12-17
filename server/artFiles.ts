import {matchesImportedSprite,spriteMeta} from './artMetadata.ts'
import png from 'pngjs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import type {Store} from './store.ts'
import {visible} from './visible.ts'
import type {Asset} from './audioTransfer.ts'

export const digest=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex')
export const uri=(bytes:Buffer)=>'data:image/png;base64,'+bytes.toString('base64')
export function picture(bytes:Buffer){
 if(bytes.length<33||bytes.length>8*1024*1024||!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('Choose a PNG up to 8 MB.')
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
 if(!width||!height||width>8192||height>8192||width*height>16000000||!visible(uri(bytes)))throw Error('Choose a visible PNG up to 16 megapixels. Blank previews cannot be approved.')
 return {hash:digest(bytes),width,height}
}

// The displayed version and the installed bytes must have the same framing.
export function menuFrame(bytes:Buffer){
 const {width:w,height:h}=picture(bytes)
 const width=1672,height=941
 if(w===width&&h===height)return bytes
 const src=png.PNG.sync.read(bytes),dst=new png.PNG({width,height})
 const scale=Math.min(w/width,h/height)
 const dx=(w-width*scale)/2,dy=(h-height*scale)/2
 for(let y=0;y<height;y++){
   const row=Math.floor(dy+(y+.5)*scale)*w
   for(let x=0;x<width;x++){
     const pixel=row+Math.floor(dx+(x+.5)*scale)
     dst.data.writeUInt32BE(src.data.readUInt32BE(pixel*4),(y*width+x)*4)
   }
 }
 return png.PNG.sync.write(dst)
}
export function secureDirectory(path:string){
 const stat=lstatSync(path)
 if(!stat.isDirectory()||stat.isSymbolicLink()||realpathSync.native(path)!==path)throw Error('Use a regular directory without links.')
 return path
}
export function readSimple(path:string){
 const stat=lstatSync(path)
 if(!stat.isFile()||stat.nlink!==1||stat.size>8388608||realpathSync.native(path)!==path)throw Error('Choose a regular unlinked file up to 8 MB.')
 return readFileSync(path)
}
export function reference(root:string,relative:string){
 if(typeof relative!=='string'||relative.length>450||!/^([\p{L}\p{N}_()-][\p{L}\p{N}_ .()-]*\/)*[\p{L}\p{N}_()-][\p{L}\p{N}_ .()-]*\.png$/iu.test(relative))throw Error('Choose a project-relative PNG reference.')
 const parts=relative.split('/'),file=parts.pop()!
 let here=secureDirectory(root)
 for(const part of parts){
   here=secureDirectory(join(here,part))
   if(existsSync(join(here,'.git')))throw Error('Choose references in this project.')
 }
 return readSimple(join(here,file))
}
function imagePath(db:Store,project:string,hash:string,create=false){
 if(!/^[\w-]+$/.test(project)||!/^[a-f0-9]{64}$/.test(hash))throw Error('Invalid image identity.')
 let dir=realpathSync(db.dir)
 for(const part of ['artwork',project]){
   const path=join(dir,part)
   if(create&&!existsSync(path))mkdirSync(path)
   dir=secureDirectory(path)
 }
 return join(dir,hash+'.png')
}
export function storeImage(db:Store,project:string,bytes:Buffer){
 const info=picture(bytes),file=imagePath(db,project,info.hash,true)
 if(!existsSync(file))writeFileSync(file,bytes,{flag:'wx'})
 else if(digest(readSimple(file))!==info.hash)throw Error('The saved preview changed outside the studio. Restore the original before continuing.')
 return info
}
export function stored(db:Store,project:string,hash:string){
 const bytes=readSimple(imagePath(db,project,hash))
 if(digest(bytes)!==hash)throw Error('Artwork changed after review. Check the saved version before continuing.')
 return bytes
}
export function checkArtwork(root:string,assets:Asset[]){
 const dir=secureDirectory(join(secureDirectory(root),'Assets'))
 secureDirectory(join(dir,'PinewaterArt'))
 for(const a of assets){
   if(!/^Assets\/PinewaterArt(?:\.meta|\/PW_[0-9a-f-]+\.png(?:\.meta)?)$/.test(a.path))
     throw Error('Unity artwork changed. Review '+a.path)
   const bytes=readSimple(join(root,a.path))
   if(digest(bytes)===a.hash)continue
   // Require the matching image in this same receipt. Its bytes are always
   // checked in this loop, regardless of the order of the two entries.
   if(/^Assets\/PinewaterArt\/PW_[0-9a-f-]{36}\.png\.meta$/.test(a.path)){
     const image=a.path.slice(0,-5),guid=digest(image).slice(0,32)
     if(assets.some(entry=>entry.path===image)&&a.hash===digest(spriteMeta(guid))&&matchesImportedSprite(bytes,guid))continue
   }
   throw Error('Unity artwork changed. Review '+a.path)
 }
}
