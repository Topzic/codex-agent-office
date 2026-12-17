import {checkAssets,type Asset} from './audioTransfer.ts'
import {spawnSync} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import {closeSync, copyFileSync, constants, existsSync, fchmodSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync,
  readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync} from 'node:fs'
import {dirname, isAbsolute, join, resolve} from 'node:path'
import {createTwoFilesPatch} from 'diff'

type Snapshot = {path:string; content:string|null; mode:number}
type Repository = {top:string; head:string; branch:string; index:string; status:string}
export type Baseline = {root:string; git:Repository|null; files:Snapshot[]}
export type Edit = {path:string; content:string}
export type Receipt = {assets?:Asset[];baseline:Baseline; edits:Edit[]; modes:number[]; patch:string}

const maxBytes=2*1024*1024
const fail=(reason:string):never=>{throw new Error(reason)}
const key=(s:string)=>s.normalize('NFC').toLowerCase()
const forbidden=/^(?:\.git(?:modules|attributes)?|\.svn|\.hg|\.codex|\.agents|\.cursor|\.ssh|\.aws|\.azure|\.gnupg|\.npmrc|\.netrc|\.env.*|id_(?:rsa|dsa|ed25519|ecdsa).*|(?:secrets?|credentials?|passwords?|tokens?|auth)(?:\..*)?|.*\.(?:key|pem|pfx|p12|kdbx|jks|sqlite3?|db))$/i

