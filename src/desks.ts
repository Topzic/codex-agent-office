import type Phaser from 'phaser'
import {W} from './view'

type Rect=[number,number,number,number]
type Desk={x:number; y:number; slot:number; from:number; to:number; center:number; left:number; right:number}

// Map the pedestal and outer edges separately so the chair, its occlusion
// layer and the seated sprite retain the studio's native scale.
const loft:Desk[]=[
  {x:430,y:450,slot:1,from:345,to:570,center:475,left:321,right:525},
  {x:620,y:450,slot:2,from:570,to:779,center:667,left:525,right:710}
]
const sound:Desk[]=[
  {x:880,y:456,slot:2,from:1143,to:1353,center:1227,left:805,right:955}
]

export function addDesks(scene:Phaser.Scene,index:number){
  const desks=index===1?loft:index===2?sound:[]
  const sprites:{image:Phaser.GameObjects.Image;slot?:number;night:boolean}[]=[]
  if(desks.length)for(const night of [false,true]){
    const texture=(key:string)=>scene.textures.get(key).getSourceImage() as HTMLImageElement
    const source=texture(night?'night':'day')
    const room=texture((index===1?'loft':'sound')+(night?'-night':''))
    const key='workstations-'+index+'-'+Number(night)
    const left=desks[0].left, top=index===1?364:365
    const canvas=scene.textures.createCanvas(key,desks[desks.length-1].right-left,588-top)!
    const ctx=canvas.context
    ctx.imageSmoothingEnabled=false
    ctx.translate(-left,-top)
    function copy(image:HTMLImageElement,from:Rect,to:Rect){
      ctx.drawImage(image,...from,...to)
    }
    // Hide the old cabinet edges with wood trim around the inset.
    if(index===1){
      copy(room,[321,364,389,2],[321,364,389,2])
    }else{
      copy(room,[640,520,39,45],[820,516,98,45])
    }
    for(const d of desks){
      const {x,y,from,to,center,left:L,right:R}=d
      const dy=y-450
      // Feather the floor contact shadow over the room's own floorboards.
      const shadow=ctx.createLinearGradient(0,520+dy,0,586+dy)
      shadow.addColorStop(0,'rgba(28,12,28,.64)')
      shadow.addColorStop(1,'rgba(28,12,28,0)')
      ctx.fillStyle=shadow
      ctx.fillRect(L,520+dy,R-L,66)
      ctx.fillStyle=night?'#120c2499':'#2a102959'
      ctx.beginPath()
      ctx.ellipse(x,557+dy,49,15,0,0,Math.PI*2)
      ctx.fill()
      ctx.save()
      ctx.beginPath()
      ctx.rect(L,top,R-L,519+dy-top)
      const legs=index===2?[[805,820],[918,953]]:d.slot===1?[[324,372],[496,519]]:[[529,546],[667,708]]
      for(const [start,end] of legs)ctx.rect(start,519+dy,end-start,42)
      // Retain the five spokes and castors without pasting a rectangular
      // floor patch over the light and shadows of the destination room.
      const hub=x+(index===2?0:2)
      ctx.rect(hub-5,516+dy,10,58)
      for(const side of [-1,1]){
        for(const rise of [-7,12]){
          const wheel=hub+side*(rise<0?22:31)
          ctx.rect(wheel-5,(rise<0?539:555)+dy,10,rise<0?10:13)
          ctx.moveTo(hub,(side>0?544:552)+dy)
          const a=side>0?544:552, b=side>0?552:544
          ctx.lineTo(wheel,a+dy+rise)
          ctx.lineTo(wheel,b+dy+rise)
          ctx.lineTo(hub,b+dy)
          ctx.closePath()
        }
      }
      ctx.clip()
      const half=index===1?48:39
      const slices=[[from,L],[center-half,x-half],[center+half,x+half],[to,R]]
      for(let i=0;i<3;i++){
        const [sx,dx]=slices[i], [end,edge]=slices[i+1]
        copy(source,[sx,360,end-sx,216],[dx,360+dy,edge-dx,216])
      }
      if(index===2){
        // A matching sequencer display for the smaller sound workstation.
        copy(room,[510,350,129,68],[835,375,91,56])
      }
      ctx.restore()
      if(index===1&&d.slot===1)copy(room,[311,369,4,138],[321,364,4,146])
    }
    canvas.refresh()
    const plate=()=>scene.add.image(index*W+left,top,key).setOrigin(0)
    sprites.push({image:plate().setDepth(1.5),night})
    for(const {x,y,slot} of desks){
      const image=plate().setCrop(x-left-33,y+12-top,67,104).setDepth(5)
      sprites.push({image,slot,night})
    }
  }
  return (n:number,seated:boolean[])=>{
    for(const {image,slot,night} of sprites)image.setAlpha(night?n:1).setVisible(slot===undefined||seated[slot])
  }
}
