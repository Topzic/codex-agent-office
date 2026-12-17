import {getQuickJSSync,shouldInterruptAfterDeadline} from 'quickjs-emscripten'
import type {Baseline} from './changes.ts'
import {createHash} from 'node:crypto'

export type LocalCheck={paths:string[];script:string}
export function proposedCheck(check:unknown,files:string[]):LocalCheck|undefined{
 if(!check||typeof check!=='object')return
 const {paths,script}=check as LocalCheck
 if(typeof script!=='string'||script.length>3000||!script.trim()||!Array.isArray(paths)||!paths.length||paths.length>8||
   paths.some(f=>!files.includes(f))||new Set(paths).size!==paths.length)return
 return {paths,script}
}
export function checkKey(check:LocalCheck,baseline:Baseline){
 return createHash('sha256').update(JSON.stringify([check,baseline.files.filter(f=>check.paths.includes(f.path))])).digest('hex')
}
// Run a pure check in a new WebAssembly VM. Only serialized, already approved
// text is provided. No host callbacks, imports, filesystem or network objects.
export function evaluateCheck(check:LocalCheck,baseline:Baseline){
 const paths=baseline.files.map(f=>f.path)
 if(!proposedCheck(check,paths))throw Error('The check no longer matches the approved file list.')
 const files=Object.fromEntries(check.paths.map(path=>[path,baseline.files.find(f=>f.path===path)!.content]))
 const data=JSON.stringify(files)
 if(data.length>1000000)throw Error('This check needs fewer than one million input characters. Choose a smaller check.')
 try{
   const answer=getQuickJSSync().evalCode('"use strict";const files=JSON.parse('+JSON.stringify(data)+');String((()=>{\n'+check.script+'\n})()).slice(0,1200)',{
     memoryLimitBytes:16000000,maxStackSizeBytes:256000,shouldInterrupt:shouldInterruptAfterDeadline(Date.now()+350)})
   if(typeof answer==='string'&&answer.trim()&&answer!=='undefined')return answer
 }catch{/* Untrusted thrown values do not go into the UI or the prompt. */}
 throw Error('The isolated check failed or exceeded its limits. No AI call was made. Give the writer another approach instead.')
}
