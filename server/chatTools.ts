import {lstatSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import type {AgentTool} from './agentSession.ts'

const str=(description:string)=>({type:'string',description})
const list=(description:string)=>({type:'array',items:{type:'string'},description})
function define(name:string,description:string,properties:Record<string,unknown>):AgentTool{
  return {name,description,inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}}
}
const path=str('Project-relative path. No secrets, aliases or external files.')
const read=define('read_source','Read a source file with a version hash. Returns null content and a hash for a missing file. Use before edit_source.',{path,offset:{type:'integer',description:'Zero for the first read, then nextOffset for a longer file.'}})
const edit=define('edit_source','Apply one incremental edit to the live project. Only after approval or begin_task. Re-read after a stale hash or ambiguous match. Never replace unrelated work.',
  {path,hash:str('Latest read_source hash'),before:str('Unique exact text including whitespace. Empty only for new files.'),after:str('Replacement or contents of the new file.')})
const ask=define('ask_director','Ask about an essential decision with alternatives and a recommendation. Never request routine file approvals.',
  {question:str('Concise question explaining a real tradeoff.'),options:list('Suggested answers starting with the recommended one. Free text is always available.')})
const consult=define('consult_staff','Consult relevant named staff in parallel, read-only. Give a specific focus, including useful ideas for the player. Avoid duplicate work.',
  {names:list('Employee names from the roster.'),brief:str('Specific question, context and expected evidence.')})
const begin=define('begin_task','For a clear direct assignment in Default mode only, track the requested outcome before doing the work. Never for ordinary questions, brainstorming or planning.',
  {kind:{type:'string',enum:['implementation','research']},risk:{type:'string',enum:['routine','high']}})
const delegate=define('delegate_work','Hand the project writer role to one named employee for a focused part of the current implementation. Await their actual results.',
  {name:str('Employee name'),brief:str('Clear ownership and tests for this part of the requested work.')})
const outcome=define('report_checks','At delivery record what was actually tested. Separate concrete defects from missing external verification.',
  {result:{type:'string',enum:['passed','failed','unverified']},evidence:str('Relevant checks, results, and any unresolved issue or manual step.')})
const prepare=define('produce_previews','Only for an explicit request to generate new art or sound in this assignment. Creates a review batch for the director. Do not repeat for the same deliverable.',
  {type:{type:'string',enum:['art','audio']},brief:str('Approved creative direction'),names:list('Individual previews, one name per item')})
const unity=define('unity_check','Read project state or logs through the selected Unity gateway.',{check:{type:'string',enum:['state','console']}})

export const managerTools=[begin,consult,read,edit,ask,delegate,outcome,prepare,unity]
export const specialistTools=(writing:boolean)=>writing?[read,edit,ask,unity]:[read]

// Never make arbitrary source directories writable for a test command.
export function generatedOutputs(root:string){
  const dirs=['dist','coverage','target','.cache','.vite','.next','.pytest_cache','test-results','build']
  return dirs.filter(dir=>{
    const file=join(root,dir),st=lstatSync(file,{throwIfNoEntry:false})
    if(!st?.isDirectory()||st.isSymbolicLink()||realpathSync.native(file)!==file)return false
    const git=(args:string[])=>spawnSync('git',['--no-optional-locks','-C',root,...args],{encoding:'utf8',windowsHide:true,timeout:3000})
    if(git(['check-ignore','-q','--',dir+'/']).status!==0)return false
    const files=git(['ls-files','--',dir+'/'])
    return files.status===0&&!files.stdout
  })
}
