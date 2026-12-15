import type Phaser from 'phaser'
import {W,H} from './view'

export const joins=['studio-loft','loft-sound']

// Blend the paired transition paintings into the room plates at the same
// world coordinates in both lighting states. Narrow the left edge near the
// clock and trophy case, and keep the neighbouring desks on their own layer.
export function connectRooms(scene:Phaser.Scene){
 const dusk:Phaser.GameObjects.Image[]=[]
 joins.forEach((name,i)=>{
   const mask=scene.textures.createCanvas(name+'-mask',768,H)!
   const m=mask.context
   for(let y=0;y<H;y++){
     const lower=Math.max(0,Math.min(1,(y-555)/105))
     // Cover the loft plant all the way to its leftmost leaf below the table.
     const rug=Math.max(0,Math.min(1,(y-675)/135))
     const left=i===0?237-lower*178:283-lower*15-rug*145
     // Fade across clear boards before the extra rug at the far edge of the painting.
     const right=i===0?696+lower*36-Math.min(1,rug*2)*48:701+lower*2
     const edge=m.createLinearGradient(left,0,right,0)
     edge.addColorStop(0,'transparent')
     edge.addColorStop((36+lower*32)/(right-left),'black')
     edge.addColorStop(1-(33+lower*26)/(right-left),'black')
     edge.addColorStop(1,'transparent')
     m.fillStyle=edge
     m.fillRect(0,y,768,1)
   }
   for(const night of [false,true]){
     const key=name+(night?'-night':'')
     const source=scene.textures.get(key).getSourceImage() as HTMLImageElement
     const patch=scene.textures.createCanvas(key+'-blend',768,H)!
     const ctx=patch.context
     ctx.imageSmoothingEnabled=false
     ctx.drawImage(source,0,0,768,H)
     ctx.globalCompositeOperation='destination-in'
     ctx.drawImage(mask.canvas,0,0)
     patch.refresh()
     const image=scene.add.image((i+1)*W,0,patch.key).setOrigin(.5,0).setDepth(.5)
     if(night)dusk.push(image)
   }
   scene.textures.remove(mask.key)
 })
 return (n:number)=>{for(const image of dusk)image.setAlpha(n)}
}
