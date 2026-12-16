import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,statSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {matchingPendingPaths,captureContinuation,applyChanges,applyRevision,capture,captureRevision,commitReviewed,diff,previewCommit} from '../server/changes.ts'

function fixture(repo=false){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'office-test-')))
  const git=(...args:string[])=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true})
  if(repo)git('init','--quiet','-b','main')
  const write=(name:string,text:string)=>writeFileSync(join(root,name),text)
  const read=(name:string)=>readFileSync(join(root,name),'utf8')
  return {root,write,read,git}
}

test('file broker binds scope, original text, full review and project',()=>{
  const {root,write,read}=fixture()
  write('main.txt','\ufeffHello\r\n')
  const plan=capture(root,['main.txt','new/page.md'])
  assert.equal(plan.git,null)
  const change={path:'main.txt',content:'World\n'}
  assert.throws(()=>applyChanges(root,plan,[change,{path:'extra.txt',content:'no'}]),/Scope/)
  assert.equal(read('main.txt'),'\ufeffHello\r\n')
  assert.throws(()=>applyChanges(root,plan,[{path:'main.txt',content:'\t\n'}]),/Empty/)
  assert.throws(()=>applyChanges(fixture().root,plan,[change]),/Project/)
  assert.throws(()=>applyChanges(root,plan,[change,change]),/Duplicate/)
  const receipt=applyChanges(root,JSON.parse(JSON.stringify(plan)),[change,{path:'new/page.md',content:'New file\n'}])
  assert.equal(read('main.txt'),'\ufeffWorld\r\n')
  assert.equal(read('new/page.md'),'New file\n')
  const patch=diff(root,JSON.parse(JSON.stringify(receipt)))
  assert.match(patch,/Hello/)
  assert.match(patch,/World/)
  assert.match(patch,/--- \/dev\/null/)
  assert.match(patch,/\+New file/)
  assert.throws(()=>diff(root,{...receipt,patch:'changed'}),/no longer match/)
  assert.throws(()=>commitReviewed(root,receipt,'not in Git'),/not in Git/)
  write('main.txt','personal edits')
  assert.throws(()=>diff(root,receipt),/outside/)
})

test('rejects secret, aliased, nontext and ambiguous paths',()=>{
  const {root,write}=fixture()
  for(const path of ['','../x','a/./x','C:\\test','/absolute','\\\\share\\x','dir/.git/index',
    'env/.env.secret','foo\\..\\x','.GiT/config','a:b','file.','api/*','con.txt','.ssh/key','id_rsa','index\0']){
    assert.throws(()=>capture(root,[path]))
  }
  assert.throws(()=>capture(root,['one','ONE']),/Duplicate/)
  assert.throws(()=>capture(root,['one','one/a']),/overlapping/)
  assert.throws(()=>capture(root,['One/a','one/b']),/Aliased/)
  write('exact','\x00')
  assert.throws(()=>capture(root,['exact']),/UTF-8/)
  assert.throws(()=>capture(root,['EXACT']),/aliased/)
})

test('rejects hardlinks and a directory changed to a link after approval',t=>{
  const {root,write}=fixture()
  write('text','private')
  try{linkSync(join(root,'text'),join(root,'shadow'))}
  catch(error){
    if((error as NodeJS.ErrnoException).code==='EPERM')return t.skip('Test host cannot create hard links')
    throw error
  }
  assert.throws(()=>capture(root,['text']),/regular/)
  const elsewhere=fixture()
  const plan=capture(root,['sub/file'])
  symlinkSync(elsewhere.root,join(root,'sub'),'junction')
  assert.throws(()=>applyChanges(root,plan,[{path:'sub/file',content:'no'}]),/Linked/)
  assert.equal(existsSync(join(elsewhere.root,'file')),false)
})

test('stale file and Git state abort before writing',()=>{
  const {root,write,git}=fixture(true)
  write('personal.txt','personal')
  write('.gitignore','generated/\n')
  mkdirSync(join(root,'generated'))
  write('generated/one.txt','ignored')
  assert.throws(()=>capture(root,['personal.txt']),/pending/)
  assert.throws(()=>capture(root,['generated/one.txt']),/ignored/)
  assert.throws(()=>capture(root,['generated/future.txt']),/ignored/)
  git('add','personal.txt')
  assert.throws(()=>capture(root,['personal.txt']),/pending/)
  const before=capture(root,['first.txt','second.txt'])
  write('second.txt','mine')
  const edit={path:'first.txt',content:'hello'}
  assert.throws(()=>applyChanges(root,before,[edit]),/pending|outside/)
  assert.equal(existsSync(join(root,'first.txt')),false)
  const approved=capture(root,['first.txt'])
  git('symbolic-ref','HEAD','refs/heads/other')
  assert.throws(()=>applyChanges(root,approved,[edit]),/Repository/)
  assert.equal(existsSync(join(root,'first.txt')),false)
})

