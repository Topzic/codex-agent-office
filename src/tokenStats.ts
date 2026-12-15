import type {Task,TokenUsage} from './domain.ts'

export type Turn=TokenUsage & {employee:string;at:number;task:Task;phase?:string}

export function turns(tasks:Task[]){
 const result:Turn[]=[]
 for(const task of tasks){
  let approved:Task['plans'][number]|undefined
  for(const [index,entry] of task.log.entries()){
   if(entry.by==='Director'){
     const match=/^Approved plan (\d+) · /.exec(entry.text)
     approved=match?task.plans[Number(match[1])-1]:undefined
   }
   if(entry.by!=='System')continue
   // Before detailed reporting, the system log stored output only.
   const old=/^([^·\r\n]+) · Codex finished · (\d+) output tokens$/.exec(entry.text)
   const employee=entry.employee??old?.[1]
   const usage=entry.usage??(old&&Number.isSafeInteger(Number(old[2]))?{output:Number(old[2])}:undefined)
   if(!employee||!usage)continue
   const next=task.log[index+1]
   let phase:string|undefined
   if(employee==='Rowan'){
     if(next?.by==='Rowan'&&/^Plan \d+ ready for review\.$/.test(next.text))phase='Planning'
     else if(next?.by==='Rowan'&&next.text===task.summary)phase='Report'
   }else if(approved){
     if(!approved.agents.includes(employee))phase='Review'
     else if(approved.kind==='implementation'&&approved.agents[0]===employee)phase='Writing'
     else phase='Research'
   }
   result.push({...usage,employee,at:entry.at,task,phase})
  }
 }
 return result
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

export function groups(rows:Turn[],key:'employee'|'task'|'day'){
 const buckets=new Map<string,Turn[]>()
 for(const row of rows){
   const id=key==='employee'?row.employee:key==='task'?row.task.id:new Date(row.at).toDateString()
   if(!buckets.has(id))buckets.set(id,[])
   buckets.get(id)!.push(row)
 }
 return Array.from(buckets,([id,entries])=>({id,entries,...totals(entries)}))
   .sort((a,b)=>key==='day'?b.entries[0].at-a.entries[0].at:b.total-a.total)
}
