import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {diff,previewCommit} from '../server/changes.ts'
import {editLive,liveDiff,livePaths,liveReceipt,readLive,type LiveEdits} from '../server/liveEdits.ts'

function fixture(gitRepo=false){
  const dir=mkdtempDisposableSync(join(tmpdir(),'studio-edit-'))
  const root=realpathSync.native(dir.path)
  const git=(...args:string[])=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true})
  if(gitRepo)git('init','--quiet','-b','main')
  const write=(file:string,text:string)=>writeFileSync(join(root,file),text)
  const read=(file:string)=>readFileSync(join(root,file),'utf8')
  const replace=(edits:LiveEdits|undefined,path:string,before:string,after:string)=>
    editLive(root,edits,{path,before,after,hash:readLive(root,path).hash})
  return {root,write,read,git,replace,[Symbol.dispose]:()=>dir.remove()}
}

test('an exact read binds the project, path, mode and current contents, preserving mixed line endings',()=>{
  using a=fixture(),b=fixture()
  const path='note.txt',text='\ufeffhello\r\ntext\ntext\n'
  a.write(path,text);b.write(path,text)
  const {hash}=readLive(a.root,path)
  const input={hash,path,before:'hello',after:'hi'}
  assert.throws(()=>editLive(b.root,undefined,input),/Read/)
  a.write('copy.txt',text)
  assert.throws(()=>editLive(a.root,undefined,{...input,path:'copy.txt'}),/Read/)
  assert.throws(()=>a.replace(undefined,path,'text','ambiguous'),/Ambiguous/)
  assert.throws(()=>a.replace(undefined,path,'','overwrite'),/already exists/)
  assert.throws(()=>a.replace(undefined,path,'absent','x'),/exact match/)
  a.write(path,text+'manual\n')
  assert.throws(()=>editLive(a.root,undefined,input),/Read/)
  const first=a.replace(undefined,path,'hello\ntext','hi\nmore')
  assert.equal(a.read(path),'\ufeffhi\r\nmore\ntext\nmanual\n')
  assert.throws(()=>b.replace(first,path,'hello','hi'),/different project/)
  const reverted=a.replace(first,path,'hi\nmore','hello\ntext')
  assert.deepEqual(livePaths(reverted),[])
  assert.equal(liveDiff(reverted),'')
  assert.equal(a.read(path),text+'manual\n')
})

test('new paths, reopened receipts, repairs and append produce one reviewable current diff',()=>{
  using a=fixture(true)
  a.write('mine','staged')
  a.git('add','mine');a.write('mine','more local work')
  const index=readFileSync(join(a.root,'.git','index'))
  const path='src/example.ts'
  assert.equal(readLive(a.root,path).content,null)
  const first=a.replace(undefined,path,'','draft\n')
  const second=a.replace(JSON.parse(JSON.stringify(first)),path,'draft','final')
  const third=a.replace(second,path,'final\n','final\nappended\n')
  const latest=a.replace(third,'notes.md','','summary\n')
  assert.deepEqual(livePaths(latest),[path,'notes.md'])
  assert.doesNotMatch(liveDiff(latest),/draft|staged|more local work/)
  assert.match(liveDiff(latest),/\+final\n\+appended/)
  const receipt=liveReceipt(a.root,JSON.parse(JSON.stringify(latest)))
  assert.equal(diff(a.root,receipt),liveDiff(latest))
  const staged=previewCommit(a.root,receipt)
  assert.match(staged,/example.ts/)
  assert.doesNotMatch(staged,/A\s+mine/)
  assert.deepEqual(readFileSync(join(a.root,'.git','index')),index)
  assert.equal(a.git('rev-list','--all','--count').trim(),'0')
  a.write(path,'late edits')
  assert.throws(()=>liveReceipt(a.root,latest),/outside/)
})

test('staged, unstaged and untracked work stays local and does not enter a commit',()=>{
  using a=fixture(true)
  a.write('work','staged\noriginal\n');a.git('add','work')
  a.write('work','staged\noriginal\nmanual\n')
  const first=a.replace(undefined,'work','original','requested')
  assert.equal(a.read('work'),'staged\nrequested\nmanual\n')
  assert.equal(a.git('show',':work').replaceAll('\r\n','\n'),'staged\noriginal\n')
  assert.doesNotMatch(liveDiff(first),/^[+-](manual|staged)/m)
  assert.throws(()=>liveReceipt(a.root,first),/local changes/)
  a.write('draft','old\n')
  const second=a.replace(undefined,'draft','old','new')
  assert.throws(()=>liveReceipt(a.root,second),/local changes/)
  const independent=a.replace(undefined,'work','requested','follow-up')
  assert.equal(a.read('work'),'staged\nfollow-up\nmanual\n')
  assert.match(liveDiff(independent),/-requested\n\+follow-up/)
})

test('interleaved work blocks only stale writes. A fresh read continues without claiming other changes',()=>{
  using a=fixture(true)
  const first=a.replace(undefined,'entry','','one\n')
  const hash=readLive(a.root,'entry').hash
  a.write('entry','one\nmine\n')
  assert.throws(()=>editLive(a.root,first,{hash,path:'entry',before:'one',after:'two'}),/Read/)
  const extra=a.replace(first,'side','','safe')
  const resumed=a.replace(extra,'entry','one','two')
  assert.deepEqual(livePaths(resumed),['entry','side'])
  assert.doesNotMatch(liveDiff(resumed),/^[+-]mine/m)
  assert.equal(a.read('entry'),'two\nmine\n')
  assert.throws(()=>liveReceipt(a.root,resumed),/between edits/)
})

test('live operations protect aliases, secrets, ignored paths, binary data and destructive clears',()=>{
  using a=fixture(true)
  a.write('.gitignore','ignored/\n')
  a.write('owned','original')
  a.write('invalid','\0')
  for(const path of ['../escape','sub/.git/index','.env','.aws/x','owned/child','OWNED','ignored/new','invalid','image.png']){
    assert.throws(()=>readLive(a.root,path),Error,path)
  }
  assert.throws(()=>a.replace(undefined,'owned','original',''),/Empty/)
  assert.throws(()=>a.replace(undefined,'Assets/PinewaterAudio.meta','','guid: example'),/asset transfer/)
  assert.throws(()=>a.replace(undefined,'owned','original','-----BEGIN PRIVATE KEY-----'),/credentials/)
  assert.equal(a.read('owned'),'original')
  assert.equal(existsSync(join(a.root,'ignored')),false)
  mkdirSync(join(a.root,'nested'))
  mkdirSync(join(a.root,'nested','.git'))
  assert.throws(()=>readLive(a.root,'nested/child'),/subdirectory/)
})
