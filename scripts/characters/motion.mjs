import {blank,get,put,mix,source,cloth,dye,light,stamp,ramp} from './ink.mjs'

// Angles clockwise from north. Points follow the inside sleeve seam from
// shoulder through wrist with extra points for the thumb of the nearer hand.
const cuts=[
  [
    [[33,50],[46,50],[56,51],[62,48],[71,47],[76,48]],
    [[35,75],[56,76],[62,77],[66,79],[76,79],[80,77]]
  ],null,[
    [[36,62],[47,60],[57,58],[67,57],[73,57],[78,60],[84,60]],
    [[45,75],[64,75],[73,74],[76,74]]
  ],[
    [[36,52],[45,51],[57,50],[62,50],[66,48],[72,48],[77,50],[83,50]],
    [[34,75],[50,74],[59,75],[66,77],[72,77],[78,76]]
  ],[
    [[35,49],[47,46],[58,46],[64,44],[71,44],[78,45],[80,43]],
    [[35,71],[43,70],[58,71],[64,73],[71,72],[77,70],[84,71]]
  ]
]
const broad=[
  [
    [[34,48],[45,47],[54,49],[61,48],[69,45],[84,46]],
    [[35,76],[46,75],[56,76],[63,77],[70,78],[84,78]]
  ],null,[
    [[35,63],[46,63],[53,62],[66,62],[71,62],[77,64],[81,65],[85,66],[87,65]],
    [[45,75],[65,75],[76,74]]
  ],[
    [[38,55],[48,54],[61,53],[70,52],[76,52],[81,55],[85,55],[87,54]],
    [[37,78],[47,77],[60,78],[72,79],[77,78],[84,77]]
  ],[
    [[36,49],[45,47],[53,48],[64,48],[69,45],[87,46]],
    [[36,77],[52,77],[64,78],[69,79],[87,78]]
  ]
]

function seam(points,y){
  for(let i=1;i<points.length;i++){
    const [y0,x0]=points[i-1],[y1,x1]=points[i]
    if(y<=y1)return Math.round(mix(x0,x1,(y-y0)/(y1-y0)))
  }
  return points.at(-1)[1]
}

// Extract sleeve and hand layers once per orientation. Continue the jacket
// behind the upper arms so the seam stays closed throughout the swing.
export function separate(person,frame,view){
  const {slim,jacket}=person,profile=view===2
  const [left,right]=(slim?cuts:broad)[view===1?0:view]
  const arms=[blank(),blank()],body=frame.slice()
  const hem=slim?[76,76,79,79,78][view]:80
  for(let y=left[0][0];y<90;y++){
    const l=seam(left,y),r=seam(right,y)
    const inset=Math.max(0,Math.round((y-56)/6))
    const edgeL=profile?52:left[0][1]+1-inset-(view===3?2:0)
    const edgeR=profile?73:right[0][1]-1+inset+(view===3?1:0)
    for(let x=32;x<=96;x++){
      const p=get(frame,x,y)
      const side=x<=l?0:x>=r?1:-1
      if(side>=0&&y<=(side?right:left).at(-1)[0]){
        if(p)put(arms[side],x,y,p)
        const edge=side?edgeR:edgeL
        let fill=null
        if(x>=edgeL&&x<=edgeR&&y<=hem){
          const material=jacket??(slim?cloth.moss:cloth.ochre)
          const value=Math.min(3,Math.abs(x-edge))+(side?1:0)
          const patch=get(frame,Math.min(70,x+12),y)
          const seamColor=dye(material,y>=hem-1?0:value)
          fill=profile&&patch&&value>=2&&y<hem-1&&y<76?patch:seamColor
        }
        put(body,x,y,fill)
      }
      if(y>hem||y>=44&&(x<edgeL||x>edgeR))put(body,x,y,null)
      else if(y>=45&&y<hem&&x>edgeL&&x<edgeR-1&&!get(body,x,y)){
        put(body,x,y,(jacket??(slim?cloth.moss:cloth.ochre))[1])
      }
    }
  }
  // Keep the knuckles but mask out the coat, which is visible behind the
  // elbows in the profile. The diagonal views have different cuff heights.
  const outline=slim?[
    [[66,42],[71,42],[76,44]],[[66,42],[71,42],[76,44]],
    [[67,51],[70,52],[73,53],[77,54],[82,54],[84,57]],
    [[65,42],[74,43],[81,44],[84,47]],
    [[62,40],[73,39],[79,42]]
  ]:[
    [[65,39],[71,39],[83,40]],[[65,39],[71,39],[83,40]],
    [[64,52],[66,53],[67,55],[70,56],[73,57],[79,58],[85,58],[87,61]],
    [[66,44],[75,46],[85,47],[87,49]],
    [[64,38],[80,37],[87,40]]
  ]
  const border=outline[view]
  for(let y=border[0][0];y<89;y++){
    for(let x=32;x<seam(border,y);x++)put(arms[0],x,y,null)
  }
  if(view===2||view===3){
    // A pixel of reflected shade beneath the rolled cuff defines the wrist.
    for(let y=slim?65:66;y<=left.at(-1)[0];y++){
      const edge=seam(left,y)
      if(get(arms[0],edge,y))put(arms[0],edge,y,'35110f')
    }
  }
  if(profile){
    // On the side rotation the fingers overlap the leg. Draw the free hand
    // on its own layer so no denim follows it out during a long stride.
    const warm=person.skin??ramp('120710 2a0c0d 521d19 833e31 9f543f b5674d c87858 df926c eeaf84 f9c294')
    const wrist=slim?67:66
    arms[0].fill(null,wrist*128)
    stamp(arms[0],slim?50:54,wrist,warm,[
      '0123442','0245653','1357863','.146873','.1468741','.1357841','..1457841','..1356841',
      '...1457841','...1356831','...1357751','...1458873','...14678861','...13567773','...13465663',
      '...12345452','....1323231','....011111'
    ])
    if(!slim)stamp(arms[0],57,wrist+16,warm,['.1355652','.1245542','.1323231','..01111'])
  }
  return {body,arms,hem}
}

