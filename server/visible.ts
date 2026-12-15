import png from 'pngjs'
import jpeg from 'jpeg-js'

export function visible(image:string){
 try{
   const bytes=Buffer.from(image.split(',')[1],'base64')
   const isPNG=image.startsWith('data:image/png;')
   if(isPNG&&bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>16000000)return false
   const {data}=isPNG?png.PNG.sync.read(bytes):jpeg.decode(bytes,{maxResolutionInMP:16,maxMemoryUsageInMB:192})
   let count=0
   const bins=new Set<number>()
   for(let i=0;i<data.length;i+=4){
     if(data[i+3]<16)continue
     count++
     bins.add((data[i]>>3)*1024+(data[i+1]>>3)*32+(data[i+2]>>3))
     if(count>data.length/400&&bins.size>=4)return true
   }
 }catch{}
 return false
}
