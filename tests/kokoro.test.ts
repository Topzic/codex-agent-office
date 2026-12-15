import assert from 'node:assert/strict'
import test from 'node:test'
import {voices,speak,kokoroStatus} from '../server/kokoro.ts'

test('Kokoro lists distinct voices and rejects unsafe input before synthesis',async()=>{
 assert.ok(voices.length>=10)
 assert.equal(new Set(voices).size,voices.length)
 for(const [text,voice] of [['','af_heart'],['a'.repeat(501),'af_heart'],['hi','../../config']]){
   await assert.rejects(speak(text,voice),/listed voice/)
 }
})
test('installed Kokoro emits original local WAV speech for distinct speakers',{skip:!kokoroStatus().installed},async()=>{
 const clips=await Promise.all(['af_heart','am_michael'].map(v=>speak('Ready for review.',v)))
 for(const clip of clips){
   assert.ok(clip.startsWith('data:audio/wav;base64,'))
   const bytes=Buffer.from(clip.split(',')[1],'base64')
   assert.equal(bytes.toString('ascii',0,4),'RIFF')
   assert.equal(bytes.readUInt32LE(40),bytes.length-44)
   assert.ok(bytes.length>24000)
 }
 assert.notEqual(clips[0],clips[1])
})
