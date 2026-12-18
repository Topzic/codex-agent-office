// Keep consecutive families together, without combining revisions or first samples.
export function pixelGroups<T extends {item:{name:string};version?:unknown}>(rows:T[],size:number){
 const result:T[][]=[]
 const family=(r:T)=>r.item.name.trim().toLowerCase().split(/\s+/).at(-1)
 const limit=size<=32?4:size<=48?2:1
 let rest=rows
 while(rest.length){
   let n=Math.min(rest.length,limit)
   if(rest[0].version)n=1
   else{
     const revision=rest.slice(0,n).findIndex(r=>r.version)
     if(revision>0)n=revision
     // Avoid splitting a family when a nearer boundary is available.
     let cut=n
     while(cut>0&&rest[cut]&&family(rest[cut])===family(rest[cut-1]))cut--
     if(cut>0)n=cut
   }
   result.push(rest.slice(0,n))
   rest=rest.slice(n)
 }
 return result
}
