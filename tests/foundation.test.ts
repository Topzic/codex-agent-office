import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'

test('local database supports full text archive search',()=>{
  const db = new DatabaseSync(':memory:')
  try {
    db.exec("CREATE VIRTUAL TABLE archive USING fts5(body); INSERT INTO archive VALUES ('Office prototype')")
    assert.equal(db.prepare("SELECT body FROM archive WHERE archive MATCH 'prototype'").get()?.body,'Office prototype')
  } finally {db.close()}
})
test('private records stay out of source control',()=>{
  for(const name of ['.env','data/history.sqlite','runtime/run.log','SPECIFICATION.md','backups/backup.zip']){
    assert.equal(execFileSync('git',['check-ignore',name],{encoding:'utf8'}).trim(),name)
  }
})
test('manifest dependencies match lock file',()=>{
  const manifest = JSON.parse(readFileSync('package.json','utf8'))
  const root = JSON.parse(readFileSync('package-lock.json','utf8')).packages['']
  for (const key of ['dependencies','devDependencies']) assert.deepEqual(root[key],manifest[key])
})
