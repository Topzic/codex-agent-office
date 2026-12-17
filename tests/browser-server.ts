import {createOffice} from '../server/http.ts'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const office=createOffice(mkdtempSync(join(tmpdir(),'studio-browser-')),'dist',5193)
office.service.chats.turn=async req=>{
 req.onThread(req.thread??'fixture-thread')
 if(req.mode==='plan'){
   await req.ask([{id:'color',header:'Color',question:'Which color?',options:[
     {label:'Blue (Recommended)',description:'Fits the lake.'},{label:'Green',description:'Match the trees.'}
   ]}])
   return {text:'',plan:'Update the lake color in README.md and check it.'}
 }
 if(req.prompt.startsWith('What is in the README?'))return {text:'The lake is cyan.'}
 await req.tool('begin_task',{kind:'implementation',risk:'routine'})
 const path='README.md'
 const {hash}=JSON.parse(await req.tool('read_source',{path}))
 await req.tool('edit_source',{path,hash,before:'cyan',after:'blue'})
 await req.tool('report_checks',{result:'unverified',evidence:'Try the new shade.'})
 return {text:'Updated the lake to blue.'}
}
office.service.work.run=async(_root,prompt,_signal,report)=>{
 await new Promise(resolve=>setTimeout(resolve,500))
 report('Codex finished · 200 output tokens',{input:1000,cached:300,output:200})
 if(prompt.includes('Check editor availability')){
   const report='Unity MCP was unavailable during review. Play Mode and Edit Mode tests were not run.'
   if(prompt.includes('Do manager planning'))return JSON.stringify({body:'Check editor availability',kind:'research',agents:['Ada'],files:[]})
   if(prompt.includes('Work within this plan'))return JSON.stringify({report:'Editor checks requested.',blocked:false,edits:[]})
   if(prompt.includes('Return ONLY JSON'))return JSON.stringify({pass:false,report})
   return report
 }
 if(prompt.includes('Do manager planning')&&prompt.includes('Implement: ')){
   return JSON.stringify({body:'Update README.md and verify the documented header behavior.',kind:'implementation',agents:['Theo'],files:['README.md']})
 }
 if(prompt.includes('Do manager planning'))return JSON.stringify({body:'Check the header color in README.md',kind:'research',agents:['Ada'],files:[]})
 if(prompt.includes('Work within this plan')&&prompt.includes('one edit per changed path')){
   return JSON.stringify({report:'Updated header note.',blocked:false,edits:[{path:'README.md',changes:[{before:'Header color is cyan.',after:'Header color is cyan with contrast.'}]}]})
 }
 if(prompt.includes('Work within this plan'))return JSON.stringify({report:'Cyan in README.md',blocked:false,edits:[]})
 if(prompt.includes('auditPassed')&&prompt.includes('testsPassed'))return JSON.stringify({pass:true,auditPassed:true,testsPassed:true,report:'Reviewed and tested the header note.'})
 if(prompt.includes('Return ONLY JSON'))return JSON.stringify({pass:true,report:'Verified cyan.'})
 return `Confirmed cyan from README.md

## Ranked opportunities

| Rank | Improvement | Benefit |
| --- | --- | --- |
| 1 | Header contrast | Stronger depth |
| 2 | Button borders | Clearer edges |
| 3 | Panel motion | More movement |`
}
office.server.listen(5193,'127.0.0.1')
