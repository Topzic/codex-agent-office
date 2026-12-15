import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readdirSync} from 'node:fs'
import {connection} from '../server/connection.ts'
import type {Run} from '../server/codex.ts'

test('only an explicit signed-in test makes a temporary Codex request',async()=>{
 let calls=0,folder=''
 const run:Run=async dir=>{
   calls++
   folder=dir
   assert.deepEqual(readdirSync(dir),[])
   return 'OFFICE_OK'
 }
 const yes=async()=>true
 assert.deepEqual(await connection(false,yes,run),{signedIn:true,verified:false})
 assert.deepEqual(await connection(true,async()=>false,run),{signedIn:false,verified:false})
 assert.equal(calls,0)
 assert.deepEqual(await connection(true,yes,run),{signedIn:true,verified:true})
 assert.equal(calls,1)
 assert.equal(existsSync(folder),false)
 assert.equal((await connection(true,yes,async()=>'hello')).verified,false)
 assert.deepEqual(await connection(true,yes,async()=>{throw Error('secret')}),{signedIn:true,verified:false})
 await assert.rejects(connection(false,async()=>{throw Error('secret')}),/Could not check Codex/)
})
