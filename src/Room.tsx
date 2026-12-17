import {monitorSpectrum,type useDeskMusic} from './DeskMusic'
import {addDesks} from './desks'
import {connectRooms,joins} from './connectRooms'
import Phaser from 'phaser'
import {asset} from './asset'
import {Actor} from './employee'
import {rolesFor} from './roles'
import {sheetPath,wardrobe} from './wardrobe'
import {atmosphere,decor,fixtures,phases,weave} from './lighting'
import {useEffect,useRef,useState} from 'react'
import {lanes,localPeriod,schedule,spaces,frame,H,W,type Panel,type View} from './view'

type Link={
  position:(left:number,top:number,scale:number,width:number,height:number)=>void
  music:ReturnType<typeof useDeskMusic>
  onSpace:(space:string)=>void
  view:View
  select:(id:Panel)=>void
  scale:(step:number)=>void
  status:(s:string)=>void
}

const plates=[['day','night'],['loft','loft-night'],['sound','sound-night']]
const seats=[
  [[1059,462],[667,462],[475,462],[1226,462]],
  [[987,455]],
  [[576,481],[1155,481]]
]
class Lodge extends Phaser.Scene {
  constructor(private link:Link){super('lodge')}
  private rooms:ReturnType<Lodge['arrange']>[]=[]
  private glide?:{from:number;ms:number;duration:number}
  private wasDragged=false
  private shadeConnections!:(darkness:number)=>void
  private shade!:Phaser.GameObjects.Rectangle
  private space=-1
  private selected=-1
  private darkness=0
  private wash=0
  private color=0
  private elapsed=0
  private lastZoom=1
  private dx=0
  private dy=0
  private lastX=0
  private lastY=0
  private dragging=false
  private failed=false
  private interval=0
  private now=new Date()

  private occupants=''
  private roster?:View['employees']
  private onDuty?:boolean

  preload(){
    this.load.on('loaderror',()=>{this.failed=true;this.link.status('An office asset failed to load. Refresh to retry.')})
    for(const id of plates.flat())this.load.image(id,asset('/room/'+id+'.png'))
    for(const join of joins)for(const suffix of ['','-night']){
      const id=join+suffix
      this.load.image(id,asset('/room/joins/'+id+'.png'))
    }
    const cast=new Set([...rolesFor('general'),...rolesFor('game')].map(r=>r.name))
    for(const name of cast){
      const {poses,walk,items}=wardrobe(name)
      for(const key of [poses,walk,items])this.load.spritesheet(key,asset(sheetPath(key)),{frameWidth:128,frameHeight:128})
    }
  }
  private arrange(index:number){
    const offset=index*W
    const actors=lanes[index].map((lane,i)=>new Actor(this,lane,i,offset))
    const plate=(id:string)=>this.add.image(offset,0,id).setOrigin(0).setDisplaySize(W,H)
    const background=plates[index].map(plate)
    const layers=seats[index].flatMap(([x,y])=>plates[index].map(key=>plate(key).setCrop(x-33,y,67,104).setDepth(5)))
    const lamps=[...fixtures[index],...lanes[index].map(a=>[a.desk[0],a.desk[1]-36,180])].map(([x,y,d],i)=>
      this.add.image(x+offset,y,'halo').setDisplaySize(d,d).setDepth(8)
        .setTint(i>=fixtures[index].length?0x63acff:0xffa33e).setBlendMode(Phaser.BlendModes.ADD))
    const rug=index===0?weave(this):this.add.image(0,0,'weave').setOrigin(0).setScale(2).setDepth(1)
    const outside=this.add.graphics({x:offset}).setDepth(2)
    const effects=this.add.graphics({x:offset}).setDepth(10)
    return {desks:addDesks(this,index),actors,background,layers,lamps,rug,outside,effects}
  }
  create(){
    if(this.failed)return
    const glow=this.textures.createCanvas('halo',128,128)!
    const ctx=glow.context
    const gradient=ctx.createRadialGradient(64,64,0,64,64,64)
    gradient.addColorStop(0,'#fff');gradient.addColorStop(.38,'rgba(255,255,255,.42)');gradient.addColorStop(1,'rgba(255,255,255,0)')
    ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);glow.refresh()

