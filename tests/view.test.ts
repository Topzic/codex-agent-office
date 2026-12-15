import {test} from 'node:test'
import assert from 'node:assert/strict'
import {frame,W,H} from '../src/view.ts'

test('camera remains within the room when zooming or dragging to an edge',()=>{
 for(const [w,h] of [[390,714],[1280,558],[1440,738],[1920,1080]]){
   for(const zoom of [1,1.5,2]) for(const delta of [-2000,0,2000]){
     const f=frame(w,h,zoom,delta,delta)
     assert.ok(f.x>=0 && f.y>=0)
     assert.ok(f.x+w/f.scale<=W+.01 && f.y+h/f.scale<=H+.01)
   }
 }
})


import {destination,lanes,localPeriod,route,schedule,spaces,homeDesks,corridorRoute,trip,type Employee,type Point} from '../src/view.ts'
import {rolesFor} from '../src/roles.ts'
import {heldItem,itemFrame,walkFrame} from '../src/wardrobe.ts'

test('all five clock periods roll over at local boundaries',()=>{
  assert.deepEqual([0,5,6,10,11,16,17,18,19,20,21,23].map(localPeriod),[
    'night','night','morning','morning','afternoon','afternoon',
    'sunset','sunset','evening','evening','night','night'
  ])
})

test('each employee owns the same computer regardless of job state and roster order',()=>{
 for(const preset of ['general','game'] as const){
   const staff=rolesFor(preset).map(e=>({...e,state:'idle'}))
   for(const state of ['planning','researching','reviewing','working']){
     staff.reverse().forEach(e=>e.state=state)
     const rooms=schedule([...staff,staff[0]])
     assert.deepEqual(rooms.map(r=>r.filter(Boolean).length),preset==='game'?[4,3,3]:[3,1,1])
     assert.equal(new Set(rooms.flat().filter(Boolean)).size,staff.length)
     rooms.forEach((r,i)=>r.forEach((e,j)=>{
       if(!e)return
       assert.equal(e.name,homeDesks[i][j])
       const lane=lanes[i][j]
       assert.deepEqual(destination(lane,e.state,true),[lane.desk[0],lane.aisle])
     }))
   }
 }
})
test('idle trips cross both joins in both directions and can be interrupted for work',()=>{
 const visiting=new Set<string>()
 for(let t=0;t<460;t+=2){
   lanes.forEach((room,index)=>room.forEach((station,lane)=>{
     const visit=trip(index,lane,t)
     if(!visit)return
     visiting.add(homeDesks[index][lane])
     const offset=index*W
     const join=visit[0]>W?W:0
     const path=corridorRoute(offset,station.rest,visit)
     assert.deepEqual(path.at(-1),visit)
     assert.ok(path.some(([x,y])=>Math.abs(x-join)<=50&&y>=640))
     for(const point of path){
       const home=destination(station,'working',true)
       assert.deepEqual(corridorRoute(offset,point,home).at(-1),home)
     }
   }))
 }
 assert.equal(visiting.size,10)
})

test('walking follows all eight compass rows and loops every two steps',()=>{
  const vectors=[[0,-3],[2,-2],[7,0],[4,4],[0,1],[-5,5],[-6,0],[-1,-1]]
  for(const [row,[dx,dy]] of vectors.entries()){
    for(let frame=0;frame<8;frame++){
      assert.equal(walkFrame(dx,dy,frame*8),row*8+frame)
      assert.equal(walkFrame(dx,dy,frame*8+7.99),row*8+frame)
    }
    assert.equal(walkFrame(dx,dy,64),row*8)
  }
})

test('each stop has a held activity and the coffee machine has a short pour',()=>{
  assert.deepEqual([0,1,2,3].map(i=>heldItem('idle',i,false,0)),['coffee',null,'tablet',null])
  assert.deepEqual([0,1,2,3].map(i=>heldItem('idle',i,true,2)),[null,'book',null,'coffee'])
  assert.equal(heldItem('idle',3,true,.9),null)
  assert.equal(heldItem('planning',0,true,1),'book')
  for(const status of ['completed','blocked'])assert.equal(heldItem(status,0,false,5),null)
})

test('a sip returns to rest, the page turns and the stylus loops within its own row',()=>{
  for(const [row,item] of (['coffee','book','tablet'] as const).entries()){
    const loop=Array.from({length:32},(_,i)=>itemFrame(item,i/8))
    assert.deepEqual([...new Set(loop)],Array.from({length:8},(_,i)=>8*row+i))
    assert.equal(itemFrame(item,4),loop[0])
  }
  assert.deepEqual([0,2.5,3,3.5,3.875,4].map(t=>itemFrame('coffee',t)),[0,3,7,6,3,0])
  assert.equal(itemFrame('book',3),8)
})

test('room floor routes use all directions and keep turns and reroutes clear of furniture',()=>{
  // Obstacle rectangles use the floor contact of furniture, including a
  // small clearance for each actor’s footprint. Tablefronts are not aisles.
  const obstacles=[
    [[0,0,1672,535],[345,0,1355,581],[0,639,540,941],[1160,620,1672,941]],
    [[0,0,1672,540],[0,0,387,661],[829,0,1143,576],[1150,622,1672,941]],
    [[0,0,1672,609],[0,0,269,941],[1110,674,1672,941]]
  ]
  assert.equal(lanes.length,spaces.length)
  const directions=new Set<number>()
  for(const [room,stations] of lanes.entries())for(const station of stations){
    const states=['idle','working','researching','planning','blocked','reviewing','completed']
    const goals=states.map(state=>destination(station,state,false))
    goals.push(destination(station,'idle',true))
    function check(start:Point,end:Point,reroute:boolean){
      const path=route(station,start,end)
      assert.deepEqual(path.at(-1),end)
      let [x,y]=start
      for(const [px,py] of path){
        const dx=px-x,dy=py-y
        assert.ok(!dx||!dy||Math.abs(Math.abs(dx)-Math.abs(dy))<1e-6)
        if(reroute&&(dx||dy)){
          directions.add(walkFrame(dx,dy,0)/8)
          for(const goal of goals)check([(x+px)/2,(y+py)/2],goal,false)
        }
        for(const [l,t,r,b] of obstacles[room]){
          assert.ok(Math.max(x,px)<l||Math.min(x,px)>r||Math.max(y,py)<t||Math.min(y,py)>b,
            'Blocked route in '+spaces[room]+' at '+[x,y,px,py])
        }
        x=px;y=py
      }
    }
    for(const start of goals)for(const end of goals)check(start,end,true)
  }
  assert.equal(directions.size,8)
})