test('dry-run stages only approved paths and keeps an unrelated staged file intact',()=>{
  const {root,git,write,read}=fixture(true)
  write('other.md','staged')
  git('add','other.md')
  write('other.md','staged plus unstaged')
  const original=readFileSync(join(root,'.git','index'))
  const file='sub/test [1].md'
  const receipt=applyChanges(root,capture(root,[file]),[{path:file,content:'new file\n'}])
  const dryRun=previewCommit(root,receipt)
  assert.match(dryRun,/A\s+.*test \[1\]/)
  assert.doesNotMatch(dryRun,/A\s+.*other\.md/)
  assert.equal(read('other.md'),'staged plus unstaged')
  assert.deepEqual(readFileSync(join(root,'.git','index')),original)
  assert.equal(git('rev-list','--all','--count').trim(),'0')
  assert.equal(existsSync(join(root,'.git','index.lock')),false)
  git('add','--',file)
  assert.throws(()=>diff(root,receipt),/staged scope/)
})

test('dry-run works on an unborn Git branch without creating an index',()=>{
  const {root,git}=fixture(true)
  const edit={path:'hello.md',content:'hello\n'}
  const receipt=applyChanges(root,capture(root,[edit.path]),[edit])
  assert.match(previewCommit(root,receipt),/A\s+hello\.md/)
  assert.equal(existsSync(join(root,'.git','index')),false)
  assert.equal(git('rev-list','--all','--count').trim(),'0')
})

test('revisions preserve the first before-image across rounds and reject stale contents',()=>{
  const {root,read,write}=fixture()
  const file='design.txt'
  write(file,'original\n')
  const first=applyChanges(root,capture(root,[file]),[{path:file,content:'draft\n'}])
  assert.throws(()=>captureRevision(root,{...first,patch:'forged'},[file]),/no longer match/)
  assert.throws(()=>captureRevision(root,first,['other.txt']),/must include/)
  const again=captureRevision(root,first,[file,'new.txt'])
  assert.equal(again.files[0].content,'draft\n')
  assert.throws(()=>applyRevision(root,first,again,[{path:'outside',content:'no'}]),/Scope/)
  assert.throws(()=>applyRevision(root,first,again,[{path:file,content:'draft\n'}]),/No new edits/)
  const second=applyRevision(root,first,again,[{path:file,content:'updated\n'}])
  const final=applyRevision(root,second,captureRevision(root,second,[file]),[{path:file,content:'final\n'}])
  assert.equal(final.baseline.files[0].content,'original\n')
  assert.match(diff(root,final),/-original\n\+final/)
  assert.doesNotMatch(final.patch,/draft|updated/)
  assert.equal(read(file),'final\n')
  const next=captureRevision(root,final,[file,'new.txt'])
  write(file,'human work')
  assert.throws(()=>applyRevision(root,final,next,[{path:'new.txt',content:'unrelated'}]),/outside/)
  assert.throws(()=>captureRevision(root,final,[file]),/outside/)
  assert.ok(!existsSync(join(root,'new.txt')))
  assert.equal(read(file),'human work')
})

test('revision accepts only unchanged owned dirty edits and clean extensions, stages cumulative diff in dry run',()=>{
  const {root,read,write,git}=fixture(true)
  write('personal.txt','untracked\n')
  const first=applyChanges(root,capture(root,['one.txt','kept.txt']),[
    {path:'one.txt',content:'draft\n'},{path:'kept.txt',content:'keep\n'}
  ])
  const stamp=statSync(join(root,'kept.txt'),{bigint:true})
  const scope=['kept.txt','extra.txt','one.txt']
  assert.throws(()=>capture(root,scope),/pending/)
  assert.throws(()=>captureRevision(root,first,[...scope,'personal.txt']),/pending/)
  const current=captureRevision(root,first,scope)
  const changed=[{path:'one.txt',content:'updated\n'},{path:'extra.txt',content:'new\n'}]
  const receipt=applyRevision(root,first,current,changed)
  const after=statSync(join(root,'kept.txt'),{bigint:true})
  assert.equal(after.ino,stamp.ino)
  assert.equal(after.mtimeNs,stamp.mtimeNs)
  assert.equal(read('one.txt'),'updated\n')
  assert.equal(read('personal.txt'),'untracked\n')
  const patch=diff(root,receipt)
  for(const text of ['+updated','+new','+keep'])assert.ok(patch.includes(text))
  assert.doesNotMatch(patch,/draft|personal/)
  const staged=previewCommit(root,receipt)
  for(const path of scope)assert.ok(staged.includes('A  '+path))
  assert.doesNotMatch(staged,/A  personal/)
  assert.equal(git('rev-list','--all','--count').trim(),'0')
  const more=captureRevision(root,receipt,[...scope,'planned.txt'])
  write('planned.txt','human created')
  assert.throws(()=>applyRevision(root,receipt,more,[{path:'one.txt',content:'no'}]),/pending|outside/)
  assert.equal(read('one.txt'),'updated\n')
  git('add','kept.txt')
  assert.throws(()=>captureRevision(root,receipt,scope),/staged scope/)
})