// The painted trouser legs are separate from the boots. Their width and
// cuff stitching follow the bent knee even in the shortened passing pose.
export function legs(person,front,back){
  const {slim}=person
  return [front,back].map((img,reverse)=>[0,1].map(side=>{
    const rows=[]
    const original=source(person.base+(reverse?'-north':'-south'))
    const split=slim?(reverse?62:59):63
    const ankle=slim?reverse?(side?110:109):(side?108:104):112
    for(let y=74;y<=ankle;y++){
      const row=[]
      for(let x=side?split+1:43;x<=(side?82:split);x++){
        const pixel=get(img,x,y)
        if(!pixel)continue
        const n=parseInt(get(original,x,y),16)
        if((n>>16)>(n&255)+5)continue
        row.push(pixel)
      }
      if(row.length>=7)rows[y]=row
    }
    for(let y=ankle;y>=74;y--)rows[y]??=rows[y+1]??rows[y-1]
    return {rows,ankle}
  }))
}

// x,y of the boot pivot, then its extents, measured on original rotations.
// The sole rotates around the ball of the foot during toe-off.
function boot(slim,view,side){
  const front=slim?'rowan-south':'theo-south'
  const back=slim?'rowan-north':'theo-north'
  const boots=slim?[
    [back,53,110,47,60,120],
    [back,69,111,64,79,122],
    ['walk0',53,114,45,66,124],
    ['rowan-east',55,113,49,68,124],
    [front,69,109,63,78,124]
  ]:[
    [back,53,113,43,61,120],
    [back,71,113,65,81,120],
    ['theo-east',57,115,50,74,123],
    [front,74,113,66,84,123],
    [front,74,113,66,84,123]
  ]
  const [name,cx,top,left,right,bottom]=boots[view]
  return {img:source(name),cx,top,left,right,bottom,flip:!side&&(view===0||view===4)}
}
function drawBoot(out,boot,x,y,angle,shade){
  const {img,cx,top,left,right,bottom,flip}=boot
  const c=Math.cos(angle),s=Math.sin(angle)
  for(let j=-7;j<=21;j++)for(let i=-20;i<=22;i++){
    const u=Math.round(cx+(i*c+j*s)*(flip?-1:1)),v=Math.round(top+j*c-i*s)
    if(u<left||u>right||v<top||v>bottom)continue
    const p=get(img,u,v)
    if(p)put(out,x+i,y+j,shade(p))
  }
}
// Eight poses spaced equally in travel distance. The supporting foot moves
// back eight source pixels per frame. The free knee leads the heel forward.
const stride=[16,8,0,-8,-16,-12,-2,10]
const knee=[8,7,3,-1,-6,-1,7,11]
const lift=[0,0,0,0,0,4,6,3]
const roll=[-.1,0,0,.05,.18,.36,.22,.05]
const swing=[-13,-10,-3,6,13,12,4,-6]
const bob=[0,2,0,-1]
const sway=[0,1,1,1,0,-1,-1,-1]
const sideward=[0,.72,1,.72,0]
const depth=[-1,-.72,0,.72,1]

