import {spriteMeta} from './artMetadata.ts'
import {existsSync,mkdirSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {ArtAttachment,ArtBatch} from '../src/artTypes.ts'
import type {Task,Project,Plan} from '../src/domain.ts'
import type {Store,RecordTask} from './store.ts'
import {cleanAudio} from './changes.ts'
import type {Asset} from './audioTransfer.ts'
import {checkArtwork,digest,readSimple,secureDirectory,stored} from './artFiles.ts'

export function attachment(batch:ArtBatch):ArtAttachment{
 if(batch.items.some(i=>i.decision==='pending'||(batch.menu&&i.decision!=='approved')))throw Error('Finish reviewing each image before integration.')
 const files=batch.items.filter(i=>i.decision==='approved').map(i=>{
   const version=i.versions.find(v=>v.id===i.selected)
   if(!version)throw Error('Select an approved version for '+i.name)
   const path='Assets/PinewaterArt/PW_'+i.id+'.png'
   return {path,hash:version.hash,guid:digest(path).slice(0,32),item:i.id,version:version.id}
 })
 if(!files.length||new Set(files.map(f=>f.hash)).size!==files.length)throw Error('Choose distinct approved images before integration.')
 return {batch:batch.id,files}
}

export function artBrief(t:Task){
 if(!t.art)return ''
 return 'Approved artwork and single-sprite metadata are installed automatically alongside successful text edits. Reference these exact paths and GUIDs (sprite fileID 21300000) in order. Never generate assets, write image data as text or run rendering scripts. '+JSON.stringify(t.art.files)
}

const dir='Assets/PinewaterArt'
function prepare(db:Store,p:Project,t:RecordTask){
 const att=t.art!
 const batch=db.get<ArtBatch[]>('art:'+p.id,[]).find(b=>b.id===att.batch)
 if(!batch||batch.integration!==t.id||JSON.stringify(attachment(batch))!==JSON.stringify(att))throw Error('Artwork approval changed. Reopen the gallery.')
 const root=secureDirectory(p.root)
 secureDirectory(join(root,'Assets'))
 const path=join(root,dir)
 const files:{path:string;data:Buffer}[]=[]
 if(existsSync(path)){
   secureDirectory(path)
   readSimple(path+'.meta')
 }else files.push({path:dir+'.meta',data:Buffer.from('fileFormatVersion: 2\nguid: '+digest(dir).slice(0,32)+'\nfolderAsset: yes\nDefaultImporter:\n  externalObjects: {}\n')})
 for(const f of att.files){
   if(!/^Assets\/PinewaterArt\/PW_[a-f0-9-]{36}\.png$/.test(f.path))throw Error('Invalid Unity art target.')
   const data=stored(db,p.id,f.hash)
   const meta=spriteMeta(f.guid)
   files.push({path:f.path+'.meta',data:Buffer.from(meta)},{path:f.path,data})
 }
 for(const f of files)if(existsSync(join(root,f.path)))throw Error('The artwork destination already exists. Review '+f.path)
 cleanAudio(root,files.map(f=>f.path))
 return files
}
export function checkArt(db:Store,p:Project,t:RecordTask,plan:Plan){
 if(!t.art)return
 if(t.audio||plan.kind!=='implementation'||p.preset!=='game'||plan.files.some(f=>/^Assets[\\/]PinewaterArt(?:\.meta|[\\/]|$)/i.test(f)))throw Error('Keep artwork attachments separate from the implementation text files.')
 if(!t.previous)prepare(db,p,t)
}
export function applyArt<T extends object>(db:Store,p:Project,t:RecordTask,apply:(assets:Asset[])=>T){
 const files=prepare(db,p,t),assets:Asset[]=[]
 let created=false
 try{
   for(const f of files){
     const dest=join(p.root,f.path)
     secureDirectory(join(p.root,f.path===dir+'.meta'?'Assets':dir))
     writeFileSync(dest,f.data,{flag:'wx'})
     assets.push({path:f.path,hash:digest(f.data)})
     if(f.path===dir+'.meta'){mkdirSync(join(p.root,dir));created=true}
   }
   checkArtwork(p.root,assets)
   const result=apply(assets)
   return {...result,assets:[...(t.priorWork?.assets??[]),...assets]}
 }catch(e){
   for(const a of assets.reverse()){
     try{
       const target=join(p.root,a.path)
       if(digest(readSimple(target))!==a.hash)continue
       if(a.path===dir+'.meta'&&created)rmdirSync(join(p.root,dir))
       unlinkSync(target)
     }catch{/* Leave external changes intact. */}
   }
   throw e
 }
}
