import {createHash} from 'node:crypto'
import {applyLiveFile,captureLiveFile,reviewLiveFiles,type Baseline,type Receipt} from './changes.ts'
import {expandEdits} from './targeted.ts'

// Persist this on the service after every successful tool call. Baselines may
// contain private, uncommitted source and must never go into browser snapshots.
export type LiveEdits={root:string;parts:Receipt[]}
type Replacement={path:string;hash:string;before:string;after:string}

const version=(current:Baseline)=>createHash('sha256').update(JSON.stringify(current)).digest('hex')
export function readLive(root:string,path:string){
  const current=captureLiveFile(root,path)
  return {content:current.files[0].content,hash:version(current)}
}

function follows(current:Baseline,previous:Receipt){
  const file=current.files[0],git=previous.baseline.git
  return file.content===previous.edits[0].content&&file.mode===previous.modes[0]&&
    git?.head===current.git?.head&&git?.branch===current.git?.branch&&
    git?.top===current.git?.top&&git?.index===current.git?.index
}

export function editLive(root:string,prior:LiveEdits|undefined,input:Replacement):LiveEdits{
  if(typeof input?.before!=='string'||typeof input.after!=='string')throw Error('Supply exact before and after text.')
  const current=captureLiveFile(root,input.path)
  if(prior&&prior.root!==current.root)throw Error('These edits belong to a different project.')
  const {content,path}=current.files[0]
  if(/^Assets\/Pinewater(?:Art|Audio)(?:\.meta|\/|$)/i.test(path))
    throw Error('Use the approved asset transfer for media and its Unity metadata.')
  if(input.hash!==version(current))throw Error('File changed. Read '+path+' again and retry against the current text.')
  if(!input.before&&content!==null)throw Error('File already exists. Read '+path+' and replace a unique excerpt.')
  const edit=input.before
    ?expandEdits(current,[{path,changes:[{before:input.before,after:input.after}]}])[0]
    :{path,content:input.after}
  const parts=prior?.parts.slice()??[]
  const index=parts.findLastIndex(p=>p.edits[0].path===path)
  // When someone else has changed the file, keep the earlier patch as a
  // separate record. Never claim their edits in the diff or require a rollback.
  const continuing=index>=0&&follows(current,parts[index])
  const next=applyLiveFile(current,continuing?parts[index].baseline:current,edit)
  if(continuing)parts.splice(index,1,...(next.edits.length?[next]:[]))
  else parts.push(next)
  return {root:current.root,parts}
}

export function livePaths(edits:LiveEdits):string[]{
  return [...new Set(edits.parts.map(p=>p.edits[0].path))]
}

export function liveDiff(edits:LiveEdits):string{
  return edits.parts.map(p=>p.patch).join('')
}

export function liveReceipt(root:string,edits:LiveEdits):Receipt{
  if(livePaths(edits).length!==edits.parts.length)
    throw Error('A file changed between edits. Review and commit manually to preserve other work.')
  return reviewLiveFiles(root,edits.parts)
}
