import {mkdtempSync,writeFileSync,readFileSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {Store} from '../server/store.ts'
import {generate,discover} from '../server/team.ts'
import {Work,profiles} from '../server/work.ts'
import {planOf} from '../src/domain.ts'
import {previewCommit} from '../server/changes.ts'
const here=realpathSync(mkdtempSync(join(tmpdir(),'studio-integration-')))
const db=new Store(here), work=new Work(db,()=>{})
console.log('Disposable run',here)
async function exercise(id:string){
 const writing=id==='implementation'
 const root=realpathSync(mkdtempSync(join(tmpdir(),'studio-fixture-')))
 execFileSync('git',['init','-b','main'],{cwd:root})
 writeFileSync(join(root,'README.md'),'This offline demo uses the color saffron. The only test is a direct file-content check.')
 writeFileSync(join(root,writing?'package.json':'pyproject.toml'),writing?'{"private":true}':'[project]\nname="lake"')
 const project={id,name:id,root,preset:'general' as const,profile:discover(root)}
 db.put('projects',[...db.projects(),project])
 generate(profiles(db,id),root,project.preset,project.profile)
 const initial=work.command('request',{project:id,request:writing?'Implementation: create only a new file named greeting.txt containing exactly Hello Pine followed by one LF. Theo implements. Independent reviewers should verify by reading its bytes.':'Research only: read README.md and tell me the demo color, citing the file. Assign Ada to research with standard independent reviews. No changes or web access.'})
 const wait=async()=>{
   let last=''
   while(work.jobs.has(initial.id)){
     await new Promise(resolve=>setTimeout(resolve,1000))
     const task=db.task(initial.id), item=task.log.at(-1)?.text||''
     if(item!==last){last=item;console.log(id,task.status,item.slice(0,300))}
   }
   const t=db.task(initial.id)
   if(t.status==='blocked')console.log(t.log.slice(-6))
   return t
 }
 let draft=await wait()
 assert.equal(draft.status,'draft')
 const plan=planOf(draft)!
 console.log(id,plan)
 assert.equal(plan.kind,id)
 assert.deepEqual(plan.files,writing?['greeting.txt']:[])
 assert.deepEqual(plan.agents,writing?['Theo']:['Ada'])
 work.command('approve',{id:draft.id,plan,revision:draft.revision})
 const t=await wait()
 assert.ok(t.verified)
 if(writing){
   assert.equal(t.status,'decision')
   assert.equal(readFileSync(join(root,'greeting.txt'),'utf8'),'Hello Pine\n')
   console.log('Commit rehearsal only',previewCommit(root,t.receipt!))
   work.command('leave',{id:t.id,revision:t.revision})
 }else assert.match(t.summary!,/saffron/i)
 assert.equal(db.task(t.id).status,'completed')
 console.log('PASS',id)
}
for(const result of await Promise.allSettled((process.argv.includes('--research')?['research']:['research','implementation']).map(exercise))){
 if(result.status==='rejected'){console.error(result.reason);process.exitCode=1}
}
db.close()
