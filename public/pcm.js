class PCM extends AudioWorkletProcessor {
  samples=new Int16Array(1600)
  index=0
  process(inputs){
    for(const value of inputs[0]?.[0]??[]){
      this.samples[this.index++]=Math.round(Math.max(-1,Math.min(1,value))*32767)
      if(this.index===this.samples.length){
        this.port.postMessage(this.samples)
        this.index=0
      }
    }
    return true
  }
}
registerProcessor('pine-pcm',PCM)
