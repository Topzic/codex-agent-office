import {artDesk} from './art.ts'
import {Chats,isChatCommand} from './chats.ts'
import {remember,why} from './recovery.ts'
import {availableModels} from './models.ts'
import {Store,publicTask} from './store.ts'
import {soundDesk,pendingAudio} from './sounds.ts'
import {Work,profiles,text} from './work.ts'
import {generate,discover,instructions,readNotes,updateNotes} from './team.ts'
import {randomUUID} from 'node:crypto'
import {basename,isAbsolute,join,parse,relative,sep} from 'node:path'
import {lstatSync,readFileSync,realpathSync,statSync,existsSync} from 'node:fs'
import type {Snapshot} from '../src/domain.ts'
import {customTeam,rolesFor,teamFor,type TeamConfig} from '../src/roles.ts'

const contains=(a:string,b:string)=>{
 const r=relative(a,b)
 return r!=='..'&&!r.startsWith('..'+sep)&&!isAbsolute(r)
}
export class Service {
 db:Store
 work:Work
 chats:Chats
 constructor(dir:string,emit:()=>void){this.db=new Store(dir);this.work=new Work(this.db,emit);this.chats=new Chats(this.work)}
 state():Snapshot{
   const db=this.db
   const tasks=db.tasks()
   return {...artDesk(db),artUsage:Object.fromEntries(db.projects().map(p=>[p.id,db.get('artUsage:'+p.id,[])])),pendingAudio:pendingAudio(db),archivedAudio:pendingAudio(db,true),soundDesk:soundDesk(db),soundUsage:Object.fromEntries(db.projects().map(p=>[p.id,db.get('soundUsage:'+p.id,[])])),talkUsage:Object.fromEntries(db.projects().map(p=>[p.id,db.get('talkUsage:'+p.id,[])])),projects:db.projects(),current:db.get('current',''),settings:db.get('settings',{}),
    chats:this.chats.list(tasks),tasks:tasks.map(publicTask),backups:db.backups(),busy:this.work.jobs.size>0}
 }
 command(op:string,b:Record<string,any>){
   const db=this.db
   if(op==='state')return this.state()
   if(isChatCommand(op))return this.chats.command(op,b)
   if(op==='readme'){
     const {root}=db.project(text(b.project))
     const path=join(root,'README.md')
     const file=lstatSync(path,{throwIfNoEntry:false})
     if(!file)return ''
     if(!file.isFile()||file.nlink!==1||realpathSync(root)!==root||realpathSync(path).toLowerCase()!==path.toLowerCase()||file.size>512000)
       throw Error('Choose a regular project README under 500 KB.')
     return readFileSync(path,'utf8')
   }
   if(op==='search')return db.tasks('',String(b.q??'')).map(t=>t.id)
   if(op==='settings'){
     if(!b.value||typeof b.value!=='object'||JSON.stringify(b.value).length>3000)throw Error('Invalid settings.')
     db.put('settings',b.value);return true
   }
   if(op==='add'){
     const input=text(b.root)
     if(!isAbsolute(input)||!statSync(input,{throwIfNoEntry:false})?.isDirectory())throw Error('Enter an existing absolute project folder.')
     const root=realpathSync(input)
     if(root===parse(root).root||contains(root,realpathSync(db.dir))||contains(realpathSync(db.dir),root))throw Error('Choose a specific project outside the Office data directory.')
     const list=db.projects()
     if(list.some(p=>contains(p.root,root)||contains(root,p.root)))throw Error('Project already registered or overlaps another project.')
     rolesFor(b.preset)
     const project={id:randomUUID(),name:basename(root),root,preset:b.preset,profile:discover(root)}
     generate(profiles(db,project.id),root,project.preset,project.profile)
     db.transaction(()=>{db.put('projects',[...list,project]);db.put('current',project.id)})
     return project
   }
   if(op==='switch'){db.put('current',db.project(text(b.id)).id);return true}
   if(op==='setTeam'){
     const p=db.project(text(b.project))
     if([...this.work.jobs.values()].some(job=>job.project===p.id))throw Error('Wait for the current run to finish.')
     if(!['custom','game','general'].includes(b.mode))throw Error('Choose a team.')
     const team:TeamConfig={mode:b.mode,custom:b.mode==='custom'?customTeam(b.names,b.custom,p.preset):p.team?.custom}
     const next={...p,team}
     const roles=teamFor(next)
     for(const task of db.tasks(p.id)){
       if(!['completed','cancelled','rejected'].includes(task.status)&&task.receipt){
         const agents=task.plans.at(-1)?.agents??[]
         if(agents.some(name=>!roles.some(r=>r.name===name))||!roles.slice(1).some(r=>!agents.includes(r.name)))
           throw Error('Keep the assigned staff and one free reviewer until saved changes are resolved.')
       }
     }
     generate(profiles(db,p.id),p.root,p.preset,p.profile,roles)
     db.put('projects',db.projects().map(other=>other.id===p.id?next:other))
     return true
   }
   if(['profile','regenerate','guide','notes','setModel'].includes(op)){
     const p=db.project(text(b.project)),dir=profiles(db,p.id)
     if(op==='profile')return discover(p.root)
     if(['guide','notes'].includes(op)&&!teamFor(p).some(r=>r.name===b.name))throw Error('Unknown staff member.')
     if(op==='guide')return {models:availableModels(),guide:instructions(dir,text(b.name)),notes:readNotes(dir,text(b.name)),dir}
     if([...this.work.jobs.values()].some(j=>j.project===p.id))throw Error('Wait for active runs before changing instructions.')
     if(op==='setModel'){
       const name=text(b.name)
       if(!teamFor(p).some(r=>r.name===name))throw Error('Select a team member.')
       if(b.model!==''&&!availableModels().some(m=>m.id===b.model))throw Error('Select an available Codex model.')
       const models={...p.models}
       if(b.model)models[name]=b.model
       else delete models[name]
       db.put('projects',db.projects().map(other=>p.id===other.id?{...p,models}:other))
       return true
     }
     if(op==='notes'){
       if(typeof b.notes!=='string'||b.notes.length>20000)throw Error('Notes must be at most 20,000 characters.')
       updateNotes(dir,text(b.name),b.notes);db.put('notes:'+p.id+':'+b.name,b.notes);return true
     }
     const profile=discover(p.root)
     if(b.profile!==profile)throw Error('Profile changed. Compare again.')
     generate(dir,p.root,p.preset,profile,teamFor(p))
     db.put('projects',db.projects().map(other=>p.id===other.id?{...p,profile}:other))
     return teamFor(p).filter(r=>existsSync(join(dir,r.name,'AGENTS.md.proposed'))).map(r=>r.name)
   }
   if(op==='backup'||op==='restore'){
     if(this.work.jobs.size)throw Error('Wait until all work has stopped.')
     if(op==='backup')return db.backup()
     if(b.confirm!==true)throw Error('Confirm restore first.')
     db.restore(text(b.id))
     this.chats.recover(true)
     for(const p of db.projects()){
       const dir=profiles(db,p.id)
       generate(dir,p.root,p.preset,p.profile,teamFor(p))
       for(const r of teamFor(p))updateNotes(dir,r.name,db.get('notes:'+p.id+':'+r.name,''))
     }
     return true
   }
   const track=['resolveScope','declineScope','deferDocs','approve','requestFix','finishTask','retry','restoreReview','savePlan','reviewSaved'].includes(op)&&typeof b.id==='string'
   try{
     const result=this.work.command(op,b)
     if(track)remember(db,db.task(b.id),undefined,op)
     return result
   }catch(error){
     if(track){
       try{remember(db,db.task(b.id),why(error))}catch{/* preserve the original failure */}
     }
     throw error
   }
 }
}
