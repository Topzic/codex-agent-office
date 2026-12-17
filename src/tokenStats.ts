import type {Task,TokenUsage,TurnMetrics,Stage,Snapshot} from './domain.ts'

const names:Record<Stage,string>={planning:'Planning',research:'Research',writing:'Writing',review:'Review',summary:'Report',audio:'Audio production',chat:'Manager conversation',help:'Task help',repair:'App repair'}
export type Turn=TokenUsage & {employee:string;at:number;task:Task;phase?:string;metrics?:TurnMetrics}

export function usageRecords(state:Pick<Snapshot,'tasks'|'talkUsage'|'soundUsage'|'artUsage'>){
 const records=[...state.tasks]
 for(const [logs,title] of [[state.talkUsage,'Talk to Rowan'],[state.soundUsage,'Audio production'],[state.artUsage,'Artwork production']] as const){
   for(const [project,entries] of Object.entries(logs??{})){
     if(entries.length)records.push({id:title+project,project,request:title,status:'completed',revision:1,log:entries,created:entries[0].at,updated:entries.at(-1)!.at,active:[],plans:[],tags:[],pin:false,favorite:false})
   }
 }
 return records
}

export function turns(tasks:Task[]){
 const result:Turn[]=[]
 const byId=new Map(tasks.map(t=>[t.id,t]))
 for(const task of tasks){
  let approved:Task['plans'][number]|undefined
  let awaitingSummary=false
  for(const [index,entry] of task.log.entries()){
   if(entry.by==='Director'){
     const match=/^Approved plan (\d+) · /.exec(entry.text)
     if(!entry.text.startsWith('Requested changes · '))approved=match?task.plans[Number(match[1])-1]:undefined
     awaitingSummary=false
   }
   if(entry.by!=='System')continue
   // Before detailed reporting, the system log stored output only.
   const old=/^([^·\r\n]+) · Codex finished · (\d+) output tokens$/.exec(entry.text)
   const employee=entry.employee??old?.[1]
   const usage=entry.usage??(old&&Number.isSafeInteger(Number(old[2]))?{output:Number(old[2])}:undefined)
   if(!employee||!usage)continue
   const metrics=entry.metrics,next=task.log[index+1]
   let phase=metrics?names[metrics.stage]:undefined
   if(!phase){
     if(entry.text==='Audio production')phase=names.audio
     else if(entry.text==='Manager conversation')phase=names.chat
     else if(entry.text==='App repair')phase=names.repair
     else if(employee==='Rowan'){
       const planEvent=(e:typeof entry|undefined)=>e?.by==='Rowan'&&/^Plan \d+ ready for review\.$/.test(e.text)
       if(planEvent(next)||next?.by==='Rowan'&&/^(One reviewer for code|Separate code and test)/.test(next.text)&&planEvent(task.log[index+2]))phase=names.planning
       else if(next?.by==='Rowan'&&(next.text===task.summary||awaitingSummary))phase=names.summary
     }else if(approved){
       if(!approved.agents.includes(employee))phase=names.review
       else if(approved.kind==='implementation'&&approved.agents[0]===employee)phase=names.writing
       else phase=names.research
     }
   }
   if(phase===names.review)awaitingSummary=true
   if(employee==='Rowan')awaitingSummary=false
   const linked=metrics?.taskId?byId.get(metrics.taskId):undefined
   result.push({...usage,employee,at:entry.at,task:linked&&linked.project===task.project?linked:task,phase,metrics})
  }
 }
 return result
}

export function commandStats(rows:Turn[]){
 const known=rows.flatMap(r=>typeof r.metrics?.commands==='number'?[r.metrics]:[])
 const sum=(k:'commands'|'duplicateCommands'|'failedCommands'|'toolChars'|'promptChars')=>known.reduce((n,m)=>n+(m[k]??0),0)
 return {known:known.length,commands:sum('commands'),repeats:sum('duplicateCommands'),failed:sum('failedCommands'),toolChars:sum('toolChars'),promptChars:sum('promptChars')}
}

export function reviewActivity(tasks:Task[],since:number){
 return tasks.flatMap(t=>t.log.filter(e=>e.by==='Office'&&e.at>=since&&/^(Reusing review|Full review) · /.test(e.text))
   .map(e=>({at:e.at,text:e.text,task:t,reused:e.text.startsWith('Reusing review')}))).sort((a,b)=>b.at-a.at)
}

export function since(days:number,now=new Date()){
 if(!days)return -Infinity
 const start=new Date(now)
 start.setHours(0,0,0,0)
 return start.setDate(start.getDate()-days+1)
}

export function totals(rows:Turn[]){
 let input=0,cached=0,output=0,inputs=0,caches=0,outputs=0,partial=0,uncached=0,pairs=0
 for(const row of rows){
   if(row.input!=null){input+=row.input;inputs++}
   if(row.cached!=null){cached+=row.cached;caches++}
   if(row.input!=null&&row.cached!=null&&row.cached<=row.input){uncached+=row.input-row.cached;pairs++}
   if(row.output!=null){output+=row.output;outputs++}
   if(row.input==null||row.output==null)partial++
 }
 return {input,cached,uncached,pairs,output,inputs,caches,outputs,partial,total:input+output,count:rows.length}
}

export function groups(rows:Turn[],key:'employee'|'task'|'day'|'phase'){
 const buckets=new Map<string,Turn[]>()
 for(const row of rows){
   const id=key==='phase'?row.phase??'Unknown stage':key==='employee'?row.employee:key==='task'?row.task.id:new Date(row.at).toDateString()
   if(!buckets.has(id))buckets.set(id,[])
   buckets.get(id)!.push(row)
 }
 return Array.from(buckets,([id,entries])=>({id,entries,...totals(entries)}))
   .sort((a,b)=>key==='day'?b.entries[0].at-a.entries[0].at:b.total-a.total)
}
