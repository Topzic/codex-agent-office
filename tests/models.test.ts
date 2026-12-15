import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {teamFor} from '../src/roles.ts'
import {schedule} from '../src/view.ts'
import {Service} from '../server/service.ts'
import {availableModels} from '../server/models.ts'

test('model picker filters private entries and validates per-person updates and reset',()=>{
 using temp=mkdtempDisposableSync(join(tmpdir(),'studio-models-'))
 const old=process.env.CODEX_HOME
 const office=new Service(temp.path,()=>{})
 try{
   process.env.CODEX_HOME=temp.path
   assert.deepEqual(availableModels(),[])
   writeFileSync(join(temp.path,'models_cache.json'),JSON.stringify({models:[
     {slug:'example',visibility:'list',display_name:'Example'},
     {slug:'hidden',visibility:'hide'},{slug:'--bad',visibility:'list'}
   ]}))
   assert.deepEqual(availableModels(),[{id:'example',label:'Example'}])
   office.db.put('projects',[{id:'demo',preset:'general'}])
   const set=(model:string,name='Rowan')=>office.command('setModel',{name,model,project:'demo'})
   assert.throws(()=>set('hidden'))
   assert.throws(()=>set('example','Unknown'))
   set('example')
   assert.deepEqual(office.db.project('demo').models,{Rowan:'example'})
   set('')
   assert.deepEqual(office.db.project('demo').models,{})
 }finally{
   if(old===undefined)delete process.env.CODEX_HOME
   else process.env.CODEX_HOME=old
   office.db.close()
 }
})

test('custom teams have distinct desks, generated guides and restorable presets',()=>{
 using root=mkdtempDisposableSync(join(tmpdir(),'studio-demo-'))
 using dir=mkdtempDisposableSync(join(tmpdir(),'studio-roster-'))
 const office=new Service(dir.path,()=>{})
 try{
   office.command('add',{root:root.path,preset:'general'})
   const project=office.state().current
   const custom=[{name:'Ivy',role:'Designer',description:'Check contrast.'}]
   const change=(mode:string,names=['Rowan','June'])=>office.command('setTeam',{project,mode,names,custom})
   const members=()=>teamFor(office.db.project(project))
   assert.equal(members().length,5)
   assert.throws(()=>change('custom',['Rowan']))
   assert.throws(()=>change('custom',['Rowan','June','June']))
   change('custom')
   assert.deepEqual(schedule(members().map(r=>({...r,state:'idle'}))).flat().filter(Boolean).length,3)
   assert.match((office.command('guide',{project,name:'Ivy'}) as {guide:string}).guide,/Check contrast/)
   for(const name of ['../Ada','NUL','Rowan','Ada','director','Ivy.']){
     custom[0].name=name
     assert.throws(()=>change('custom'))
   }
   change('game')
   assert.equal(members().length,10)
   assert.equal(office.db.project(project).team?.custom?.length,3)
   change('general')
   assert.equal(members().length,5)
 }finally{office.db.close()}
})
