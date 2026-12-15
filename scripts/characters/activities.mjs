// The break poses are drawn on the same grid as the southeast standing pose.
// Wrists and finger layers share anchors with the objects. Flip the complete
// frame in Phaser for southwest so lighting, hand placement and shadows agree.
import {blank,get,put,stamp,ramp,cloth,mix,dye} from './ink.mjs'

const warm=ramp('160205 35110f 692c27 833e31 9f543f b5674d c87858 df926c eeaf84 f9c294')
const gold=ramp('120710 44271e 71471e 9b641f c77a1d de9c3d eda03a f6be57 f2ce80 fbf0cf')
const ceramic=ramp('120710 2a171f 46342c 6b5a49 8e8270 b5a58a d6c4a4 e2d0ac f0e1bd fbf0cf')

// Remove just the lower arms, exposing the side seam and jeans behind them.
// Preserve the original hair, jacket, rolled sleeve texture and stance.
function basePose(p,standing,both){
  const out=standing.slice()
  const coat=p.jacket??(p.slim?cloth.moss:cloth.ochre)
  const pants=p.pants??cloth.slate
  for(let y=43;y<89;y++){
    const edge=p.slim?(y<63?51:49):(y<63?54:52)
    const hem=p.slim?78:79
    const side=p.slim?49:51
    for(let x=38;x<=edge+(p.slim?3:5);x++){
      if(x>edge&&y<(p.slim?73:77))continue
      const offset=x-side
      let c=null
      if(offset>=0){
        if(y<hem)c=dye(coat,Math.min(3,offset)-(y>hem-3?1:0))
        else c=dye(pants,Math.min(4,offset)+(y<hem+2?-1:0))
      }
      put(out,x,y,c)
    }
    if(both&&y>=54){
      const far=p.slim?76:77
      for(let x=far;x<90;x++){
        const keep=y<hem&&x===far?coat[1]:null
        put(out,x,y,keep)
      }
    }
  }
  return out
}

// A tapered forearm from elbow to wrist, shaded across the bone. The sleeve
// covers the top of the elbow, the hand covers the last two wrist pixels.
function arm(out,skin,ex,ey,wx,wy,wide,shade=0){
  const dx=wx-ex,dy=wy-ey,len=Math.hypot(dx,dy)
  for(let y=Math.min(ey,wy)-5;y<=Math.max(ey,wy)+5;y++){
    for(let x=Math.min(ex,wx)-5;x<=Math.max(ex,wx)+5;x++){
      const t=Math.min(1,Math.max(0,((x-ex)*dx+(y-ey)*dy)/(len*len)))
      const u=x-ex-t*dx,v=y-ey-t*dy,d=Math.hypot(u,v)
      const r=mix(4.2,2.7,t)+(wide?.55:0)
      if(d>r)continue
      const light=(u*.55-v*.9)/r
      let k=5+light*3+t
      if(d>r-.95)k=light>0?4:1
      else if(d>r-1.8&&light<0)k=3
      if(t<.14)k-=1
      put(out,x,y,dye(skin,k-shade))
    }
  }
}
function sleeve(out,standing,p,ex,ey){
  const ox=p.slim?46:48,oy=p.slim?62:65
  const bottom=ey-1
  for(let y=43;y<=bottom;y++){
    const sy=Math.round(mix(43,oy,(y-43)/(bottom-43)))
    const offset=Math.round(mix(0,ex-ox,(y-43)/(bottom-43)))
    const edge=p.slim?51:53
    for(let x=39;x<=edge;x++){
      const color=get(standing,x,sy)
      if(color)put(out,x+offset,y,color)
    }
  }
}

function steam(img,x,y,phase){
  const wisp=[
    ['..4','...6','....8','....9','...8','..7','..8','...8'],
    ['...5','..6','..7','...8','....8','....9','...9','..8'],
    ['....5','...6','..7','.8','.8','..9','...9','...8'],
    ['...5','....6','....7','...8','..8','..9','..9','...8']
  ]
  stamp(img,x+1,y-11,ceramic,wisp[phase%4])
  stamp(img,x+6,y-8,ceramic,wisp[(phase+2)%4].slice(3))
}

