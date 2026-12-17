import {planOf,type Task} from './domain.ts'

export type Line={name:string;text:string}
export function announcement(previous:Task|undefined,t:Task):Line|undefined{
 if(previous?.revision===t.revision)return
 if(t.chatId){
   if(previous?.status===t.status)return
   if(t.status==='implemented'||t.status==='decision')return {name:'Rowan',text:'The changes are ready for you to test.'}
   if(t.status==='draft')return {name:'Rowan',text:'Your plan is ready to review.'}
   if(t.status==='working')return {name:t.active[0]??'Rowan',text:'I’m working on your request.'}
   return
 }
 const name=t.active[0]??'Rowan'
 const plan=planOf(t)
 if(previous?.status!==t.status){
   switch(t.status){
     case 'planning':return {name:'Rowan',text:'I’ll put together a plan for you.'}
     case 'draft':return {name:'Rowan',text:'The plan is ready for your review.'}
     case 'blocked':return {name:'Rowan',text:'We need your input. I’ve listed the next step in Manager.'}
     case 'reviewing':{
       if(!t.active.length)return
       const from=previous?.active[0]
       if(from&&from!=='Rowan'&&from!==name)return {name:from,text:'My part is ready. Over to '+t.active.join(' and ')+' for review.'}
       return {name,text:'I’ll check the work and the evidence.'}
     }
     case 'decision':case 'implemented':return {name:'Rowan',text:'Review is finished. You can approve the work or request changes.'}
     case 'completed':return {name:'Rowan',text:plan?.kind==='research'?'Your research report is ready.':'I’ve marked the assignment complete.'}
   }
 }
 if(t.status==='working'&&(previous?.status!=='working'||previous.active[0]!==name)){
   if(previous?.status==='working'&&previous.active[0]&&previous.active[0]!==name)return {name:previous.active[0],text:'My findings are ready. Over to '+name+'.'}
   if(name==='Rowan')return {name,text:'I’ll bring the findings together.'}
   return {name,text:plan?.kind==='research'?'I’ll investigate and send my findings to Rowan.':'I’m starting my part of the approved plan.'}
 }
 if(t.status==='reviewing'&&previous?.active[0]!==name&&t.active.length){
   if(name==='Rowan')return {name,text:'I’ll summarize the review.'}
   if(!previous?.active.length)return {name,text:t.active.length>1?'We’ll review the saved work.':'I’ll resume the missing check.'}
   return {name,text:'I’m finishing my checks.'}
 }
}