function exactPath(input:string){
  if(typeof input!=='string' || !input || input.length>1024 || /[\uD800-\uDFFF]/u.test(input))fail('Expected a project-relative file path')
  const parts=input.replaceAll('\\','/').split('/')
  for(const part of parts){
    if(!part || part.trim()!==part || /[.]$|[\u0000-\u001f\u007f:*?"<>|~\u202a-\u202e\u2066-\u2069]/u.test(part)
      || /^(?:con|prn|aux|nul|conin\$|conout\$|(?:lpt|com)[1-9¹²³])(?:\..*)?$/i.test(part)
      || forbidden.test(part))fail('Unsafe or protected project path: '+input)
  }
  return parts.join('/')
}

function unique(paths:string[]){
  const result=paths.map(exactPath)
  const files=new Set(result.map(key))
  const directories=new Map<string,string>()
  if(files.size!==paths.length)fail('Duplicate approved file paths')
  for(const file of result){
    for(let i=file.indexOf('/');i!==-1;i=file.indexOf('/',i+1)){
      const dir=file.slice(0,i)
      const id=key(dir)
      if(files.has(id) || (directories.has(id) && directories.get(id)!==dir))
        fail('Aliased or overlapping approved file paths')
      directories.set(id,dir)
    }
  }
  return result
}

function validateText(path:string,content:string){
  if(/\.(?:png|jpe?g|gif|tiff?|webp|wav|ogg|mp3|mp4|zip|dll|exe|pdf|psd|fbx|glb)$/i.test(path))fail('Use an approved asset handoff for binary files: '+path)
  if(typeof content!=='string' || /[\uD800-\uDFFF]/u.test(content) || content.includes('\0')
    || Buffer.byteLength(content)>maxBytes)fail('Only UTF-8 text files up to 2 MiB are supported: '+path)
  if(/-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[a-zA-Z0-9_-]{25,}/.test(content))
    fail('Detected private credentials in '+path)
}

function project(root:string){
  if(!isAbsolute(root) || !lstatSync(root).isDirectory())fail('Use an absolute project directory without links')
  const canonical=realpathSync.native(root)
  if(resolve(root)!==canonical && !(process.platform==='win32' && key(resolve(root))===key(canonical)))
    fail('Project root must not traverse links')
  return canonical
}

// Check each component before descending, including the spelling of existing
// entries on case-insensitive filesystems. Never follow links or hard links.
function snapshot(root:string,path:string):Snapshot{
  const parts=exactPath(path).split('/')
  let dir=root
  for(const [i,name] of parts.entries()){
    const matches=readdirSync(dir).filter(entry=>key(entry)===key(name))
    const full=join(dir,name)
    const info=lstatSync(full,{throwIfNoEntry:false})
    if(!matches.length && !info)return {path,content:null,mode:0}
    if(matches.length!==1 || matches[0]!==name || !info || info.isSymbolicLink() || realpathSync.native(full)!==full)
      throw new Error('Linked or aliased path: '+path)
    if(i<parts.length-1){
      if(!info.isDirectory() || existsSync(join(full,'.git')))fail('Not a project subdirectory: '+path)
      dir=full
      continue
    }
    if(!info.isFile() || info.nlink!==1 || info.size>maxBytes)fail('Expected a regular text file up to 2 MiB: '+path)
    const data=readFileSync(full)
    const content=data.toString('utf8')
    validateText(path,content)
    if(!Buffer.from(content).equals(data))fail('Non-UTF-8 file: '+path)
    return {path,content,mode:info.mode}
  }
  return fail('Invalid file path')
}

// Advisory references use the same exact-path, secret and link checks as the editor.
export function readKnowledgeText(root:string,path:string){
 return snapshot(project(root),path).content
}

type Options={index?:string;input?:string;optional?:boolean;discover?:boolean}
function git(root:string,args:string[],opts:Options={}):string{
  // Never inherit another repository, index, environment config, or shell.
  const env:NodeJS.ProcessEnv={...process.env}
  for(const k of Object.keys(env))if(/^GIT_/i.test(k))delete env[k]
  Object.assign(env,{LC_ALL:'C', GIT_TERMINAL_PROMPT:'0', GIT_OPTIONAL_LOCKS:'0'})
  if(opts.index)env.GIT_INDEX_FILE=opts.index
  // check-ignore only accepts literal names and rejects pathspec magic.
  const literal=args[0]==='check-ignore'?[]:['--literal-pathspecs']
  const r=spawnSync('git',[...literal,'-c','core.fsmonitor=false','-c','core.untrackedCache=false',...args],
    {cwd:root,env,input:opts.input??'',encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:16*1024*1024})
  if(r.error)throw r.error
  if(opts.discover && r.status===128 && /not a git repository/i.test(r.stderr))return ''
  if(opts.optional && r.status===1)return ''
  if(r.status!==0)fail('Git check failed: '+(r.stderr||r.stdout).trim().slice(0,600))
  return r.stdout
}

function repository(root:string,paths:string[],scoped=false):Repository|null{
  const top=git(root,['rev-parse','--show-toplevel'],{discover:true}).trimEnd()
  if(!top)return null
  const head=git(root,['rev-parse','--verify','--quiet','HEAD'],{optional:true}).trim()
  const branch=git(root,['symbolic-ref','-q','HEAD'],{optional:true}).trim()
  const status=git(root,['status','--porcelain=v1','-z','--untracked-files=all','--no-renames',...(scoped?['--',...paths]:[])])
  const index=paths.length?git(root,['ls-files','--stage','-z','--',...paths]):''
  return {top,head,branch,status,index}
}

// Keep Git's NUL-delimited records separate. Human-readable messages cannot
// reliably identify paths containing commas, spaces or status-like text.
export class PendingFiles extends Error {
  rows:string[]
  constructor(status:string){
    const rows=status.split('\0').filter(Boolean)
    super('Protected pending or ignored files. Resolve before re-planning: '+rows.join(', '))
    this.rows=rows
  }
}

function checkTargets(root:string,paths:string[]){
  if(!paths.length)return
  const ignored=git(root,['check-ignore','-z','--stdin'],{input:paths.join('\0')+'\0',optional:true})
  if(ignored)fail('Protected ignored file: '+ignored.split('\0')[0])
  const flags=git(root,['ls-files','-v','-z','--',...paths])
  if(flags.split('\0').some(line=>line && !line.startsWith('H ')))fail('Protected Git index flags. Cannot safely edit the selected files.')
}

function clean(root:string,paths:string[],owned:Edit[]=[]){
  checkTargets(root,paths)
  // Only the working edits attested by the previous receipt may be dirty.
  // An empty path list would make Git inspect unrelated files.
  const extra=paths.filter(path=>!owned.some(edit=>edit.path===path))
  const dirty=extra.length?git(root,['status','--porcelain=v1','-z','--ignored','--untracked-files=all','--no-renames','--',...extra]):''
  if(dirty)throw new PendingFiles(dirty)
}

export function cleanAudio(root:string,paths:string[]){
 if(repository(project(root),paths))clean(root,paths)
}
function captureFiles(root:string,paths:string[],owned:Edit[]):Baseline{
  const dir=project(root)
  const targets=unique(paths)
  for(const edit of owned){
    if(!targets.includes(edit.path))fail('The revised plan must include the previous edit: '+edit.path)
  }
  const files=targets.map(path=>snapshot(dir,path))
  const state=repository(dir,targets)
  if(state)clean(dir,targets,owned)
  return {root:dir,git:state,files}
}

export function capture(root:string,paths:string[]):Baseline{
  return captureFiles(root,paths,[])
}

const indexEntry=(repo:Repository,path:string)=>repo.index.split('\0').filter(line=>line.slice(line.indexOf('\t')+1)===path).join('\0')

// Compare only the requested paths. Other files from this receipt can have
// newer approved owners. A diagnostic match alone never authorizes writing.
export function matchingPendingPaths(root:string,paths:string[],receipt:Receipt):string[]{
  const {baseline,edits,modes,patch}=receipt
  const shared=edits.filter(e=>paths.includes(e.path))
  if(!shared.length||!baseline.git)return []
  try{
    if(project(root)!==baseline.root||patchFor(baseline,planned(baseline,edits))!==patch)return []
    const targets=unique(shared.map(e=>e.path))
    const now=repository(root,targets)
    if(!now||now.top!==baseline.git.top||now.head!==baseline.git.head||now.branch!==baseline.git.branch)return []
    return shared.filter(edit=>{
      const i=baseline.files.findIndex(f=>f.path===edit.path)
      if(i<0||!modes[i]||indexEntry(now,edit.path)!==indexEntry(baseline.git!,edit.path))return false
      const current=snapshot(root,edit.path)
      return current.mode===modes[i]&&current.content===edit.content
    }).map(e=>e.path)
  }catch{return []}
}

// A previous task can authorize only its own unchanged text, never an
// unrelated dirty path. Build a scoped receipt against the original Git base.
export function captureContinuation(root:string,paths:string[],prior:Receipt[]){
  try{return {baseline:capture(root,paths),base:undefined,sources:[] as Receipt[]}}
  catch(error){
    if(!(error instanceof PendingFiles))throw error
    const owned=new Map<string,{edit:Edit,original:Snapshot,mode:number}>()
    const sources:Receipt[]=[]
    const assets=new Map<string,Asset>()
    // Newest approval wins. Never fall back to a superseded version after a manual revert.
    const claimed=new Set<string>()
    for(const source of prior){
      const shared=source.edits.filter(e=>paths.includes(e.path)&&!claimed.has(e.path))
      if(!shared.length)continue
      for(const edit of shared)claimed.add(edit.path)
      const matches=matchingPendingPaths(root,shared.map(e=>e.path),source)
      if(!matches.length)continue
      try{
        if(source.assets?.length)checkAssets(root,source.assets)
        checkPendingAssets(root,source)
      }catch(e){throw Error('Protected pending audio asset. '+(e instanceof Error?e.message:'Review the previous export.'))}
      sources.push(source)
      for(const edit of shared){
        if(!matches.includes(edit.path))continue
        const i=source.baseline.files.findIndex(f=>f.path===edit.path)
        owned.set(edit.path,{edit,original:source.baseline.files[i],mode:source.modes[i]})
      }
      for(const asset of source.assets??[])assets.set(asset.path,asset)
    }
    if(!owned.size)throw error
    const edits=Array.from(owned.values(),v=>v.edit)
    const baseline=captureFiles(root,paths,edits)
    if(!baseline.git||sources.some(s=>s.baseline.git?.head!==baseline.git?.head||s.baseline.git?.branch!==baseline.git?.branch))throw error
    for(const source of sources){
      const previous=source.baseline.git!
      if(previous.top!==baseline.git.top||source.edits.some(e=>owned.get(e.path)?.edit===e&&indexEntry(previous,e.path)!==indexEntry(baseline.git!,e.path)))throw error
    }
    const original={...baseline,files:baseline.files.map(f=>owned.get(f.path)?.original??f)}
    const base:Receipt={baseline:original,edits,modes:baseline.files.map(f=>owned.get(f.path)?.mode??f.mode),patch:patchFor(original,edits)}
    if(assets.size)base.assets=[...assets.values()]
    diff(root,base)
    return {baseline,base,sources}
  }
}

export function checkPendingAssets(root:string,receipt:Receipt){
  if(!receipt.assets?.length)return
  const files=receipt.assets.map(a=>a.path)
  if(git(root,['ls-files','-z','--',...files])||git(root,['check-ignore','-z','--stdin'],{input:files.join('\0')+'\0',optional:true}))
    fail((files.some(f=>f.startsWith('Assets/PinewaterArt'))?'Previous artwork or attached files':'Previous audio assets')+' are staged, tracked or ignored. Review before continuing.')
}

export function captureRevision(root:string,previous:Receipt,paths:string[]):Baseline{
  diff(root,previous)
  const current=captureFiles(root,paths,previous.edits)
  for(const edit of previous.edits){
    const file=current.files.find(f=>f.path===edit.path)!
    const originalIndex=previous.baseline.files.findIndex(f=>f.path===edit.path)
    if(file.content!==edit.content || file.mode!==previous.modes[originalIndex])
      fail('Previous edit changed during revision: '+edit.path)
  }
  return current
}

function verify(root:string,baseline:Baseline,edits:Edit[]=[],modes?:number[],owned:Edit[]=[]){
  if(project(root)!==baseline.root)fail('Project changed since approval')
  const paths=unique(baseline.files.map(file=>file.path))
  const now=repository(baseline.root,paths)
  for(const field of ['head','top','branch','index'] as const){
    if(now?.[field]!==baseline.git?.[field])fail('Repository or staged scope changed. Review a fresh plan.')
  }
  if(now && !edits.length)clean(baseline.root,paths,owned)
  return baseline.files.map((file,i)=>{
    const replacement=edits.find(edit=>edit.path===file.path)
    const current=snapshot(baseline.root,file.path)
    const expected=modes?.[i]??file.mode
    if((expected!==0 && expected!==current.mode) || current.content!==(replacement?.content??file.content))
      fail('File changed outside this assignment: '+file.path)
    return current.mode
  })
}

function planned(baseline:Baseline,input:Edit[]){
  if(!Array.isArray(input) || !input.length)fail('No edits were proposed')
  const paths=unique(input.map(e=>e.path))
  return paths.map((path,i)=>{
    const old=baseline.files.find(f=>f.path===path)
    if(!old)throw new Error('Scope expansion requires a revised plan: '+path)
    let {content}=input[i]
    validateText(path,content)
    if(!content.trim())fail('Empty replacements require manual review: '+path)
    if(old.content){
      if(old.content.startsWith('\ufeff') && !content.startsWith('\ufeff'))content='\ufeff'+content
      if(old.content.includes('\r\n') && !/(?<!\r)\n/.test(old.content))content=content.replace(/\r?\n/g,'\r\n')
      if(old.content.length>512 && content.trim().length<old.content.trim().length/4)
        fail('Large truncation requires manual review: '+path)
    }
    validateText(path,content)
    return {path,content}
  }).filter(edit=>baseline.files.find(f=>f.path===edit.path)?.content!==edit.content)
}

function patchFor(baseline:Baseline,edits:Edit[]){
  return edits.map(({path,content})=>{
    const old=baseline.files.find(f=>f.path===path)!
    const patch=createTwoFilesPatch(old.content===null?'/dev/null':'a/'+path,'b/'+path,old.content??'',content,
      undefined,undefined,{timeout:1500,context:4})
    return patch??fail('Diff too complex. Request a smaller change to '+path)
  }).join('')
}

function write(root:string,file:Snapshot,edit:Edit){
  const full=join(root,edit.path)
  const dir=dirname(full)
  const check=()=>{
    const current=snapshot(root,file.path)
    if(current.content!==file.content || current.mode!==file.mode)fail('File changed during apply: '+file.path)
  }
  check()
  if(file.content===null){
    mkdirSync(dir,{recursive:true})
    check()
    writeFileSync(full,edit.content,{flag:'wx',flush:true})
    return
  }
  const temp=join(dir,'.studio-'+randomUUID()+'.tmp')
  const fd=openSync(temp,'wx',file.mode & 0o777)
  try{
    try{
      writeFileSync(fd,edit.content)
      if(process.platform!=='win32')fchmodSync(fd,file.mode & 0o777)
      fsyncSync(fd)
    }finally{closeSync(fd)}
    check()
    renameSync(temp,full)
  }finally{
    if(existsSync(temp))unlinkSync(temp)
  }
}

export function applyChanges(root:string,baseline:Baseline,input:Edit[]):Receipt{
  return writeApproved(root,baseline,planned(baseline,input))
}

// Interactive edits bind one read to one replacement. They may start from
// local changes, so their working copy receipt is not commit authority.
export function captureLiveFile(root:string,input:string):Baseline{
  const dir=project(root),path=exactPath(input)
  validateText(path,'')
  const file=snapshot(dir,path)
  const state=repository(dir,[path],true)
  if(state){
    checkTargets(dir,[path])
    if(file.content===null&&state.status)fail('File was deleted locally. Choose a different path: '+path)
  }
  return {root:dir,files:[file],git:state}
}

export function applyLiveFile(current:Baseline,baseline:Baseline,input:Edit):Receipt{
  const file=current.files[0]
  if(current.root!==baseline.root||file.path!==input.path)fail('Project or file changed. Read the file again.')
  const fresh=planned(current,[input])[0]
  if(!fresh)fail('Replacement made no change: '+input.path)
  const edits=planned(baseline,[fresh])
  const patch=patchFor(baseline,edits)
  write(current.root,file,fresh)
  const mode=file.mode||snapshot(current.root,file.path).mode
  return {baseline,edits,modes:[mode],patch}
}

// Only clean initial snapshots can be staged as whole files. Validate the
// original index entries before combining them into one private-index receipt.
export function reviewLiveFiles(root:string,parts:Receipt[]):Receipt{
  if(!parts.length)throw Error('No changes to commit.')
  const dir=project(root),files=parts.map(part=>part.baseline.files[0])
  const paths=unique(files.map(file=>file.path))
  const state=repository(dir,paths,true)
  if(!state)throw Error('The project is not in Git. Changes remain uncommitted.')
  checkTargets(dir,paths)
  for(const {baseline} of parts){
    const path=baseline.files[0].path,initial=baseline.git
    if(initial?.status)fail('Existing local changes in '+path+'. Review and commit manually.')
    if(baseline.root!==dir||!initial||initial.top!==state.top||initial.branch!==state.branch||
      initial.head!==state.head||indexEntry(initial,path)!==indexEntry(state,path))
      fail('Repository or staged scope changed. Review and commit manually.')
  }
  const receipt={baseline:{root:dir,git:state,files},edits:parts.flatMap(p=>p.edits),
    modes:parts.flatMap(p=>p.modes),patch:parts.map(p=>p.patch).join('')}
  diff(dir,receipt)
  return receipt
}

export function applyRevision(root:string,previous:Receipt,current:Baseline,input:Edit[]):Receipt{
  const fresh=planned(current,input)
  if(!fresh.length)fail('No new edits in this revision')
  const combined=new Map(previous.edits.map(edit=>[edit.path,edit]))
  for(const path of combined.keys()){
    if(!current.files.some(file=>file.path===path))fail('Missing prior edit from revised scope: '+path)
  }
  // Compare the eventual result with the original contents of each owned file.
  // Newly approved paths use their own baseline and the expanded Git index.
  const original:Baseline={
    ...current,
    files:current.files.map(file=>combined.has(file.path)
      ?previous.baseline.files.find(f=>f.path===file.path)!:file)
  }
  for(const edit of fresh)combined.set(edit.path,edit)
  const cumulative=planned(original,[...combined.values()])
  return writeApproved(root,current,fresh,original,cumulative,previous)
}

function writeApproved(root:string,current:Baseline,fresh:Edit[],baseline=current,edits=fresh,previous?:Receipt):Receipt{
  if(!edits.length)fail('No net changes to apply')
  const patch=patchFor(baseline,edits)
  if(previous)diff(root,previous)
  verify(root,current,[],undefined,previous?.edits)
  const written:string[]=[]
  try{
    for(const edit of fresh){
      write(current.root,current.files.find(f=>f.path===edit.path)!,edit)
      written.push(edit.path)
    }
    const modes=verify(root,baseline,edits)
    return {baseline,edits,modes,patch}
  }catch(error){
    if(written.length)fail('Apply interrupted. Review files already written: '+written.join(', ')+'. '+String(error))
    throw error
  }
}

export function diff(root:string,receipt:Receipt):string{
  const {baseline,edits,patch}=receipt
  verify(root,baseline,edits,receipt.modes)
  const expected=planned(baseline,edits)
  if(!expected.length || patchFor(baseline,expected)!==patch)fail('Reviewed changes no longer match')
  if(receipt.assets){
    checkAssets(root,receipt.assets)
    return patch+'\n'+receipt.assets.map(a=>'Added '+a.path+' · SHA256 '+a.hash).join('\n')
  }
  return patch
}

// Stage a private, HEAD-based index so that unrelated user edits (including
// staged changes) cannot enter this commit. Hold the standard index lock while
// building the matching post-commit index that preserves those edits.
function commit(root:string,receipt:Receipt,message:string,preview:boolean){
  diff(root,receipt)
  const state=receipt.baseline.git
  if(!state)throw new Error('The project is not in Git. Changes remain uncommitted.')
  if(!message.trim() || message.includes('\0'))fail('A commit message is required')
  const gitPath=(name:string)=>git(root,['rev-parse','--path-format=absolute','--git-path',name]).trimEnd()
  const hooks=gitPath('hooks')
  if(existsSync(hooks) && readdirSync(hooks).some(h=>/^(pre-commit|prepare-commit-msg|commit-msg|post-commit|post-index-change|reference-transaction)$/.test(h)))
    fail('Custom Git hooks require a manual commit. Office cannot authorize their side effects.')
  const gitDir=git(root,['rev-parse','--absolute-git-dir']).trimEnd()
  for(const name of ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply','sequencer']){
    if(existsSync(join(gitDir,name)))fail('Resolve the in-progress Git operation before committing')
  }
  const index=gitPath('index')
  const lock=index+'.lock'
  const isolated=index+'.studio-'+randomUUID()
  const stage=(args:string[])=>git(root,args,{index:isolated})
  const paths=[...receipt.edits.map(edit=>edit.path),...(receipt.assets??[]).map(a=>a.path)]
  let locked=false
  let hash=''
  try{
    stage(['read-tree',state.head||'--empty'])
    stage(['add','--',...paths])
    const changed=stage(['diff','--cached','--no-renames','--name-only','-z']).split('\0').filter(Boolean)
    if(changed.length!==paths.length)fail('Git would record a different set of files. Review manually.')
    for(const edit of receipt.edits){
      const blob=stage(['cat-file','blob',':./'+edit.path])
      if(blob!==edit.content && blob!==edit.content.replaceAll('\r\n','\n'))
        fail('A Git filter changed the reviewed content: '+edit.path)
    }
    for(const a of receipt.assets??[]){
      if(stage(['rev-parse',':./'+a.path]).trim()!==stage(['hash-object','--no-filters','--',a.path]).trim())fail('Git changed an approved asset: '+a.path)
    }
    const entries=stage(['ls-files','--stage','--full-name','-z','--',...paths])
    const prior=existsSync(index)
    if(!prior && state.head)fail('Missing Git index. Check this repository manually.')
    copyFileSync(prior?index:isolated,lock,constants.COPYFILE_EXCL)
    locked=true
    if(prior)git(state.top,['update-index','-z','--index-info'],{input:entries,index:lock})
    // Revalidate after acquiring the lock and after Git clean filters.
    diff(root,receipt)
    const args=['commit','-m',message]
    if(preview)return stage([...args,'--dry-run','--porcelain'])
    stage(args)
    hash=stage(['rev-parse','HEAD']).trim()
    renameSync(lock,index)
    locked=false
    return hash
  }catch(error){
    if(hash)fail('Commit '+hash+' succeeded, but Git index refresh failed. Preserve '+lock+' for recovery.')
    throw error
  }finally{
    if(locked && !hash && existsSync(lock))unlinkSync(lock)
    if(existsSync(isolated))unlinkSync(isolated)
  }
}

export function previewCommit(root:string,receipt:Receipt):string{
  return commit(root,receipt,'Office review',true)
}

export function commitReviewed(root:string,receipt:Receipt,message:string):string{
  return commit(root,receipt,message,false)
}

// A repair is a separate, explicitly reviewed diff against the current Office
// sources, including local work. Never grant an app repair a game or data path.
export function officeSources(root:string){
 const files:Snapshot[]=[]
 for(const dir of ['src','server','tests']){
   const folder=join(root,dir)
   if(lstatSync(folder).isSymbolicLink()||realpathSync.native(folder)!==folder)throw Error('Invalid source directory')
   for(const file of readdirSync(folder)){
     if(/^[\w.-]+\.(tsx?|css)$/.test(file))files.push(snapshot(root,dir+'/'+file))
   }
 }
 return files
}
export function previewOffice(root:string,files:Snapshot[],input:Edit[]){
 const paths=unique(input.map(e=>e.path))
 if(paths.length>8)throw Error('Split the repair into smaller changes.')
 const baseline={root,files:files.filter(f=>paths.includes(f.path)),git:repository(root,paths)}
 const edits=planned(baseline,input)
 if(!edits.length)throw Error('No change proposed.')
 const patch=patchFor(baseline,edits)
 if(patch.length>60000)throw Error('Request a smaller fix.')
 return {baseline,edits,patch}
}
export function applyOffice(proposal:ReturnType<typeof previewOffice>){
 const {baseline,edits,patch}=proposal
 const root=baseline.root
 if(patchFor(baseline,edits)!==patch)throw Error('Repair changed.')
 for(const edit of edits){
   if(!/^(src|server|tests)\/[\w.-]+\.(tsx?|css)$/.test(edit.path))throw Error('Invalid repair target')
 }
 // Every pre-existing local edit in this scope must still match the exact preview snapshot.
 const originals=baseline.files.map(f=>({path:f.path,content:f.content!}))
 verify(root,baseline,[],undefined,originals)
 for(const edit of edits)write(root,baseline.files.find(f=>f.path===edit.path)!,edit)
 verify(root,baseline,edits)
}

// A reusable review needs more than a matching patch. Include staged content,
// every dirty/untracked file (even already dirty files), and any extra reads.
// If the tree cannot be safely bounded, reviewers run normally without reuse.
export function reviewStamp(root:string,dependencies:string[]=[]){
 const base=project(root),repo=repository(base,[])
 const digest=createHash('sha256')
 let count=0
 const paths=new Set(dependencies.map(exactPath))
 if(repo){
   if(realpathSync.native(repo.top)!==base)throw Error('Review spans another repository.')
   const flags=git(base,['ls-files','--stage','-v','-z'])
   if(flags.split('\0').some(line=>line&&!line.startsWith('H ')))throw Error('Index flags require fresh checks.')
   digest.update(JSON.stringify(repo)).update(flags)
   for(const row of repo.status.split('\0'))if(row)paths.add(exactPath(row.slice(3)))
 }else{
   const visit=(parent:string)=>{
     if(++count>2000)throw Error('Use a fresh review for this project.')
     for(const item of readdirSync(join(base,parent),{withFileTypes:true})){
       const path=exactPath(parent+item.name)
       if(item.isDirectory())visit(path+'/')
       else if(item.isFile()&&paths.size<2000)paths.add(path)
       else throw Error('Use a fresh review for this project.')
     }
   }
   visit('')
 }
 return digest.update(reviewDependencies(base,[...paths])).digest('hex')
}

export function reviewDependencies(root:string,dependencies:string[]){
 const base=project(root)
 const digest=createHash('sha256')
 let bytes=0,count=0
 for(const path of [...new Set(dependencies.map(exactPath))].sort()){
   let current=base
   digest.update('\0'+path+'\0')
   if(++count>4000)throw Error('Use a fresh review for this project.')
   for(const part of path.split('/')){
     current=join(current,part)
     const stat=lstatSync(current,{throwIfNoEntry:false})
     if(!stat){digest.update('absent');break}
     if(stat.isSymbolicLink()||realpathSync.native(current)!==current)throw Error('Cannot reuse a linked input.')
     if(current!==join(base,path)){
       if(!stat.isDirectory())throw Error('Not a directory.')
       continue
     }
     if(!stat.isFile()||stat.nlink!==1||(bytes+=stat.size)>64*1024*1024)throw Error('Input requires a fresh review.')
     digest.update(stat.mode+' '+stat.size+'\0').update(readFileSync(current))
   }
 }
 return digest.digest('hex')
}
