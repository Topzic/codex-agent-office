// Opt-in native planning smoke check. Never opens a registered project.
import {randomUUID} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {Service} from '../server/service.ts'
import type {Chat} from '../src/chatTypes.ts'
import type {Project} from '../src/domain.ts'

if(process.argv[2]!=='--live')console.log('Add --live for a disposable two-turn test using Codex quota.')
else {
  using folder=mkdtempDisposableSync(join(tmpdir(),'office-plan-'))
  const base=realpathSync.native(folder.path)
  const root=join(base,'sample'),file=join(root,'README.md')
  mkdirSync(root)
  const original='# Dockside\n\nMarker color: red\n'
  writeFileSync(file,original)
  writeFileSync(join(root,'check.cjs'),"const assert=require('node:assert/strict'); assert.equal(require('node:fs').readFileSync('README.md','utf8'),"+JSON.stringify(original.replace('red','blue'))+")")
  const service=new Service(join(base,'data'),()=>{})
  try{
    const project=(service.command('add',{root,preset:'general'}) as Project).id
    const message='Plan a one-word README edit in this disposable project. Use request_user_input to ask me for the color (blue or green) before proposing a concise plan. Replace only red in README.md with my chosen color, and verify the exact text after the edit. No other actions, commits or external calls.'
    const {id}=service.command('chatSend',{project,message,plan:true,submissionId:randomUUID()}) as Chat
    let answered=false,approved=false
    const until=Date.now()+8*60*1000
    while(Date.now()<until){
      await sleep(250)
      const c=service.chats.list().find(c=>c.id===id)!
      if(!approved)assert.equal(readFileSync(file,'utf8'),original)
      if(c.phase==='paused')throw Error(c.error||'Interrupted')
      if(c.question){
        assert.ok(!approved&&!answered&&c.question.questions.length===1&&/colo[u]?r|blue|green/i.test(JSON.stringify(c.question.questions)))
        service.command('chatAnswer',{project,id,questionId:c.question.id,answers:{[c.question.questions[0].id]:'blue'}})
        answered=true
        console.log('PASS · interactive question, no edits')
      }else if(c.phase==='idle'&&!service.work.jobs.size){
        if(approved)break
        assert.ok(c.proposal&&answered&&/blue/i.test(c.proposal.body))
        console.log('PASS · proposed plan, no edits')
        // Bind the test approval to this exact one-file outcome.
        service.command('chatApprove',{project,id,proposalId:c.proposal.id,research:false,body:'Change red to blue in README.md. Preserve all other bytes. Verify with node --test --test-isolation=none check.cjs and report_checks. Do not edit any other files. No commits, generation, installs or external actions.'})
        approved=true
      }
    }
    assert.ok(approved&&!service.work.jobs.size)
    assert.deepEqual(readdirSync(root).sort(),['README.md','check.cjs'])
    assert.equal(readFileSync(file,'utf8'),original.replace('red','blue'))
    const tasks=service.db.tasks(project)
    assert.equal(tasks.length,1)
    assert.match(tasks[0].patch!,/blue/)
    assert.ok(tasks[0].verified,'The sandboxed test did not return a verified pass.')
    console.log('PASS · resumed implementation, scoped edit and delivery',tasks[0].status)
  }finally{
    for(const job of service.work.jobs.values())job.stop.abort()
    while(service.work.jobs.size)await sleep(50)
    service.db.close()
  }
}