    this.rooms=spaces.map((_,i)=>this.arrange(i))
    this.shadeConnections=connectRooms(this)
    this.shade=this.add.rectangle(0,0,W*spaces.length,H,0).setOrigin(0).setDepth(7)
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{this.lastX=p.x;this.lastY=p.y;this.dragging=false})
    this.input.on('pointermove',(p:Phaser.Input.Pointer)=>{
      if(p.isDown && (this.dragging||p.getDistance()>5)){
        this.dragging=true;this.wasDragged=true;this.glide=undefined
        this.dx+=(this.lastX-p.x)/this.cameras.main.zoom
        this.dy+=(this.lastY-p.y)/this.cameras.main.zoom
        this.lastX=p.x;this.lastY=p.y
      }
      this.input.setDefaultCursor(this.dragging?'grabbing':this.hit(p)?'pointer':'grab')
    })
    this.input.on('pointerup',(p:Phaser.Input.Pointer)=>{
      const id=this.hit(p)
      if(id&&!this.dragging&&p.getDistance()<=5){
        if(id==='deskMusic')void this.link.music.toggle()
        else this.link.select(id)
      }
      this.dragging=false
    })
    this.input.on('wheel',(_p:unknown,_o:unknown,_x:number,y:number)=>this.link.scale(y>0?-.1:.1))
    this.link.status('')
  }

  private hit(p:Phaser.Input.Pointer):Panel|'deskMusic'|undefined {
    const {x:worldX,y}=this.cameras.main.getWorldPoint(p.x,p.y)
    const room=Math.floor(worldX/W),x=worldX-room*W
    const over=(sprite:Phaser.GameObjects.Image|Phaser.GameObjects.Sprite)=>
      Math.abs(worldX-sprite.x)<Math.max(54,sprite.displayWidth*.24) && y>sprite.y-sprite.displayHeight-40/this.cameras.main.zoom && y<sprite.y+8

    for(const a of this.rooms.flatMap(r=>r.actors)){
      if(a.person && (over(a.sprite)||(a.label.visible&&a.label.getBounds().contains(worldX,y)))){
        const name=a.person.name
        return name==='Rowan'?'Manager':name==='Theo'&&!this.link.view.employees?'Theo':`person:${name}`
      }
    }
    if(this.link.music.enabled&&room===2&&x>=354&&x<=815&&y>=322&&y<=490)return 'deskMusic'
    if(room===0){
      if(x>1585&&y>286&&y<522)return 'Tasks'
      if(x>166&&x<301&&y>144&&y<304)return 'Projects'
      if(x>786&&x<846&&y>272&&y<345)return 'Progress'
    }else if(room===1){
      if(x>1230&&x<1515&&y>148&&y<513)return 'Progress'
      if(x>346&&x<713&&y>150&&y<365)return 'Projects'
      if(x>1214&&x<1547&&y>678&&y<844)return 'Team'
    }
  }

  private populate(v:View,t:number){
    const people=v.employees??[
      {name:'Rowan',role:'Studio Manager',state:'idle',color:0x97edc0},
      {name:'Theo',role:'Programmer',state:v.working?'working':'idle',color:0xffca7a}
    ]
    const wanted=schedule(people)
    this.rooms.forEach(({actors},room)=>actors.forEach((a,i)=>a.assign(wanted[room][i],t)))
  }

  update(time:number,dt:number){
    if(this.failed)return
    const v=this.link.view, index=Math.max(0,spaces.indexOf(v.space??''))
    const changed=index!==this.selected
    this.selected=index
    const fresh=changed&&index!==this.space&&!this.wasDragged
    const first=this.space<0
    if(fresh){
      this.space=index
      if(first||!v.motion){this.dx=index*W;this.glide=undefined}
      else this.glide={from:this.dx,ms:0,duration:Math.min(1260,480+300*Math.abs(index-this.dx/W)*v.zoom)}
    }
    this.interval+=dt
    if(!fresh&&v.performance&&this.interval<32)return
    const frameMs=Math.min(90,this.interval)
    const seconds=v.motion?frameMs/1000:0
    this.interval=0
    this.elapsed+=seconds
    const t=this.elapsed
    const cam=this.cameras.main
    if(this.lastZoom!==v.zoom && v.zoom===1){this.dx=index*W;this.dy=0;this.glide=undefined}
    if(this.glide){
      this.glide.ms+=frameMs
      const pct=v.motion?Math.min(1,this.glide.ms/this.glide.duration):1
      this.dx=this.glide.from+(this.space*W-this.glide.from)*(.5-.5*Math.cos(Math.PI*pct))
      if(pct===1)this.glide=undefined
    }
    this.lastZoom=v.zoom
    const f=frame(cam.width,cam.height,v.zoom,this.dx,this.dy,spaces.length)
    this.dx=f.dx;this.dy=f.dy
    if(this.wasDragged){
      this.wasDragged=false
      const center=Math.round(this.dx/W)
      if(center!==this.space){
        this.space=center
        this.link.onSpace(spaces[center])
      }
    }
    cam.setZoom(f.scale).centerOn(f.x+cam.width/(2*f.scale),f.y+cam.height/(2*f.scale))

    this.link.position(f.x,f.y,f.scale,cam.width,cam.height)
    if(time%1000<dt+30)this.now=new Date()
    const period=v.period==='auto'?localPeriod(this.now.getHours()):v.period??(v.night?'night':'afternoon')
    const {dark,opacity,hue}=phases[period]
    const amount=first||!v.motion?1:Math.min(1,seconds/.28)
    this.darkness+=(dark-this.darkness)*amount
    this.wash+=(opacity-this.wash)*amount
    const tint=Phaser.Display.Color.Interpolate.RGBWithRGB(
      (this.color>>16)&255,(this.color>>8)&255,this.color&255,
      (hue>>16)&255,(hue>>8)&255,hue&255,1,amount
    )
    this.color=Phaser.Display.Color.GetColor(Math.round(tint.r),Math.round(tint.g),Math.round(tint.b))
    const n=this.darkness
    this.shadeConnections(n)
    this.shade.setFillStyle(this.color,this.wash)
    if(first||v.working!==this.onDuty||v.employees!==this.roster){
      this.roster=v.employees
      this.onDuty=v.working
      this.populate(v,t)
    }
    const names:string[]=[]
    this.rooms.forEach(({desks,background,actors,lamps,layers,rug,outside,effects},index)=>{
      background[1].alpha=n

      rug.setVisible((v.level??0)>=2).setPosition(index*W+(index===1?495:645),index===1?712:752).setAlpha(.93).setTint(Phaser.Display.Color.GetColor(255-108*n,246-123*n,233-74*n))
      // Keep the simulation running offscreen, but skip weather and label draws.
      const visible=f.x+cam.width/f.scale>index*W&&f.x<(index+1)*W
      const sky=outside.clear().setVisible(visible), ink=effects.clear()
      actors.forEach(a=>{
        a.step(t,seconds,n,f.scale,v.labels,v.motion,ink)
        if(a.person&&Math.floor(a.sprite.x/W)===this.space)names.push(a.person.name)
      })
      if(!visible)return
      if(index===2&&this.link.music.enabled)monitorSpectrum(sky,v.motion&&this.link.music.playing?this.link.music.spectrum():undefined,this.link.music.playing)
      desks(n,actors.map(a=>a.seated))
      atmosphere(sky,index,t,n,v,this.now)
      decor(sky,index,t,v.level??0,this.now)
      layers.forEach((item,i)=>item.setVisible(actors[Math.floor(i/2)].seated).setAlpha(i%2?n:1))
      lamps.forEach((lamp,i)=>{
        const seat=i-fixtures[index].length
        const on=seat<0||actors[seat].seated
        lamp.setAlpha(on?v.strength*(.16+n*.28+.03*Math.sin(t*2+i)):0)
        if(seat<0||!on)return
        const [x,y]=lanes[index][seat].desk
        for(let line=0;line<5;line++)sky.fillStyle(line%2?0xd493ff:0x66edd2,.78)
          .fillRect(x-46,y-72+line*5,6+((line*11+Math.floor(t*5))%22),2)
      })
    })
    const occupants=spaces[this.space]+' occupants: '+names.join(', ')
    if(this.occupants!==occupants){
      this.occupants=occupants
      this.game.canvas.setAttribute('aria-label',occupants)
    }
  }
}

