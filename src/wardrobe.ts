// Each employee has individual art. Only the scale and chair anchors are shared.
const rowanScale=new Set(['Rowan','June','Ada','Gia','Maya'])
export function wardrobe(name:string){
  const id=name.toLowerCase()
  return {rig:rowanScale.has(name)?'rowan':'theo',walk:id+'-walk',poses:id+'-poses',items:id+'-items'} as const
}
export const sheetPath=(key:string)=>'/characters/'+key+'.png'

// Idle columns and walking rows run clockwise from north. Seated poses
// occupy the second row of the poses sheet. Mirroring is baked into the art.
export const facing={north:0,southEast:3,south:4,southWest:5}
export const typingStart=8

export function heldItem(state:string,lane:number,away:boolean,elapsed:number){
  if(state==='planning')return 'book'
  if(state!=='idle')return null
  if(lane===0&&!away)return 'coffee'
  if(lane===1&&away)return 'book'
  if(lane===2&&!away)return 'tablet'
  // Face the coffee machine for a beat before turning with the freshly poured cup.
  if(lane===3&&away&&elapsed>=1)return 'coffee'
  return null
}

// Eight columns per activity. Use the room clock so pause freezes the hands too.
const sip=[3,4,5,6,7,7,7,7,6,5,4,3]
export function itemFrame(item:'coffee'|'book'|'tablet',elapsed:number){
  const tick=Math.floor(elapsed*8)%32
  if(item==='coffee')return tick<20?[0,1,2,1][tick%4]:sip[tick-20]
  if(item==='book')return 8+(tick<25?0:tick-24)
  return 16+Math.floor(elapsed*4)%8
}

export function walkFrame(dx:number,dy:number,nativeDistance:number){
  const row=(Math.round(Math.atan2(dx,-dy)/(Math.PI/4))+8)%8
  // Two 32 px steps per cycle. Measure travel in unscaled sprite pixels.
  return row*8+Math.floor(nativeDistance/8)%8
}
