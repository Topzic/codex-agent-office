import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import test from 'node:test'
import {rolesFor} from '../src/roles.ts'

// Use the PNG decoder already shipped with the browser test tools.
const {PNG}=createRequire(import.meta.url)('playwright-core/lib/utilsBundle')
function read(path:string):{width:number,height:number,data:Buffer}{
  return PNG.sync.read(readFileSync('public/'+path))
}

test('each employee has a distinct portrait, eight walks and three palette-matched activities',()=>{
  const palette=new Set<number>()
  for(const file of readdirSync('public/natural').filter(f=>f.endsWith('.png'))){
    const {data}=read('natural/'+file)
    for(let i=0;i<data.length;i+=4)if(data[i+3]===255)palette.add(data.readUInt32BE(i))
  }
  const portraits=new Set<string>()
  for(const {name} of rolesFor('game')){
    const steps=new Set<string>()
    for(const type of ['walk','poses','items']){
      const path='characters/'+name.toLowerCase()+'-'+type+'.png'
      const {width,height,data}=read(path)
      const walking=type==='walk'
      assert.deepEqual([width,height],[1024,walking?1024:type==='items'?384:256],path)
      const activities=[new Set<string>(),new Set<string>(),new Set<string>()]
      for(let row=0;row<height/128;row++)for(let col=0;col<8;col++){
        const frame=path+' ['+row+','+col+']'
        const hash=createHash('sha256')
        let count=0,top=128,bottom=-1
        for(let y=0;y<128;y++){
          const start=((row*128+y)*width+col*128)*4
          const line=data.subarray(start,start+128*4)
          hash.update(line)
          // South idle is the head used by the roster.
          if(type==='poses'&&row===0&&col===4&&y===35)portraits.add(hash.copy().digest('hex'))
          for(let i=0;i<line.length;i+=4){
            if(!line[i+3])continue
            if(!palette.has(line.readUInt32BE(i)))assert.fail(frame+' has a blended or off-palette pixel at '+[i/4,y])
            if(i===0||i===line.length-4)assert.fail(frame+' touches a side edge')
            count++
            top=Math.min(top,y)
            bottom=y
          }
        }
        assert.ok(count>=1500,frame+' is blank or incomplete')
        if(walking||type==='items'){
          assert.ok(top>0&&bottom<127&&bottom>=114&&bottom-top+1>=100,frame+' unexpected vertical bounds '+[top,bottom])
        }
        if(type==='items')activities[row].add(hash.digest('hex'))
        if(walking){
          const step=hash.digest('hex')
          assert.ok(!steps.has(step),frame+' repeats a previous walking frame')
          steps.add(step)
        }
      }
      if(type==='items')for(const frames of activities)assert.ok(frames.size>=7,path+' missing activity poses')
    }
  }
  assert.equal(portraits.size,rolesFor('game').length,'Each employee needs a distinct portrait')
})
