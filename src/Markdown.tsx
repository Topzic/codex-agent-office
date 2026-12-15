import {memo,useState} from 'react'
import ReactMarkdown from 'react-markdown'
import gfm from 'remark-gfm'
import './markdown.css'

const plugins=[gfm]
export const Markdown=memo(function Markdown({text,source=false}:{text?:string;source?:boolean}){
 const [raw,toggle]=useState(false)
 if(!text)return null
 return <div className="markdown">
   {source&&<button type="button" className="md-toggle" aria-pressed={raw} onClick={()=>toggle(!raw)}>{raw?'Formatted view':'View source'}</button>}
   {raw?<pre>{text}</pre>:<ReactMarkdown remarkPlugins={plugins} components={{
     a:({href,children})=>href&&/^https?:\/\//i.test(href)?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>,
     img:({alt})=><span>{alt||'Image'}</span>,
     table:({children})=><div className="md-table" tabIndex={0} role="region" aria-label="Scrollable table"><table>{children}</table></div>,
     input:({checked})=><span role="img" aria-label={checked?'Checked':'Unchecked'}>{checked?'☑':'☐'} </span>
   }}>{text}</ReactMarkdown>}
 </div>
})

export function MarkdownEditor({label,value,update,rows}:{label:string;value:string;update:(s:string)=>void;rows:number}){
 const [editing,edit]=useState(!value)
 return <div className="column">
   <div className="row"><strong>{label}</strong><button type="button" onClick={()=>edit(!editing)}>{editing?'Preview':'Edit Markdown'}</button></div>
   {editing?<textarea aria-label={label} rows={rows} value={value} onChange={e=>update(e.target.value)}/>:<Markdown text={value||'No text yet.'}/>}
 </div>
}
