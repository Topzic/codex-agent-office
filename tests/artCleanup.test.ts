import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {rmdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {runImageServer} from '../server/artCodex.ts'

for(const success of [true,false])test('art server releases its working directory before cleanup and preserves '+(success?'the image':'the original error'),async()=>{
 using tmp=mkdtempDisposableSync(join(tmpdir(),'art-server-test-'))
 const entry=join(tmp.path,'fixture.cjs'),marker=join(tmp.path,'closing')
 const png=Buffer.from('an image returned before Windows releases the folder')
 writeFileSync(entry,[
   "const send=data=>console.log(JSON.stringify(data))",
   "require('node:readline').createInterface({input:process.stdin}).on('line',line=>{",
   "const {id}=JSON.parse(line)",
   "if(id===1)send({id,result:{}})",
   "if(id===2)send({id,result:{thread:{id:'test'}}})",
   "if(id===3){",
   success?"send({method:'item/completed',params:{threadId:'test',item:{type:'imageGeneration',result:'"+png.toString('base64')+"'}}})":"send({id,error:{message:'fixture error'}})",
   "send({method:'turn/completed',params:{threadId:'test'}})",
   "setTimeout(()=>require('node:fs').writeFileSync("+JSON.stringify(marker)+",process.cwd()),180)",
   "}})"
 ].join('\n'))
 let tries=0,early=false,cleaned=false
 const result=runImageServer(entry,async path=>{
   early ||= !existsSync(marker)
   if(++tries===1)throw Object.assign(Error('folder still locked'),{code:'EPERM'})
   await rmdir(path)
   cleaned=true
 },'test',[],undefined,AbortSignal.timeout(5000),()=>{})
 if(success)assert.deepEqual(await result,png)
 else await assert.rejects(result,/Codex rejected/)
 for(let i=0;i<100&&!cleaned;i++)await delay(30)
 assert.equal(early,false)
 assert.equal(tries,2)
 assert.ok(cleaned)
})