// Hand-thrown stoneware with a rolled ivory rim, visible espresso, crema,
// a glazed pine motif and a handle behind the gripping fingers.
function coffee(out,standing,p,i){
  const skin=p.skin??warm
  const lift=[0,0,0,3,9,15,19,20][i]
  const mx=(p.slim?68:71)+[0,0,0,1,2,1,-1,-2][i]
  const my=(p.slim?45:44)-lift
  const ex=(p.slim?46:48)+[0,0,0,1,3,6,8,9][i],ey=(p.slim?62:64)-Math.round(lift*.57)
  const wx=mx-7,wy=my+10
  sleeve(out,standing,p,ex,ey)
  arm(out,skin,ex+1,ey,wx,wy,!p.slim)
  const cup=blank()
  const glaze=({rowan:cloth.moss,gia:cloth.brick,june:cloth.denim,luca:cloth.moss,
    maya:cloth.ochre,arun:cloth.denim,ben:cloth.plum,remy:cloth.wine})[p.name]??cloth.slate
  const draw=(x,y,c,rows)=>stamp(cup,x+20,y+12,c,rows)
  draw(-6,3,ceramic,[
    '..133342','.1589885','14743331','361....1','271....1','173....1',
    '173....1','173....1','.2643342','.1478753','..123441'
  ])
  draw(0,0,ceramic,[
    '..1222222221','.1578899999751','15765555556892','15555555555792','13567788889872',
    '13567778889981','13567778889981','13567778889971','13567778889971','13567778889971',
    '13567778889971','.346777889982','.145677788961','..1345667651','...12222221'
  ])
  draw(2,2,cloth.umber,['1234445431','2343223354'])
  draw(3,2,gold,['343...65','..8.765'])
  draw(1,10,glaze,['234555667775','123444555661','.1223444432'])
  draw(5,5,glaze,['..5','.455.','34556','.454.','23456','..3'])
  draw(9,6,ceramic,['9','9'])
  const angle=[0,0,0,0,0,0,-.08,-.22][i],c=Math.cos(angle),s=Math.sin(angle)
  for(let y=-5;y<18;y++)for(let x=-8;x<20;x++){
    const pixel=get(cup,20+x*c+y*s,12+y*c-x*s)
    if(pixel)put(out,mx+x,my+y,pixel)
  }
  stamp(out,mx-9,my+5,skin,[
    '....3466','...468875','..357741','.357886','.467553','2467885','245654','1346762','.12331'
  ])
  if(i<6)steam(out,mx,my,i)
}

