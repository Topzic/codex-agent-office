// Source pixels are six-digit RGB strings. Empty cells are transparent.
// All drawing happens on the native grid before Phaser applies room lighting.
import {readFileSync,writeFileSync} from 'node:fs'
import bundle from 'playwright-core/lib/utilsBundle'
const {PNG}=bundle

export const blank=()=>Array(128*128).fill(null)
const sources=new Map()
export function source(key){
  if(!sources.has(key)){
    const {width,height,data}=PNG.sync.read(readFileSync('public/natural/'+key+'.png'))
    if(width!==128||height!==128)throw Error('Unexpected source size '+key)
    sources.set(key,blank().map((_,i)=>data[i*4+3]?data.toString('hex',i*4,i*4+3):null))
  }
  return sources.get(key)
}
export function sheet(name,rows){
  const out=new PNG({width:1024,height:128*rows.length})
  rows.forEach((frames,r)=>frames.forEach((frame,c)=>{
    frame.forEach((pixel,i)=>{
      if(pixel)out.data.writeUInt32BE(parseInt(pixel+'ff',16),4*((128*r+(i>>7))*1024+c*128+(i%128)))
    })
  }))
  writeFileSync('public/characters/'+name+'.png',PNG.sync.write(out,{filterType:0,deflateStrategy:0}))
}
export const get=(img,x,y)=>img[128*Math.round(y)+Math.round(x)]
export function put(img,x,y,color){
  if(x>=0&&x<128&&y>=0&&y<128)img[128*Math.round(y)+Math.round(x)]=color
}
export const mirror=img=>img.map((_,i)=>img[i^127])
export const mix=(a,b,t)=>a+(b-a)*Math.min(1,Math.max(0,t))
export const ramp=s=>s.split(' ')
export function stamp(img,x,y,colors,rows,flip=false){
  rows.forEach((row,j)=>{
    for(let i=0;i<row.length;i++){
      if(row[i]!=='.')put(img,x+(flip?-i:i),y+j,colors[Number(row[i])])
    }
  })
}

export const cloth={
  brick:ramp('08040b 200c15 321216 521d19 712c2b 833e31 a24132 b95832 c87858 d88a68 f9c294'),
  ochre:ramp('08040b 2a171f 44271e 623d1d 7e511d 9b641f b07424 c7872f de9c3d f6be57 f2ce80'),
  moss:ramp('050804 0d120a 1d2415 282f1c 3a4423 495729 5c6c32 657638 8c8f4e beb057 d0bc6c'),
  cream:ramp('120710 382223 4c3f31 6b5a49 8e8270 a49782 c8b79e e2d0ac f0e1bd fbf0cf f8f4df'),
  denim:ramp('06060c 0a0e17 0e1421 192230 243350 2f4c71 405977 606e84 687589 a3a3af d3d3d3'),
  slate:ramp('06060c 0a0e17 0e1421 192230 222e3a 2b3945 3a4d58 4a5c63 587179 6b7f86 a3a3af'),
  wine:ramp('08040b 120710 200c15 321216 571d29 712c2b 7e524f 986364 b2776e be9793 f0e1bd'),
  plum:ramp('08040b 111023 1c1523 2a1f2a 473640 56486a 825369 957288 9f8e9d ac9796 d3d3d3'),
  umber:ramp('08040b 120710 2a171f 44271e 594432 6e513d 87684d 9a704d b68f61 c8a980 e2d0ac')
}
const skins={
  bronze:ramp('160205 2a0c0d 45170e 692c27 833e31 9f543f b5674d c87858 df926c eeaf84'),
  deep:ramp('08040b 1d080a 2a0c0d 38201a 552b21 6d2d27 833e31 a6543d b5674d c98166'),
  honey:ramp('1d080a 35110f 521d19 833e31 9f543f b5674d c87858 d0805d eba276 f9c294')
}
const complexion=new Set(ramp('c55f49 a84032 692c27 833e31 8f4b39 9f543f b5674d c87858 c87951 d0805d df926c eeaf84 f9c294 eba276 ec9680 521d19 712c2b 8b4034 a6543d be6949 d77b50 eb935c f5ab6c b95832 a24132 66201e 832a22 7b2820 9e3e27 f4a557 e3a07b e29977 b2776e'))
export const dye=(palette,index)=>palette[Math.max(0,Math.min(palette.length-1,Math.round(index)))]
export function light(hex){
  const n=parseInt(hex,16)
  return ((n>>16)*3+((n>>8)&255)*6+(n&255))/10
}
// name, cut, jacket, undershirt, skin, trousers, hairstyle
export const cast=[
  ['rowan','rowan'],['theo','theo'],
  ['gia','rowan','brick','cream','honey','slate','bob'],
  ['maya','rowan','ochre','plum','deep',null,'puff'],
  ['june','rowan','denim','cream',null,'umber','pony'],
  ['ada','rowan','cream','moss','bronze',null,'braid'],
  ['luca','theo','moss','cream','honey','umber','cap'],
  ['remy','theo','wine','ochre',null,null,'waves'],
  ['ben','theo','plum','cream','deep','umber','phones'],
  ['arun','theo','denim','cream','bronze',null,'part']
].map(([name,base,jacket,shirt,skin,pants,hair])=>({
  name,base,slim:base==='rowan',jacket:cloth[jacket],shirt:cloth[shirt],
  skin:skins[skin],pants:cloth[pants],hair
}))

// Keep light and shadow planes from the source, using separate ramps for skin,
// outerwear, lining and trousers. Hands cross the coat hem in the typing poses.
export function dress(person,key,view,drop=0){
  const {slim,jacket,shirt,pants,skin}=person,src=source(key)
  if(!jacket)return src.slice()
  return src.map((p,i)=>{
    if(!p)return null
    const x=i%128,y=(i>>7)-drop,lum=light(p)
    const n=parseInt(p,16),r=n>>16,g=(n>>8)&255,b=n&255
    if(y<91&&complexion.has(p)){
      if(skin)return dye(skin,(lum-21)/19)
      return p
    }
    if(y<27)return p
    if(pants&&y>70&&y<114&&b>=r&&g>=r&&lum>10)return dye(pants,(lum-6)/14)
    if(y>80||lum<10)return p
    if(slim){
      if(g>r&&g>b*1.3||r>=127&&g>125&&b<g*.7&&y<73)return dye(jacket,lum/13)
      if(r>g&&g>=b&&g-r>-45&&y<63&&view>1&&x>49&&x<74){
        const stripe=person.name==='gia'&&y>=46&&(y%6<2)
        return dye(stripe?cloth.wine:shirt,lum/27+(stripe?-2:0))
      }
    }else{
      if(view>2&&x>53&&x<76&&y>=36&&y<73&&g>=r&&g>=b-17&&g>24)
        return dye(shirt,lum/11)
      if((r>g&&r>b&&g>=b-2||p==='200c15'||p==='321216')&&y<80){
        const trim=y>=57&&y<=65&&(x<54||x>76)&&b>g*.6
        if(!trim){
          // Woven wool and the sweatshirt have broader shadow planes than flannel.
          if(person.name==='ben'||person.name==='remy'){
            const fold=lum<35?-1:lum>130?1:0
            const plane=(x-61)*.09+Math.max(0,52-y)*.06
            return dye(jacket,2.4+lum/57+fold+plane)
          }
          return dye(jacket,lum/19)
        }
      }
    }
    return p
  })
}