function drawLeg(out,person,parts,view,side,step,hipX,down,still){
  const dir=side?1:-1,dx=sideward[view],dy=depth[view]
  const offset=still?dir*3:stride[step]
  const z=offset*dy+dir*dx*(view===1?4:-4)
  const x=hipX+dir*[7,6,1,6,7][view]
  const ankleX=Math.round(64+dir*[7,6,1,6,7][view]+dx*offset-(view===2?3:0))
  const kneeX=Math.round(x+dx*(still?0:knee[step])+(still?0:dir*-1))
  const shoe=boot(person.slim,view,side)
  const angle=still?0:dx*roll[step]
  const floor=person.slim?124:123
  const sole=floor-Math.round(Math.max(0,Math.abs(dy)*16-z)*.29)
  const ankleY=Math.round(sole-(shoe.bottom-shoe.top)-(still?0:lift[step])-angle*8)
  const kneeY=Math.round((person.slim?92:95)+down/2+z*.19-(still?0:lift[step]*.82))
  const {ankle,rows}=parts[view<2?1:0][side]
  const start=(person.slim?72:74)+down
  const behind=side===(view===1?0:1)&&dx>.6
  const shade=p=>behind&&light(p)>36?dye(person.pants??cloth.slate,light(p)/16-.7):p
  for(let y=start;y<=ankleY+2;y++){
    const t=(y-start)/(kneeY-start),v=(y-kneeY)/(ankleY-kneeY)
    const center=Math.round(y<=kneeY?mix(x,kneeX,t):mix(kneeX,ankleX,v))
    const src=y<=kneeY?mix(78,93,t):mix(93,ankle,v)
    const row=rows[Math.round(src)]
    const half=Math.floor(row.length/2)
    for(let i=0;i<row.length;i++)put(out,center+i-half,y,shade(row[i]))
  }
  drawBoot(out,shoe,ankleX,ankleY,angle,p=>behind&&light(p)>52?dye(cloth.umber,light(p)/22):p)
}

function drawArm(out,person,arms,view,side,step,cx,down,still){
  const {slim}=person
  const dx=sideward[view],dy=depth[view],dir=side?1:-1
  const profile=view===2,oblique=view===1
  const arm=arms[profile?0:side]
  const reach=still?0:swing[step]
  const angle=reach*dx*(profile?1.16:1)
  const foreshorten=Math.round(Math.abs(reach)*.19-reach*dy*.26)
  const handX=angle+Math.max(0,reach*dy)*dir*-.28-(profile?2:0)
  const elbowX=angle*.56-1*dx
  const sideShift=oblique?(side?-6:4):profile?(side?6:3):0
  const x0=cx+sideShift,y0=down+(dx&&(oblique?!side:side)?-2:0)
  const shoulder=37,elbow=58,wrist=slim?73:77
  for(let j=33;j<91;j++){
    const y=j+y0
    const bend=mix(0,elbowX,(j-shoulder)/(elbow-shoulder))
    const shift=x0+Math.round(mix(bend,handX,(j-elbow)/(wrist-elbow)))
    const v=Math.round(j+mix(0,foreshorten,(j-shoulder)/(wrist-shoulder)))
    for(let x=34;x<92;x++){
      const p=get(arm,x,v)
      if(p)put(out,x+shift,y,p)
    }
  }
}

export function pose(person,upper,lower,view,frame){
  const out=blank(),still=frame===null
  const {body,arms,hem}=upper
  const down=still?0:bob[frame%4],cx=still?0:Math.round(sway[frame]*Math.abs(depth[view]))
  const near=frame??0,far=(near+4)%8
  const front=view===4||view===0
  const leg=side=>drawLeg(out,person,lower,view,side,side?far:near,64+cx,down,still)
  const arm=side=>drawArm(out,person,arms,view,side,side?far:near,cx,down,still)
  const nearFirst=view===1||front&&stride[near]*depth[view]<0
  leg(nearFirst?0:1)
  leg(nearFirst?1:0)
  // Both legs meet under the coat at the hip.
  const waist=(person.slim?75:77)+down
  for(let y=waist-3;y<=waist+2;y++){
    for(let x=61+cx;x<=67+cx;x++){
      if(!get(out,x,y))put(out,x,y,(person.pants??cloth.slate)[1])
    }
  }
  const nearArm=view===1?1:0
  arm(1-nearArm)
  if(front&&swing[near]*depth[view]<0)arm(0)
  for(let y=0;y<=hem;y++){
    for(let x=30;x<99;x++){
      const narrow=view===1&&y>=29
      const srcX=narrow?Math.round(63+(x-60)*(x<60?1.45:1.04)):x
      const p=get(body,srcX,y)
      if(p)put(out,x+cx,y+down,p)
    }
  }
  if(!front||swing[near]*depth[view]>=0)arm(nearArm)
  if(front&&swing[far]*depth[view]>=0)arm(1)
  // Close any single-pixel gaps in the join between the hip and coat.
  for(let y=waist-3;y<=waist+2;y++){
    for(let x=51+cx;x<77+cx;x++){
      if(!get(out,x,y)&&get(out,x-1,y)&&get(out,x+1,y)){
        put(out,x,y,(person.pants??cloth.slate)[1])
      }
    }
  }
  // Reject stray islands at cut lines. All limbs share one silhouette.
  const pending=[(48+down)*128+64],connected=blank()
  while(pending.length){
    const i=pending.pop()
    if(connected[i]||!out[i])continue
    connected[i]=out[i]
    pending.push(i+1,i-1,i+128,i-128,i+127,i-127,i+129,i-129)
  }
  return connected
}
