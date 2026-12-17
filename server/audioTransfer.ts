import {checkArtwork} from './artFiles.ts'
import {createHash} from 'node:crypto'
import {mkdirSync,rmdirSync,existsSync,lstatSync,realpathSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs'
import {join,resolve} from 'node:path'
import type {Store} from './store.ts'
import type {Project,Task} from '../src/domain.ts'
import type {Batch} from '../src/soundTypes.ts'
import type {Receipt} from './changes.ts'

export type Asset={path:string,hash:string}
const hash=(data:Buffer)=>createHash('sha256').update(data).digest('hex')
function folder(root:string,...parts:string[]){
 for(const path of [root,...parts.map((_,i)=>join(root,...parts.slice(0,i+1)))]){
   if(!lstatSync(path).isDirectory()||realpathSync.native(path).toLowerCase()!==resolve(path).toLowerCase())throw Error('Use an existing Unity Resources directory without links.')
 }
 return join(root,...parts)
}
function read(path:string){
 const stat=lstatSync(path)
 if(!stat.isFile()||stat.nlink!==1||stat.size>32000000)throw Error('Invalid or linked audio file.')
 return readFileSync(path)
}
export function attachment(db:Store,p:Project,batch:string){
 const b=db.get<Batch[]>('sounds:'+p.id,[]).find(b=>b.id===batch)
 if(!b?.folder||!/^([a-f0-9-]{36})$/i.test(batch)||!/^([a-f0-9-]+)$/i.test(p.id)||p.preset!=='game')throw Error('Choose an approved game audio batch.')
 const clips=b.clips.filter(c=>c.decision==='approved').map(c=>{
   if(!c.file||!/^[-\w]+\.wav$/.test(c.file))throw Error('Missing approved WAV.')
   return {file:c.file,hash:c.hash,path:'Assets/PinewaterAudio/Resources/PW_'+batch.slice(0,12)+'_'+c.file}
 })
 if(!clips.length)throw Error('Approve sounds first.')
 return {batch,clips}
}
export function audioBrief(t:Task){
 return t.audio?'Unity audio integration. Pinewater installs these approved WAVs and metadata automatically with successful code edits. Use extensionless paths relative to Resources. Specify only text changes in files and edits. No regeneration or manual copying. '+JSON.stringify(t.audio.clips.map(c=>c.path)):''
}
function meta(path:string){
 return Buffer.from(`fileFormatVersion: 2
guid: ${hash(Buffer.from(path)).slice(0,32)}
AudioImporter:
  externalObjects: {}
  serializedVersion: 8
  defaultSettings:
    serializedVersion: 2
    loadType: 0
    sampleRateSetting: 0
    sampleRateOverride: 44100
    compressionFormat: 1
    quality: 1
    conversionMode: 0
    preloadAudioData: 0
  platformSettingOverrides: {}
  forceToMono: 0
  normalize: 1
  loadInBackground: 0
  ambisonic: 0
  3D: 1
  userData:
  assetBundleName:
  assetBundleVariant:
`)
}
export function checkAssets(root:string,assets:Asset[]){
 const art=assets.filter(a=>a.path.startsWith('Assets/PinewaterArt'))
 if(art.length)checkArtwork(root,art)
 if(art.length===assets.length)return
 folder(root,'Assets','PinewaterAudio','Resources')
 for(const a of assets.filter(a=>!art.includes(a))){
   if(!folders.some(f=>a.path===f+'.meta')&&!/^Assets\/PinewaterAudio\/Resources\/PW_[-\w]+\.wav(\.meta)?$/.test(a.path)||hash(read(join(root,a.path)))!==a.hash)throw Error('Unity audio changed. Review '+a.path)
 }
}
export function prepare(db:Store,p:Project,a:NonNullable<Task['audio']>){
 if(JSON.stringify(attachment(db,p,a.batch))!==JSON.stringify(a))throw Error('Audio approval changed.')
 const source=folder(realpathSync(db.dir),'sounds',p.id,'approved',a.batch)
 folder(p.root,'Assets')
 const extras:{path:string,data:Buffer}[]=[]
 for(const path of folders){
   if(existsSync(join(p.root,path))){
     folder(p.root,...path.split('/'))
     read(join(p.root,path+'.meta'))
   }else{
     if(existsSync(join(p.root,path+'.meta')))throw Error('Existing Unity folder metadata. '+path)
     extras.push({path:path+'.meta',data:Buffer.from('fileFormatVersion: 2\nguid: '+hash(Buffer.from(path)).slice(0,32)+'\nfolderAsset: yes\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n')})
   }
 }
 return extras.concat(a.clips.flatMap(c=>{
   const data=read(join(source,c.file))
   if(hash(data)!==c.hash||data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WAVE')throw Error('Approved WAV changed. '+c.file)
   const files=[{path:c.path+'.meta',data:meta(c.path)},{path:c.path,data}]
   for(const f of files)if(existsSync(join(p.root,f.path)))throw Error('Unity destination already exists. '+f.path)
   return files
 }))
}
const folders=['Assets/PinewaterAudio','Assets/PinewaterAudio/Resources']
export function transfer(root:string,files:ReturnType<typeof prepare>,apply:()=>Receipt){
 const assets:Asset[]=[],created:string[]=[]
 try{
   for(const f of files){
     folder(root,...f.path.split('/').slice(0,-1))
     writeFileSync(join(root,f.path),f.data,{flag:'wx'})
     assets.push({path:f.path,hash:hash(f.data)})
     if(folders.some(path=>path+'.meta'===f.path)){
       const dir=join(root,f.path.slice(0,-5))
       mkdirSync(dir)
       created.push(dir)
     }
   }
   checkAssets(root,assets)
   return {...apply(),assets}
 }catch(error){
   for(const a of assets.reverse()){
     try{
       folder(root,...a.path.split('/').slice(0,-1))
       if(hash(read(join(root,a.path)))!==a.hash)continue
       const dir=join(root,a.path.slice(0,-5))
       if(created.includes(dir))rmdirSync(dir)
       unlinkSync(join(root,a.path))
     }catch{/* Preserve externally modified files. */}
   }
   throw error
 }
}
