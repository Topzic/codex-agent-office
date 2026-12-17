import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {running,type Project,type Task} from '../src/domain.ts'
import type {Baseline,Receipt} from './changes.ts'

export type RecordTask=Task&{
 submission?:{id:string;digest:string}
 knowledge?:import('./knowledge.ts').Evidence[]
 scopeStop?:{check?:import('./localCheck.ts').LocalCheck;missing:string[];files:string[];report:string;planKey?:string;by?:string;declined?:boolean;lastNote?:string}
 checkedInput?:string
 advice?:import('./execution.ts').Advice[]
 continuation?:{key:string;feedback?:string;note?:string}
 priorWork?:Receipt;baseline?:Baseline;receipt?:Receipt;previous?:Receipt}
export function publicTask({checkedInput,advice,continuation,knowledge,scopeStop,submission,priorWork,baseline,receipt,previous,...task}:RecordTask){
 return previous&&!receipt&&task.status==='blocked'?{...task,canRestoreReview:true}:task
}

export class Store {
 db:DatabaseSync
 dir:string
 constructor(dir:string){
   mkdirSync(dir,{recursive:true})
   this.dir=dir
   this.db=new DatabaseSync(join(dir,'office.sqlite'))
   this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;`)
   if(this.db.prepare('PRAGMA user_version').get()?.user_version===0)this.db.exec(`
     BEGIN;
     CREATE TABLE kv(id TEXT PRIMARY KEY, value TEXT NOT NULL);
     CREATE TABLE tasks(id TEXT PRIMARY KEY, project TEXT NOT NULL, value TEXT NOT NULL);
     CREATE VIRTUAL TABLE search USING fts5(id UNINDEXED, project UNINDEXED, body);
     CREATE TABLE snapshots(id TEXT PRIMARY KEY, stamp TEXT, value TEXT);
     PRAGMA user_version=1; COMMIT;`)
   this.recover()
 }
 get<T>(key:string,otherwise:T):T{
   const row=this.db.prepare('SELECT value FROM kv WHERE id=?').get(key)
   return row?JSON.parse(String(row.value)):otherwise
 }
 put(key:string,value:unknown){this.db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?)').run(key,JSON.stringify(value))}
 projects(){return this.get<Project[]>('projects',[])}
 project(id:string){
   const p=this.projects().find(p=>p.id===id)
   if(!p)throw Error('Select a project first.')
   return p
 }
 task(id:string):RecordTask{
   const row=this.db.prepare('SELECT value FROM tasks WHERE id=?').get(id)
   if(!row)throw Error('Assignment not found.')
   return JSON.parse(String(row.value))
 }
 tasks(project='',q=''):RecordTask[]{
   const words=q.match(/[\p{L}\p{N}_]+/gu)?.slice(0,20)
   const query=words?.map(w=>'"'+w+'"*').join(' AND ')
   const rows=this.db.prepare("SELECT value FROM tasks WHERE (?='' OR project=?)"+(query?' AND id IN (SELECT id FROM search WHERE search MATCH ?)':'')).all(project,project,...query?[query]:[])
   return rows.map(r=>JSON.parse(String(r.value))).sort((a,b)=>Number(b.pin)-Number(a.pin)||b.updated-a.updated)
 }
 memory(project:string,question:string){
   const terms=[...new Set(question.toLowerCase().match(/[\p{L}\p{N}_]{4,}/gu))].filter(w=>!['what','about','when','with','have','from','that','this','work','make','please'].includes(w)).slice(0,10)
   const rows=terms.length?this.db.prepare('SELECT id FROM search WHERE project=? AND search MATCH ? ORDER BY rank LIMIT 8').all(project,terms.map(w=>'"'+w+'"*').join(' OR ')):[]
   const matches=rows.map(r=>this.task(String(r.id)))
   return [...new Set([...matches,...this.tasks(project).slice(0,12)].filter(t=>!running(t.status)).map(t=>t.id))].slice(0,8).map(id=>{
     const t=this.task(id)
     return {id,request:t.request.slice(0,350),status:t.status,when:new Date(t.updated),summary:(t.summary||t.plans.at(-1)?.body||'').slice(0,1500)}
   })
 }
 transaction(fn:()=>void){
   this.db.exec('BEGIN IMMEDIATE')
   try{fn();this.db.exec('COMMIT')}catch(e){this.db.exec('ROLLBACK');throw e}
 }
 save(t:RecordTask){
   t.updated=Date.now()
   this.transaction(()=>{
     this.db.prepare('INSERT OR REPLACE INTO tasks VALUES(?,?,?)').run(t.id,t.project,JSON.stringify(t))
     this.db.prepare('DELETE FROM search WHERE id=?').run(t.id)
     const {image,...indexed}=publicTask(t)
     this.db.prepare('INSERT INTO search VALUES(?,?,?)').run(t.id,t.project,JSON.stringify(indexed))
   })
 }
 recover(){
   for(const t of this.tasks())if(running(t.status)){
     t.status='paused';t.active=[];t.revision++
     t.log.push({at:Date.now(),by:'Office',text:'Interrupted. Check the working tree before resuming. No automatic retry.'})
     this.save(t)
   }
 }
 backup(){
   const stamp=new Date().toISOString(),id=stamp+' '+randomUUID().slice(0,6)
   const copy={kv:this.db.prepare('SELECT * FROM kv').all(),tasks:this.db.prepare('SELECT * FROM tasks').all()}
   this.db.prepare('INSERT INTO snapshots VALUES(?,?,?)').run(id,stamp,JSON.stringify(copy))
   const path=join(this.dir,'backup-'+stamp.replaceAll(':','-')+'-'+id.slice(-6)+'.sqlite')
   if(!existsSync(path))this.db.prepare('VACUUM INTO ?').run(path)
   return path
 }
 backups(){return this.db.prepare('SELECT id FROM snapshots ORDER BY stamp DESC').all().map(r=>String(r.id))}
 restore(id:string){
   const row=this.db.prepare('SELECT value FROM snapshots WHERE id=?').get(id)
   if(!row)throw Error('Choose a valid backup.')
   const saved=JSON.parse(String(row.value))
   const revisions=new Map(this.tasks().map(t=>[t.id,t.revision]))
   this.backup()
   this.transaction(()=>{
     this.db.exec('DELETE FROM kv; DELETE FROM tasks; DELETE FROM search;')
     for(const r of saved.kv)this.db.prepare('INSERT INTO kv VALUES(?,?)').run(r.id,r.value)
     for(const r of saved.tasks)this.db.prepare('INSERT INTO tasks VALUES(?,?,?)').run(r.id,r.project,r.value)
   })
   for(const t of this.tasks()){t.revision=1+Math.max(t.revision,revisions.get(t.id)??0);this.save(t)}
   this.recover()
 }
 close(){this.db.close()}
}