export default function Room({art,studio,music,view,select,scale,onSpace}:{art?:{pending:number};studio?:{pending:number};music:Link['music'];view:View;select:Link['select'];scale:Link['scale'];onSpace:Link['onSpace']}){
  const parent=useRef<HTMLDivElement>(null)
  const [status,setStatus]=useState('Opening the studio…')
  const artButton=useRef<HTMLButtonElement>(null)
  const musicButton=useRef<HTMLButtonElement>(null),soundButton=useRef<HTMLButtonElement>(null)
  function position(left:number,top:number,zoom:number,width:number,height:number){
    function pin(button:HTMLButtonElement|null,x:number,y:number){
      if(!button)return
      const px=Math.round((2*W+x-left)*zoom),py=Math.round((y-top)*zoom)
      const hidden=px<16||px>width-16||py<16||py>height-16
      if(button.hidden!==hidden)button.hidden=hidden
      if(!hidden){
        const transform='translate('+ (px-21)+'px, '+(py-21)+'px)'
        if(button.style.transform!==transform)button.style.transform=transform
      }
    }
    pin(artButton.current,430-W,286)
    pin(musicButton.current,402,298)
    pin(soundButton.current,576,306)
  }
  const link=useRef<Link>({position,music,view,select,scale,onSpace,status:setStatus})
  Object.assign(link.current,{music,view,select,scale,onSpace})
  useEffect(()=>{
    const game=new Phaser.Game({
      type:Phaser.AUTO,parent:parent.current!,scene:new Lodge(link.current),
      backgroundColor:'#142623',pixelArt:true,roundPixels:true,banner:false,
      audio:{noAudio:true},scale:{mode:Phaser.Scale.RESIZE,width:'100%',height:'100%'}
    })
    return ()=>game.destroy(true)
  },[])
  return <><div className="canvas" ref={parent} aria-label="Connected studio. Drag to pan, use left and right arrows to change rooms, scroll to zoom, or select a person."/>
    {music.enabled&&<button hidden ref={musicButton} className="desk-badge" aria-pressed={music.playing} title={music.playing?'Pause desk music':'Play desk music'} aria-label={music.playing?'Pause desk music':'Play desk music'} onClick={()=>void music.toggle()}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 4h4V3h5v9h-1v1h-3v-1H9v-2h1V9h2V6H9v1H7v6H6v1H3v-1H2v-2h1v-1h2z"/></svg>
    </button>}
    {art&&<button hidden ref={artButton} className="desk-badge sound-inbox" aria-label="Open artwork review" title="Open artwork review" onClick={()=>select('Artwork production')}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path fillRule="evenodd" d="M1 2h14v12H1zm2 2v7h1V9h2V7h2v2h2v2h3V4zm7 1h2v2h-2z"/></svg>
      {art.pending>0&&<b>{art.pending}</b>}
    </button>}
    {studio&&<button hidden ref={soundButton} className="desk-badge sound-inbox" aria-label="Open sound review" title="Open sound review" onClick={()=>select('Audio production')}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 7h2v3H1zm3-3h2v9H4zm3-2h2v12H7zm3 3h2v7h-2zm3 2h2v3h-2z"/></svg>
      {studio.pending>0&&<b>{studio.pending}</b>}
    </button>}
    {status&&<div role="status">{status}</div>}</>
}
