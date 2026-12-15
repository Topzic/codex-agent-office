import type {Baseline,Edit} from './changes.ts'

const lf=(text:string)=>text.replaceAll('\r\n','\n')

// Resolve every anchor before applying any edits. Keep the original offsets so
// even files with mixed line endings retain untouched bytes outside the spans.
function replaceSpans(path:string,source:string,changes:unknown[]){
  const normalized=lf(source)
  const spans=changes.map(change=>{
    if(!change||typeof change!=='object'||!('before' in change)||!('after' in change)||
      typeof change.before!=='string'||!change.before.length||typeof change.after!=='string')
      throw Error('Expected a nonempty before string and an after string in '+path)
    const before=lf(change.before),after=lf(change.after)
    if(before===after)throw Error('Unchanged replacement in '+path)
    const start=normalized.indexOf(before)
    if(start<0)throw Error('No exact match in the approved file: '+path)
    if(normalized.indexOf(before,start+1)!==-1)throw Error('Ambiguous match. Include more context in '+path)
    return {start,end:start+before.length,after}
  }).sort((a,b)=>a.start-b.start)

  let cursor=0,offset=0
  function take(end:number){
    const from=offset
    if(source===normalized)offset=end
    else for(let i=cursor;i<end;i++)offset+=source.startsWith('\r\n',offset)?2:1
    cursor=end
    return source.slice(from,offset)
  }
  const parts:string[]=[]
  const eol=source.match(/\r?\n/)?.[0]??'\n'
  for(const {start,end,after} of spans){
    if(start<cursor)throw Error('Overlapping replacements in '+path)
    parts.push(take(start))
    const old=take(end)
    parts.push(after.replaceAll('\n',old.match(/\r?\n/)?.[0]??eol))
  }
  parts.push(source.slice(offset))
  return parts.join('')
}

// Pure expansion only. The file broker still verifies and applies the batch.
export function expandEdits(baseline:Baseline,raw:unknown):Edit[]{
  if(!Array.isArray(raw)||!raw.length)throw Error('No edits were proposed')
  const seen=new Set<string>()
  return raw.map(edit=>{
    if(!edit||typeof edit.path!=='string')throw Error('Expected an edit path')
    const path=edit.path.replaceAll('\\','/')
    if(seen.has(path))throw Error('Duplicate edit for '+path)
    seen.add(path)
    if('content' in edit){
      if('changes' in edit||typeof edit.content!=='string')throw Error('Provide either content or changes for '+path)
      return {path,content:edit.content}
    }
    if(!Array.isArray(edit.changes)||!edit.changes.length)throw Error('Expected changes for '+path)
    const original=baseline.files.find(f=>f.path===path)
    if(!original)throw Error('Scope expansion requires a revised plan: '+path)
    if(original.content===null)throw Error('New files require full content: '+path)
    return {path,content:replaceSpans(path,original.content,edit.changes)}
  })
}
