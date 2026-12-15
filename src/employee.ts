import Phaser from 'phaser'
import {deskWork,destination,figures,route,trip,corridorRoute,W,type Employee,type Point,type Station} from './view'

import {facing,heldItem,itemFrame,typingStart,walkFrame,wardrobe} from './wardrobe'
export class Actor {
  readonly sprite:Phaser.GameObjects.Image
  readonly label:Phaser.GameObjects.Text
  private cast:Phaser.GameObjects.Image
  private contact:Phaser.GameObjects.Ellipse
  private avatar=wardrobe('Rowan')
  private walked=0
  private path:Point[]=[]
  private target:Point=[0,0]
  private foot:Point=[0,0]
  private started=0
  private seatedAt=0
  private restingAt=0
  person?:Employee
  seated=false
  constructor(scene:Phaser.Scene,readonly station:Station,private lane:number,private offset=0){
    this.cast=scene.add.image(0,0,this.avatar.poses,facing.south).setTintFill(0x3c213a).setDepth(3)
    this.contact=scene.add.ellipse(0,0,76,16,0x210f27).setDepth(3)
    this.sprite=scene.add.image(0,0,this.avatar.poses,facing.south).setDepth(6)
    this.label=scene.add.text(0,0,'',{fontFamily:'Arial',fontStyle:'bold',fontSize:'14px',color:'#fff5da',resolution:2}).setOrigin(.5).setDepth(12)
  }
  destroy(){this.cast.destroy();this.contact.destroy();this.sprite.destroy();this.label.destroy()}
  assign(e:Employee|undefined,t:number){
    if(e?.name!==this.person?.name||e?.avatar!==this.person?.avatar){
      this.path=[]
      this.foot=[...this.station.rest]
      this.target=[...this.foot]
      this.sprite.visible=!!e
      if(e)this.avatar=wardrobe(e.avatar??e.name)
      this.walked=0
      this.seated=false
    }
    if(e?.state!==this.person?.state||e?.name!==this.person?.name)this.started=this.restingAt=t
    this.person=e
  }
  private advance(distance:number){
    // Carry unused travel through corners to keep the feet moving at one speed.
    while(this.path.length&&distance>0){
      const [x,y]=this.foot, next=this.path[0]
      const dx=next[0]-x,dy=next[1]-y,length=Math.hypot(dx,dy)
      this.walked+=Math.min(distance,length)
      if(distance<length){
        this.foot=[x+distance*dx/length,y+distance*dy/length]
        return
      }
      this.foot=next
      this.path.shift()
      distance-=length
    }
    if(!this.path.length)this.walked=0
  }
  step(t:number,dt:number,n:number,f:number,labels:boolean,motion:boolean,g:Phaser.GameObjects.Graphics){
    const e=this.person
    if(!e){
      this.sprite.visible=this.label.visible=this.contact.visible=this.cast.visible=false
      return
    }
    const state=e.state, seat=this.station.desk
    const away=(t+this.lane*5)%24>12
    const visit=state==='idle'&&motion?trip(this.offset/W,this.lane,t):undefined
    const to=visit??destination(this.station,state,away)
    if(to[0]!==this.target[0]||to[1]!==this.target[1]){
      const crossing=!!visit||this.target[0]<0||this.target[0]>=W||this.foot[0]<0||this.foot[0]>=W
      this.path=crossing?corridorRoute(this.offset,this.foot,to):route(this.station,this.foot,to)
      this.target=to
    }
    if(!motion){this.path=[];this.foot=[...to]}
    this.advance(dt*(deskWork(state)?198:156))
    const [x,y]=this.foot,next=this.path[0]
    if(next)this.restingAt=t
    const elapsed=t-this.restingAt
    const seated=!!seat&&!this.station.standing&&deskWork(state)&&!next
    if(seated&&!this.seated)this.seatedAt=t
    this.seated=seated
    const s=this.sprite, rowan=this.avatar.rig==='rowan', west=this.lane%2===0
    const celebrating=state==='completed'&&t-this.started<2
    const face=state==='idle'&&away&&(this.lane>1||this.station.visit[0]===448)?facing.north:west?facing.southWest:facing.southEast
    const sitting=!motion?6:Math.floor((t-this.seatedAt)*12)
    if(seated){
      const type=state==='reviewing'||state==='researching' ? .9 : 3.6
      const pose=rowan?(sitting<3?sitting:Math.sin(t*9)>0&&t%5<type?5:4):
        (sitting<6?sitting:Math.sin(t*13)>0&&t%5<type?7:6)
      // Rear chair is an occluding layer. Crop concealed legs to prevent
      // upright typing poses protruding from either side of the pedestal.
      s.setTexture(this.avatar.poses,typingStart+pose).setFlipX(false).setScale(2).setOrigin(.5,118/128)
        .setPosition(seat[0],seat[1]+(rowan?142:108)).setCrop(0,0,128,rowan?73:94).setDepth(4)
    }else{
      const pose=figures[this.avatar.rig]
      const item=next?null:deskWork(state)?'tablet':heldItem(state,this.lane,away,elapsed)
      const frame=next?walkFrame(next[0]-x,next[1]-y,this.walked/pose.scale):item?itemFrame(item,elapsed):face
      const lift=!next&&celebrating?12*Math.abs(Math.sin((t-this.started)*7)):0
      s.setCrop().setTexture(next?this.avatar.walk:item?this.avatar.items:this.avatar.poses,frame)
        .setFlipX(!!item&&(west||this.lane===3)).setOrigin(.5,pose.foot/128)
        .setScale(pose.scale).setDepth(6+y/1000).setPosition(x,y-lift)
    }
    const rgb=Phaser.Display.Color.GetColor
    const accent=e.color
    const channel=(c:number)=>.89+((accent>>c)&255)/2300
    const rim=rgb(255-16*n,246-31*n,222+27*n)
    const shade=rgb((236-66*n)*channel(16),(211-49*n)*channel(8),(206+5*n)*channel(0))
    s.setTint(rim,rim,shade,shade)
    this.contact.setVisible(!seated).setPosition(x,y-6).setAlpha(.25+n*.14)
    this.cast.setVisible(!seated).setTexture(s.texture.key,s.frame.name).setFlipX(s.flipX).setOrigin(.5,s.originY).setPosition(x,y-6)
      .setScale(s.scaleX,-s.scaleY*(.36-.21*n)).setAngle(10).setAlpha(.31-.17*n)
    if(celebrating)for(let j=0;j<12;j++){
      const a=j*Math.PI/6,r=36+((t-this.started)*65+j*26)%94
      g.fillStyle(j%2?0xffd15c:0x96f6b5,.9).fillRect(x+Math.cos(a)*r,y-228+Math.sin(a)*r,6,6)
    }
    const blocked=state==='blocked'
    // Route and effects use local room pixels. Sprites occupy the continuous world.
    s.x+=this.offset;this.contact.x+=this.offset;this.cast.x+=this.offset
    this.label.setVisible(labels||blocked)
    if(!this.label.visible)return
    const title=blocked?'!  '+e.name:state==='idle'||f<1.02?e.name:e.name+' · '+state
    if(this.label.text!==title)this.label.setText(title)
    const u=1/f, px=s.x-this.offset, py=s.y-(seated?(rowan?225:186):s.displayHeight*.96)-26*u, half=(this.label.width/2+18)*u
    g.fillStyle(blocked?0x983b27:0x102420,.96).fillRoundedRect(px-half,py-13*u,half*2,26*u,8*u)
    g.fillTriangle(px-5*u,py+12*u,px+5*u,py+12*u,px,py+17*u)
    g.fillStyle(e.color).fillCircle(px-half+11*u,py,3*u)
    this.label.setPosition(px+this.offset+5*u,py).setScale(u)
  }
}