test('follow-ups reuse exact approved edits across plans without widening the writer scope',()=>{
 const {root,write,read,git}=fixture(true)
 for(const file of ['a.txt','b.txt','c.txt','mine.txt'])write(file,'original')
 git('add','.');git('-c','user.name=Demo','-c','user.email=demo@example.invalid','commit','-qm','base')
 const first=applyChanges(root,capture(root,['a.txt','b.txt']),[{path:'a.txt',content:'first'},{path:'b.txt',content:'outside'}])
 const other=applyChanges(root,capture(root,['c.txt']),[{path:'c.txt',content:'other'}])
 const paths=['a.txt','c.txt']
 assert.throws(()=>captureContinuation(root,paths,[]),/pending/)
 assert.throws(()=>captureContinuation(root,paths,[first]),/pending/)
 write('mine.txt','personal')
 assert.throws(()=>captureContinuation(root,[...paths,'mine.txt'],[first,other]),/pending/)
 write('a.txt','changed manually')
 assert.throws(()=>captureContinuation(root,paths,[first,other]),/pending/)
 write('a.txt','first')
 const {baseline,base}=captureContinuation(root,paths,[first,other])
 assert.ok(base)
 assert.throws(()=>applyRevision(root,base,baseline,[{path:'b.txt',content:'unapproved'}]),/Scope/)
 write('a.txt','late change')
 assert.throws(()=>applyRevision(root,base,baseline,[{path:'a.txt',content:'extended'}]),/outside/)
 write('a.txt','first')
 const receipt=applyRevision(root,base,baseline,[{path:'a.txt',content:'extended'}])
 assert.match(diff(root,receipt),/extended/)
 assert.equal(read('b.txt'),'outside')
 assert.equal(read('mine.txt'),'personal')
 git('add','a.txt')
 assert.throws(()=>captureContinuation(root,paths,[receipt]),/pending/)
})

test('successive approvals can share one earlier path without losing ownership of the others',()=>{
 const {root,write,git,read}=fixture(true)
 for(const f of ['common.txt','other.txt','manual.txt'])write(f,'original')
 git('add','.');git('-c','user.name=Demo','-c','user.email=demo@example.invalid','commit','-qm','base')
 const paths=['common.txt','other.txt']
 const initial=applyChanges(root,capture(root,paths),paths.map(path=>({path,content:'first'})))
 const follow=captureContinuation(root,['common.txt'],[initial])
 const next=applyRevision(root,follow.base!,follow.baseline,[{path:'common.txt',content:'second'}])
 const chain=[next,initial]
 assert.deepEqual(matchingPendingPaths(root,paths,initial),['other.txt'])
 const resumed=captureContinuation(root,paths,chain)
 assert.deepEqual(resumed.sources,chain)
 assert.deepEqual(resumed.base?.baseline.files.map(f=>f.content),['original','original'])
 assert.equal(read('common.txt'),'second')
 assert.throws(()=>captureContinuation(root,paths,[next,{...initial,patch:'invalid'}]),/pending/)
 assert.throws(()=>captureContinuation(root,paths,[next,{...initial,assets:[{path:'missing.wav',hash:'invalid'}]}]),/pending/)
 write('manual.txt','local')
 assert.throws(()=>captureContinuation(root,[...paths,'manual.txt'],chain),/pending/)
 write('common.txt','first')
 assert.throws(()=>captureContinuation(root,paths,chain),/pending/)
 write('common.txt','second')
 git('add','other.txt')
 assert.throws(()=>captureContinuation(root,paths,chain),/pending/)
})
