import type Phaser from 'phaser'
import type {Period,View} from './view'

type Brush=Phaser.GameObjects.Graphics
export const phases:Record<Period,{dark:number;opacity:number;hue:number}>={
  morning:{dark:.04,opacity:.085,hue:0xffce6d},
  afternoon:{dark:0,opacity:0,hue:0xffce6d},
  sunset:{dark:.19,opacity:.29,hue:0xf46928},
  evening:{dark:.91,opacity:.15,hue:0x6d44b6},
  night:{dark:1,opacity:0,hue:0x261759}
}
export const fixtures=[
  [[584,134,184],[815,134,184],[1088,134,184],[1592,629,180],[391,389,128],[1310,389,128]],
  [[511,124,184],[946,124,184],[1362,124,184],[419,400,162],[1085,372,150],[1633,443,182]],
  [[584,134,184],[815,134,184],[1088,134,184],[1630,738,196],[1308,389,144],[258,137,123],[1431,137,120]]
]

// Glass and foreground silhouettes in room-local pixels, inset just inside
// both the day and night artwork. The bottom edge follows objects on the sill.
const studioGlass=[[380,432],[439,498],[518,574],[581,621],[628,678],[722,773],[780,839],[857,908],[915,967],[1013,1087],[1095,1153],[1175,1238],[1246,1291]]
const loftGlass=[[752,823],[831,885],[894,950],[959,1014],[1023,1077],[1086,1159]]
const studioSill=[[380,394,273],[394,430,260],[430,458,268],[458,492,300],[550,579,307],[579,602,295],[602,628,283],[628,665,293],[665,674,308],[1190,1210,302],[1210,1230,284],[1230,1276,259],[1276,1291,275]]
const sills=[
  [...studioSill,[727,780,298],[797,834,284],[850,872,310],[872,920,300],[920,932,312],[1018,1055,295],[1066,1145,295]],
  [[752,769,276],[769,805,265],[805,816,278],[845,858,290],[858,902,273],[902,920,287],[990,1029,281],[1042,1101,286],[1101,1159,263]],
  [...studioSill,[738,757,275],[773,835,285],[850,865,312],[865,924,302],[942,975,300],[1013,1095,295],[1095,1153,285]]
]
function glass(room:number,x:number,y:number){
  const loft=room===1
  if(y<=(loft?92:86)||y>=(loft?312:321)||Math.abs(y-164)<5)return false
  if(loft){
    if(Math.abs(y-241)<5)return false
    if(x<793-Math.max(0,y-92)*.22||x>1117+(y-92)*.24||x>1110&&y<111)return false
    if(y<135&&Math.abs(x-946)<(y<107?15:41))return false
  }else{
    if(Math.abs(y-246)<5&&(x<681||x>1170))return false
    if(x<437-(y-86)*.33||x>1237+(y-86)*.33)return false
    if(x>1103&&x<1131&&y<106)return false
    if(y<126&&[581,814,1088].some(cx=>Math.abs(cx-x)<(y<98?15:37)))return false
    if(room===2&&x>=715&&x<755&&y>273+(754-x)*.41&&y<294+(754-x)*.41)return false
  }
  return !sills[room].some(([left,right,bottom])=>x>=left&&x<=right&&y>=bottom)
}
function lake(g:Brush,room:number,t:number,n:number,v:View){
  const loft=room===1
  const panes=loft?loftGlass:studioGlass
  const rain=v.weather==='rain', snow=v.weather==='snow'
  const count=v.performance?6:15
  for(const [start,end] of panes){
    if(snow||rain){
      const size=snow?3:2, height=snow?3:7
      g.fillStyle(0xe5f8ff,snow?.92:.7)
      for(let i=0;i<count;i++){
        const x=start+Math.floor((i*41+start*1.2+t*(rain?48:10))%(end-start-size))
        const y=80+Math.floor((i*131+start+t*(rain?318:43))%246)
        if(glass(room,x,y)&&glass(room,x+size,y)&&glass(room,x,y+height)&&glass(room,x+size,y+height))
          g.fillRect(x,y,size,height)
      }
    }else{
      for(let i=0;i<3;i++){
        const x=start+(t*8+start*2+i*53)%(end-start-10)
        const y=109+((start+i*29)%36)
        if(glass(room,x,y-2)&&glass(room,x+10,y+4))
          g.fillStyle(0xe3f8ff,(1-n)*.35).fillRect(x,y,10,4).fillRect(x+3,y-2,4,3)
      }
    }
    for(let i=0;i<count/2;i++){
      const x=start+((i*31+start)%(end-start-6)),y=254+(i*11+start)%27
      if(glass(room,x,y)&&glass(room,x+6,y+2))
        g.fillStyle(0xfff8cf,.72*Math.max(0,Math.sin(t*2+x))).fillRect(x,y,6,2)
    }
  }
  // Wind moving through the back-lit treetops.
  for(const x of loft?[801,824,1098]:[458,529,599,1081,1201]){
    const d=Math.round(2*Math.sin(t*1.5+x)),y=x%2?198:194
    g.fillStyle(0x254842,.36*(1-n)).fillTriangle(x-9,y+32,x+d,y,x+9,y+32)
    g.fillStyle(0x9ed35b,.38*(1-n)).fillRect(x+d,y+8,3,5)
  }
}
function clock(g:Brush,now:Date){
  const minute=now.getMinutes(),hour=now.getHours()%12
  g.fillStyle(0xffdc9b).fillCircle(1463,144,27)
  for(const [angle,len,width] of [[(hour+minute/60)*Math.PI/6,21,4],[minute*Math.PI/30,27,3]]){
    g.lineStyle(width,0x302121).lineBetween(1463,144,1463+Math.sin(angle)*len,144-Math.cos(angle)*len)
  }
  g.fillStyle(0x714331).fillCircle(1463,144,4)
}
function tank(g:Brush,t:number){
  for(let i=0;i<4;i++){
    const wave=t*.42+i*2,x=1538+95*Math.sin(wave),face=Math.sign(Math.cos(wave))
    const y=350+17*i+7*Math.sin(t*2+i)+(x-1540)*.21
    g.fillStyle([0xffbd57,0xa6f8ff,0xff8a61,0x6edaff][i]).fillRect(x-8,y-3,16,7)
      .fillTriangle(x-6*face,y,x-14*face,y-5,x-14*face,y+5)
    g.fillStyle(0x1a3448).fillRect(x+4*face,y-2,2,2)
  }
  for(let i=0;i<14;i++)g.fillStyle(0xacfaff,.65).fillRect(1460+(i*27)%137+Math.sin(t+i)*3,411-(i*77+t*29)%70,3,3)
}
export function atmosphere(g:Brush,room:number,t:number,n:number,v:View,now:Date){
  lake(g,room,t,n,v)
  if(room===0){
    clock(g,now)
    g.fillStyle(0xf09cff,.8).fillRect(205+Math.sin(t*1.9)*16,387+Math.sin(t*3)*7,6,4)
    for(let i=0;i<5;i++)g.fillStyle(0xfff5e8,.52).fillRect(1436+Math.sin(t+i)*6,296-(t*15+i*7)%35,3,5)
  }
  if(room===2)tank(g,t)
  if(!v.performance){
    for(let i=0;i<62;i++){
      g.fillStyle(0xffe9aa,v.strength*(.23+.2*Math.sin(t+i)))
        .fillRect(332+(i*127)%1000+Math.sin(t*.6+i)*13,150+(i*149+t*12)%624,3,3)
    }
    for(let i=0;i<11;i++){
      const x=420+i*84+Math.sin(t+i)*3,y=23+(i*29)%44
      g.fillStyle(0x204127,.85).fillTriangle(x-7,y,x+6,y-6,x-3,y+10)
      g.fillStyle(0x97aa3f,.85).fillTriangle(x-4,y,x+4,y-7,x-2,y+6)
    }
  }
}

