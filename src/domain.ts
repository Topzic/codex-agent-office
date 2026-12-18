import type {Preset,Role,TeamConfig} from './roles.ts'
export type Project={planMode?:boolean;team?:TeamConfig;models?:Record<string,string>;id:string;name:string;root:string;preset:Preset;profile:string}
export type Plan={combined?:boolean;discovery?:boolean;body:string;kind:'research'|'implementation'|'audio';stable?:boolean;count?:number;agents:string[];files:string[]}
export type Status='planning'|'draft'|'deferred'|'rejected'|'cancelled'|'working'|'reviewing'|'paused'|'blocked'|'implemented'|'decision'|'completed'
export type TokenUsage={input?:number;cached?:number;output?:number}
export type Stage='planning'|'research'|'writing'|'review'|'summary'|'audio'|'chat'|'repair'|'help'
export type TurnMetrics={stage:Stage;attempt?:number;runId?:string;promptChars?:number;taskId?:string;commands?:number;duplicateCommands?:number;failedCommands?:number;toolChars?:number;checkpoint?:string}
export type Entry={metrics?:TurnMetrics;frame?:string;at:number;by:string;text:string;usage?:TokenUsage;employee?:string}
export type Task={
 chatId?:string;chatCanCommit?:boolean;chatMedia?:('art'|'audio')[]
 art?:import('./artTypes.ts').ArtAttachment
 recovery?:import('./recovery.ts').Recovery
 canRestoreReview?:boolean
 productionBatch?:string
 trashed?:boolean
 archived?:boolean
 audio?:{batch:string;clips:{file:string;hash:string;path:string}[]}
 id:string;project:string;request:string;status:Status;created:number;updated:number;revision:number
 plans:Plan[];log:Entry[];active:string[];tags:string[];pin:boolean;favorite:boolean;parent?:string;option?:number;writers?:string[]
 directorApproved?:boolean;summary?:string;patch?:string;commit?:string;verified?:boolean;finished?:number;image?:string
}
export function wantsNewAudio(message:string){
 return /\b(?:create|produce|generate|design|render|make|record|new|replacement)\b.{0,80}\b(?:sounds?|audio|sfx|clips?|wavs?)\b/i.test(message)
}
export type Snapshot={chats?:import('./chatTypes.ts').Chat[];artUsage?:Record<string,Entry[]>;artDesk?:{pending:number;pixels?:boolean};pendingArt?:import('./inboxTypes.ts').AudioItem[];pendingAudio?:import('./inboxTypes.ts').AudioItem[];archivedAudio?:import('./inboxTypes.ts').AudioItem[];soundDesk?:{pending:number;ready:boolean};soundUsage?:Record<string,Entry[]>;talkUsage?:Record<string,Entry[]>;projects:Project[];current:string;tasks:Task[];settings:Record<string,unknown>;backups:string[];busy:boolean}
export const running=(s:Status)=>['working','planning','reviewing'].includes(s)
export const planOf=(t:Task)=>t.plans.at(-1)
// Prefer the quality lead and a second uninvolved peer. When only one is free,
// that reviewer performs both checks in separate read-only sessions.
export function reviewersFor(p:Plan,team:Role[]){
 const priority=['Quality','Engineering','Interface','Production support']
 const rank=(r:Role)=>{const i=priority.indexOf(r.department);return i<0?priority.length:i}
 const reviewers=team.filter(r=>r.department!=='Leadership'&&!p.agents.includes(r.name))
   .sort((a,b)=>rank(a)-rank(b)).slice(0,p.combined?1:2)
 if(p.kind==='implementation'&&reviewers.length===2&&reviewers[0].department==='Quality'&&reviewers[1].department!=='Quality')reviewers.reverse()
 return reviewers.map(r=>r.name)
}
export const awarded=(t:Task)=>t.status==='completed'&&t.verified===true
export function validatePlan(plan:Plan,names:string[]){
 if(!plan||!['research','implementation','audio'].includes(plan.kind)||typeof plan.body!=='string'||!plan.body.trim())throw Error('Write a plan and choose its type.')
 if(!Array.isArray(plan.agents)||!plan.agents.length||!plan.agents.every(a=>names.includes(a))||new Set(plan.agents).size!==plan.agents.length)throw Error('Select distinct specialists from the team.')
 if(!Array.isArray(plan.files)||plan.files.some(p=>typeof p!=='string'||!p.trim()))throw Error('Provide exact file names.')
 if(plan.kind==='audio'&&(plan.files.length||plan.agents.length!==1||plan.body.length>1600||!Number.isInteger(plan.count)||plan.count!<1||plan.count!>12))throw Error('Audio production needs one designer, 1–12 clips, a brief up to 1600 characters and no project edits.')
 if(plan.combined&&(plan.kind!=='implementation'||plan.agents.length!==1))throw Error('Combined review requires one implementation writer.')
 if(plan.discovery&&(plan.kind!=='research'||plan.agents.length!==1))throw Error('Discovery needs exactly one researcher.')
 if(plan.kind==='research'&&plan.files.length)throw Error('Research cannot write files.')
 if(plan.kind==='implementation'&&!plan.files.length)throw Error('List the files to change before approving implementation.')
}

// Read the existing report format without rewriting archived records.
export function rankedFeatures(t:Task){
 const plan=planOf(t)
 if(t.status!=='completed'||plan?.kind!=='research'||(!t.verified&&!plan.discovery))return []
 const rows=t.summary?.split(/^#{1,4}\s+Ranked opportunities[ \t]*\r?$/im)[1]?.trim().split(/\r?\n/)
 if(!rows||!/^ *\| *Rank *\|/i.test(rows[0]))return []
 const headings=rows[0].split("|").slice(3).map(s=>s.trim())
 const options:{title:string;details:string}[]=[]
 for(const line of rows.slice(2)){
   const match=line.match(/^\s*\|\s*(\d+)\s*\|([^|]+)\|/)
   if(!match||Number(match[1])!==options.length+1)break
   const title=match[2].replace(/[*`]/g,'').trim()
   if(!title||title.length>200||options.some(o=>o.title===title))break
   const details=line.split('|').slice(3).map((v,i)=>v.trim()&&headings[i]?headings[i]+' · '+v.trim():'').filter(Boolean).join('\n')
   options.push({title,details})
   if(options.length===3)break
 }
 return options
}

export function recommendations(t:Task){return rankedFeatures(t).map(o=>o.title)}
export function reportText(t:Task){
 const count=rankedFeatures(t).length
 if(!count)return t.summary
 return t.summary?.replace(/^#{1,4}\s+Ranked opportunities[ \t]*\r?\n(?:[ \t]*\r?\n)*(?:[ \t]*\|[^\n]*(?:\n|$))+/im,table=>table.trim().split(/\r?\n/).filter(row=>row.trim()).length===count+3?'':table).trim()
}

export function writerCredit(t:Task){
 const writers=t.writers?.length?t.writers:planOf(t)?.agents.slice(0,1)??[]
 return [...new Set(writers)].map(name=>'Implemented-by: '+name+' (Pinewater AI)').join('\n')
}
