import {Grid3X3,Palette,AudioLines,ChevronRight,CloudRain,Mic,Music2,Volume2} from 'lucide-react'
import './plugins.css'

import {InboxGlyph} from './InboxHost'
const pages=[
 ['Action Inbox',InboxGlyph,'Find approvals, blockers, playtests and creative reviews.'],
 ['Pixel Art Studio',Grid3X3,'Create native sprites and editable Aseprite layers.'],
 ['Artwork production',Palette,'Generate, compare and approve images.'],
 ['Audio production',AudioLines,'Preview takes and approve WAV exports.'],
 ['Desk music',Music2,'Control the lo-fi player in Sound & play.'],
 ['Staff voices',Volume2,'Choose voices, captions and playback volume.'],
 ['Dictation',Mic,'Set up local speech recognition with Whisper.'],
 ['Office ambience',CloudRain,'Adjust weather and office sounds.']
] as const

export type PluginPage=typeof pages[number][0]

export default function PluginList({choose,project,pending,enabled,toggle}:{enabled:Record<PluginPage,boolean>;toggle:(name:PluginPage)=>void;choose:(name:PluginPage)=>void;project:boolean;pending:number}){
 return <div className="plugin-list">
   {pages.map(([name,Icon,description])=>{
     const audio=name==='Audio production'
     const disabled=(audio||name==='Artwork production'||name==='Pixel Art Studio')&&!project
     return <div className="plugin-choice" key={name}><button aria-label={name} disabled={disabled} onClick={()=>choose(name)}>
       <Icon aria-hidden="true" size={20}/>
       <span><strong>{name}</strong>
         <small>{disabled?'Select a project to use this studio.':description}</small>
         {audio&&project&&pending>0&&<small className="plugin-count">{pending} pending review</small>}
       </span>
       <ChevronRight aria-hidden="true" size={17}/>
     </button>
     <button type="button" className="plugin-toggle" role="switch" aria-checked={enabled[name]} disabled={disabled} aria-label={name} onClick={()=>toggle(name)}><span/></button>
     </div>
   })}
 </div>
}