export function decor(g:Brush,room:number,t:number,level:number,now:Date){
  if(level<1)return
  const season=Math.floor(((now.getMonth()+1)%12)/3)
  const accent=[0xb0edff,0xffadca,0xffd154,0xf2872f][season]
  for(let i=0;i<11;i++){
    const x=444+i*78,y=30+(i*117)%23
    g.fillStyle(0x4b281e).fillRect(x-4,y,9,10)
    g.fillStyle(accent).fillRect(x-3,y,7,8)
    g.fillStyle(0xfff4cd).fillRect(x-2,y+1,3,3)
  }
  if(level>=3){
    for(let i=0;i<22;i++){
      const x=420+i*40,y=60+Math.abs(Math.sin(i*.4))*19
      g.fillStyle(0xffdc6b,.75+.25*Math.cos(i+t)).fillCircle(x,y,5)
      g.fillStyle(0xff9e31,.15).fillCircle(x,y,13)
    }
  }
}


// Static two-pixel weave. Cache in one canvas texture instead of issuing
// hundreds of graphic primitives for every stitch on each animation frame.
export function weave(scene:Phaser.Scene){
  const rug=scene.textures.createCanvas('weave',224,77)!
  const c=rug.context
  const tile=(x:number,y:number,w:number,h:number,color:string)=>{
    c.fillStyle=color;c.fillRect(x,y,w,h)
  }
  tile(5,3,216,74,'#36171699')
  tile(4,0,216,74,'#563129')
  tile(5,1,214,72,'#b86743')
  tile(11,6,202,62,'#cca16b')
  tile(13,8,198,58,'#36534c')
  tile(15,10,194,54,'#1f4542')
  for(let i=0;i<35;i++){
    for(const x of [i%2,220]){
      tile(x,2+i*2,4,1,'#deaf75')
      tile(x,3+i*2,4,1,'#905340')
    }
  }
  for(let x=8;x<220;x+=7)for(const y of [3,69]){
    tile(x-1,y-1,3,3,'#623d32')
    tile(x,y,1,1,'#e2b77e')
  }
  for(let x=23;x<=201;x+=8)for(const y of [15,58]){
    tile(x-3,y,7,1,'#8c754f');tile(x,y-2,1,5,'#ba9368')
  }
  for(let x=24;x<=200;x+=22){
    const tall=(x-24)%44===0,top=tall?21:28,bottom=48
    const pine=tall?'#dda265':'#8b9a76'
    tile(x-1,top,3,bottom-top+5,pine)
    for(let y=top+2;y<=bottom;y+=2) {
      const w=Math.floor((y-top)*.32)+(y%8<4?0:2)
      tile(x-w,y,1+w*2,2,pine)
    }
    tile(x-6,bottom+4,13,1,'#ae7050')
  }
  // Stable speckle preserves the pixel texture under camera motion.
  for(let i=0;i<2600;i++)tile(5+(i*43)%214,1+((i*i+11*i)%71),1+i%3,1,i%2?'#ffd6972b':'#38101c35')
  for(let y=1;y<74;y+=2)tile(5,y,214,1,'#55201c1c')
  rug.refresh()
  return scene.add.image(0,0,'weave').setOrigin(0).setScale(2).setDepth(1)
}