// The far hand supports the back edge. It stays behind the pages or tablet.
// A separate thumb is painted over the edge after the object is in place.
function support(out,p,x,y){
  const skin=p.skin??warm
  const ex=p.slim?79:80,ey=p.slim?59:61
  arm(out,skin,ex,ey,x,y,!p.slim,1)
  stamp(out,ex-4,ey-6,ceramic,['22234442','34455552','35678883','24566762','12233321'])
  stamp(out,x-3,y-6,skin,['..12421','.234654','1246754','2347653','1347542','1246531','123431','.111'])
}
function grip(out,skin,x,y){
  stamp(out,x,y,skin,['..2431','.367841','2568752','1356531','246873','256741','14561','1232'])
}
const paper=ramp('120710 372f2e 6b5a49 867666 a49782 b5a58a d6c4a4 e2d0ac f0e1bd fbf0cf')
function book(out,standing,p,i){
  const skin=p.skin??warm
  const x=p.slim?55:58,y=p.slim?43:44
  const cover=p.name==='remy'||p.name==='june'?cloth.moss:cloth.brick
  support(out,p,x+29,y+12)
  const draw=(u,v,m,rows)=>stamp(out,x+u,y+v,m,rows)
  // A sewn spine, layered page edges and a ribbon bookmark.
  draw(0,0,cover,[
    '.11111.....................1111',
    '134444444211...........11234551',
    '135666655544211.....12245677661',
    '135555555665543211234566555661',
    '135554444445555434555544444661',
    '.24544444444445323444444444661',
    '.24544444444445323444444444661',
    '.24544444444445323444444444661',
    '.1454444444444532344444444461',
    '.1454444444444532344444444461',
    '..254444444444532344444444461',
    '..254444444444532344444444461',
    '..25444444444453234444444441',
    '..25444444444453234444444441',
    '..23445555444453234444445661',
    '...122333455555323455556531',
    '......1122334454234553211',
    '..........112233234321',
    '..............11111'
  ])
  // The reader sees the text. We only see page edges and the outer boards.
  draw(2,-1,paper,['.1234421','15567888765421','.....45567888752','..........3456652','..............331'])
  draw(16,-1,paper,['.........1221','.....124577761','..1247788654','13578654','2441'])
  draw(6,5,gold,['...6','..474','.35564','...5','..575','.45556','...4'])
  draw(15,16,cloth.brick,['342','353','353','253','2.3'])
  // A turning sheet is hinged at the spine behind both boards. Only the
  // curling upper edge rises into view. Ease into and out of the arc.
  if(i){
    const tip=[0,12,9,5,0,-5,-10,-13][i]
    const lift=[0,1,3,5,6,5,3,1][i]
    for(let u=Math.min(0,tip||-1);u<=Math.max(0,tip||1);u++){
      const a=tip?u/tip:1-Math.abs(u)*.18
      const top=Math.round(2-(lift+2)*a-2*a*(1-a))
      const bottom=2-Math.floor(Math.abs(u)/4)
      for(let v=top;v<=bottom;v++){
        put(out,x+16+u,y+v,paper[v===top?3:v===top+1?9:u===tip?5:i<4?8:7])
      }
    }
  }
  draw(27,8,skin,['..24','.5874','36865','15654','.2342','..11'])
  const ex=p.slim?46:48,ey=p.slim?62:64
  sleeve(out,standing,p,ex,ey)
  arm(out,skin,ex+1,ey,x+5,y+15,!p.slim)
  grip(out,skin,x+3,y+10)
}

function tablet(out,standing,p,i){
  const skin=p.skin??warm
  const x=p.slim?61:64,y=p.slim?42:43
  support(out,p,x+22,y+12)
  const u=[6,8,9,11,13,11,8,6][i],v=[10,9,7,9,8,10,11,12][i]
  const ex=p.slim?47:49,ey=p.slim?61:63
  sleeve(out,standing,p,ex,ey)
  arm(out,skin,ex+1,ey,x+u-9,y+v+3,!p.slim)
  for(let d=0;d<16;d++){
    const k=Math.round(d*.48)
    put(out,x+u-d,y+v-k,ceramic[d>13?5:d===0?1:8])
    put(out,x+u-d,y+v-k+1,cloth.slate[d===0?1:3])
  }
  grip(out,skin,x+u-10,y+v-2)
  // The writing hand and stylus are behind the tablet, on the screen side.
  function pixel(u,v,c){put(out,x+u+Math.floor((16-v)/4),y+v,c)}
  const shell=cloth.slate
  for(let v=0;v<18;v++)for(let u=0;u<24;u++){
    const edge=Math.min(v,17-v,u,23-u)
    if(!edge&&(u===0||u===23)&&(v===0||v===17))continue
    const tone=edge===0?0:edge===1?(v===1||u===22?8:2):u-v>9?6:u-v> -6?5:4
    pixel(u,v,shell[tone])
  }
  // Recessed camera lens, flash and a silver pine inlay.
  for(const [j,row] of ['111','171','111'].entries())
    for(let k=0;k<3;k++)pixel(3+k,3+j,shell[Number(row[k])])
  pixel(7,4,ceramic[8])
  for(const [j,row] of ['..8..','.888.','..8..','.888.','88888','..8..'].entries())
    for(let k=0;k<5;k++)if(row[k]==='8')pixel(10+k,6+j,shell[8])
  stamp(out,x+21,y+9,skin,['..36','.4785','25785','14564','.2432','..11'])
}
export function activities(p,standing){
  const mug=basePose(p,standing,false),hands=basePose(p,standing,true)
  return [coffee,book,tablet].map(paint=>Array.from({length:8},(_,i)=>{
    const img=(paint===coffee?mug:hands).slice()
    paint(img,standing,p,i)
    return img
  }))
}
