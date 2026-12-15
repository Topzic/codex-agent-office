import {execFile} from 'node:child_process'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {codex,type Run} from './codex.ts'

const cli=fileURLToPath(new URL('../node_modules/@openai/codex/bin/codex.js',import.meta.url))
let pending=false

// Use the same account as the worker process. Never send CLI output to the browser.
function login(){
  const env={...process.env}
  for(const key in env)if(/^(PINEWATER_|NODE_OPTIONS|OPENAI_API_KEY|CODEX_API_KEY|CODEX_(?!HOME$))/i.test(key))delete env[key]
  return new Promise<boolean>((resolve,reject)=>{
    execFile(process.execPath,[cli,'login','status'],{env,windowsHide:true,timeout:12000},(error,out,err)=>{
      if(!error)return resolve(true)
      if(/not logged in|not signed in/i.test(out+'\n'+err))return resolve(false)
      reject(Error('Cannot check the bundled Codex CLI.'))
    })
  })
}

export async function connection(test:boolean,status=login,run:Run=codex){
  if(pending)throw Error('Another connection check is in progress.')
  pending=true
  try{
    const signedIn=await status()
    if(!signedIn||test!==true)return {signedIn,verified:false}
    try{
      using folder=mkdtempDisposableSync(join(tmpdir(),'pine-connection-'))
      const response=await run(folder.path,'Connectivity check only. Do not read files or use tools. Reply with exactly OFFICE_OK.',AbortSignal.timeout(60000),()=>{})
      return {signedIn,verified:response.trim()==='OFFICE_OK'}
    }catch{return {signedIn,verified:false}}
  }catch{throw Error('Could not check Codex. Verify the installation on the office computer.')}
  finally{pending=false}
}
