export const W=1672, H=941
// Crown-to-sole heights in room pixels, independent of camera zoom.
const seatedScale=2
export const figures={
  rowan:{scale:264/121,foot:124},
  theo:{scale:274/119,foot:123},
  seated:{scale:seatedScale,foot:118,seatY:450+(118-64)*seatedScale}
} as const

export type Person='Rowan'|'Theo'
export type Panel=import('./PluginList').PluginPage|'Plugins'|'Office setup'|'Talk to Rowan'|'Task help'|'Token usage'|'Manager'|'Projects'|'Tasks'|'Team'|'Settings'|'Theo'|'Progress'|`person:${string}`
export type Employee={avatar?:string;name:string;role:string;state:string;color:number}
export type Period='morning'|'afternoon'|'sunset'|'evening'|'night'
export type View={
  night:boolean; motion:boolean; labels:boolean; zoom:number; strength:number; working:boolean
  period?:'auto'|Period; weather?:'clear'|'rain'|'snow'; performance?:boolean
  space?:string; level?:number; employees?:Employee[]
}
export const spaces=['Studio','Design loft','Sound & play']

export function localPeriod(hour:number):Period {
  return hour<6?'night':hour<11?'morning':hour<17?'afternoon':
    hour<19?'sunset':hour<21?'evening':'night'
}

export function frame(width:number,height:number,zoom:number,dx:number,dy:number,rooms=1) {
  // Fill landscape displays. Narrow displays can pan along the full office.
  const scale=Math.max(width/W,height/H)*zoom
  const bound=(n:number,max:number)=>Math.min(Math.max(n,0),Math.max(0,max))
  const startX=(W-width/scale)/2
  const startY=(H-height/scale)/2
  const x=bound(startX+dx,2*startX+(rooms-1)*W)
  const y=bound(startY+dy,2*startY)
  return {scale,x,y,dx:x-startX,dy:y-startY}
}

// The seat IDs are independent of who is busy and the current shift.
export const homeDesks=[
  ['Rowan','Theo','Ada','Luca'],
  ['June','Maya','Gia'],
  ['Ben','Arun','Remy']
]
export const deskWork=(state:string)=>['working','researching','reviewing','planning'].includes(state)

export function schedule(crew:Employee[]){
 const people=new Map(crew.map(e=>[e.avatar??e.name,e]))
 return homeDesks.map(row=>row.map(name=>people.get(name)))
}

// Stagger visits so the entire office never changes rooms at once.
// Destinations are relative to the actor's home, even while crossing a join.
export function trip(room:number,lane:number,t:number):Point|undefined{
 const order=[[3,0,1,2],[1,0,2],[0,2,1]][room]
 const cycle=Math.floor((t+8)/26)
 const phase=(t+8)%26
 if(phase<12||phase>=25)return
 const east=cycle%2===0
 const pair=Math.floor(cycle/2)%2
 const origin=pair+(east?0:1)
 if(room!==origin||order[Math.floor(cycle/4)%order.length]!==lane)return
 if(pair===0)return east?[W+495,745]:[1290-W,596]
 return east?[W+340,746]:[1430-W,580]
}

// The back of the first bookcase and the guitar at the second join project
// into the walkway. Pass below each, then turn back toward the desk aisle.
const spine:Point[]=[[0,605],[W-100,605],[W-42,663],[W,663],[W+23,686],[W+390,686],[W+474,602],[2*W-90,602],[2*W-46,646],[2*W+300,646],[3*W,646]]
export function corridorRoute(offset:number,start:Point,end:Point):Point[]{
 const from=start[0]+offset,to=end[0]+offset
 const height=(x:number)=>{
   const i=Math.max(1,spine.findIndex(([px])=>px>=x))
   const [a,b]=spine[i-1],[c,d]=spine[i]
   return b+(d-b)*(x-a)/(c-a)
 }
 const between=spine.filter(([x])=>x>Math.min(from,to)&&x<Math.max(from,to))
 if(to<from)between.reverse()
 const path:Point[]=[[start[0],height(from)],...between.map(([x,y]):Point=>[x-offset,y]),[end[0],height(to)],end]
 return path.filter(([x,y],i)=>{const last=i?path[i-1]:start;return x!==last[0]||y!==last[1]})
}

// The cells are swept floor corridors, measured against the artwork. Each lane
// owns a chair and two activity points. Neighbouring cells leave room for arms.
export type Point=[number,number]
export type Station={standing?:boolean; desk?:Point; aisle:number; rest:Point; visit:Point; turn?:number}
export const lanes:(Station&{desk:Point})[][]=[
  [
    {desk:[1059,450],aisle:624,rest:[956,772],visit:[1108,807]},
    {desk:[667,450],aisle:624,rest:[708,782],visit:[604,671]},
    {desk:[475,450],aisle:613,rest:[391,617],visit:[206,564]},
    {desk:[1226,450],aisle:598,rest:[1371,586],visit:[1487,552]}
  ],[
    {desk:[987,429],aisle:636,rest:[840,777],visit:[448,570]},
    {desk:[430,450],aisle:682,rest:[1075,811],visit:[1115,641]},
    {desk:[620,450],aisle:608,rest:[1320,602],visit:[1480,585]}
  ],[
    {desk:[576,461],aisle:636,rest:[424,770],visit:[698,840]},
    // The table starts 38 px south of the aisle. Finish the turn above it.
    {desk:[1155,456],aisle:636,rest:[889,812],visit:[1086,714],turn:36},
    {desk:[1340,636],standing:true,aisle:636,rest:[1300,651],visit:[1340,622]}
  ]
]
// Keep the middle leg on the clear aisle. Trim the two right-angle corners
// into 45° turns within the lane, measured in room pixels at the feet.
export function route({aisle,turn=72}:Station,[x,y]:Point,to:Point):Point[]{
  const [tx,ty]=to, side=Math.sign(tx-x)
  if(!side)return [to]
  const width=Math.abs(tx-x)
  const limit=Math.min(turn,y===aisle||ty===aisle?width:width/2)
  const entry=Math.min(limit,Math.abs(y-aisle))
  const exit=Math.min(limit,Math.abs(ty-aisle))
  const path:Point[]=[]
  if(Math.abs(y-aisle)>entry)path.push([x,aisle+Math.sign(y-aisle)*entry])
  if(entry)path.push([x+side*entry,aisle])
  if(width>entry+exit)path.push([tx-side*exit,aisle])
  if(exit)path.push([tx,aisle+Math.sign(ty-aisle)*exit])
  if(Math.abs(ty-aisle)>exit)path.push(to)
  return path
}

export function destination(station:Station,state:string,away:boolean):Point{
  if(station.desk&&deskWork(state))return [station.desk[0],station.aisle]
  if(state==='planning'||(state==='idle'&&away))return station.visit
  return station.rest
}
