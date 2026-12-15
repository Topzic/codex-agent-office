// Run from Office App with node scripts/characters/build.mjs.
import {mkdirSync} from 'node:fs'
import {cast,dress,mirror,sheet} from './ink.mjs'
import {separate,legs,pose} from './motion.mjs'
import {style} from './hair.mjs'
import {activities} from './activities.mjs'

mkdirSync('public/characters',{recursive:true})
const directions=['north','north','east','south-east','south']
for(const p of cast){
  const sources=directions.map((d,i)=>style(dress(p,p.base+'-'+d,i),p,i))
  const lower=legs(p,sources[4],sources[0])
  const parts=sources.map((img,view)=>separate(p,img,view))
  const walk=parts.map((upper,view)=>
    Array.from({length:8},(_,frame)=>pose(p,upper,lower,view,frame)))
  const idle=sources.slice()
  idle[1]=pose(p,parts[1],lower,1,null)
  // Southwest, west and northwest reuse the eastern angles at the same beat.
  for(const view of [3,2,1]){
    walk.push(walk[view].map(mirror))
    idle.push(mirror(idle[view]))
  }
  const drops=p.slim?[0,0,0,0,1,2,1,0]:[0,2,7,15,18,20,23,24]
  const typing=drops.map((drop,i)=>{
    const poseKey=(p.slim?'rtype':'type')+i
    return style(dress(p,poseKey,0,drop),p,0,drop,i)
  })
  sheet(p.name+'-walk',walk)
  sheet(p.name+'-poses',[idle,typing])
  sheet(p.name+'-items',activities(p,sources[3]))
}
