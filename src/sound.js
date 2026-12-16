"use strict";
// One acoustic space for the near and far ends. Inputs are short, dry CC0
// recordings. Keep the serve quieter than the groundstroke, even at full pace.
class Stadium {
  constructor(){
    this.volume=.76
    this.voices=true
    this.buffers={}
    this.sources=new Set()
  }
  enable(){
    if(this.ctx){if(this.ctx.state==='suspended')this.ctx.resume();return}
    if(!window.AudioContext)return
    const ctx=this.ctx=new AudioContext({latencyHint:'interactive'})
    const master=this.master=ctx.createGain(),limit=ctx.createDynamicsCompressor()
    limit.threshold.value=-8;limit.knee.value=4;limit.ratio.value=10
    limit.attack.value=.002;limit.release.value=.092
    master.gain.value=this.volume
    master.connect(limit).connect(ctx.destination)
    // The serve has its own, darker mix. Even a maximum-power flat serve
    // uses the gentle drive sample at the same capped level as a tap serve.
    const serveBus=this.serveBus=ctx.createBiquadFilter()
    serveBus.type='highshelf';serveBus.frequency.value=1960;serveBus.gain.value=-4.8
    serveBus.connect(master)
    const echoes=this.echoes=ctx.createGain()
    // Short wall reflections with the highs absorbed by the audience.
    for(const [time,amount,pan] of [[.038,.062,.31],[.063,.085,-.62],[.092,.066,.78],[.14,.037,.27],[.186,.018,-.38]]){
      const delay=ctx.createDelay(),filter=ctx.createBiquadFilter(),gain=ctx.createGain(),side=ctx.createStereoPanner()
      delay.delayTime.value=time;filter.frequency.value=2650
      side.pan.value=pan;gain.gain.value=amount
      echoes.connect(delay).connect(filter).connect(gain).connect(side).connect(master)
    }
    this.ready=Promise.all(Object.entries(courtAudio).map(async([name,bytes])=>{
      const buffer=await ctx.decodeAudioData(Uint8Array.from(atob(bytes),x=>x.charCodeAt(0)).buffer)
      if(name==='stands'){this.ambience(buffer);return}
      let start=0
      if(buffer.duration<1&&name!=='swish'){
        // Skip encoder priming so the transient stays on the simulation tick.
        const pcm=buffer.getChannelData(0)
        let i=0
        while(i<pcm.length&&Math.abs(pcm[i])<.028)i++
        if(i<pcm.length)start=Math.max(0,i/buffer.sampleRate-.003)
      }
      this.buffers[name]={buffer,start}
    }))
    ctx.resume()
  }
  ambience(source){
    // Cross-fade a second of the recording into its start so MP3 padding
    // and the loop seam are inaudible. Give the two stands different phases.
    const ctx=this.ctx,pcm=source.getChannelData(0),rate=source.sampleRate
    const overlap=Math.floor(rate*1.29)
    const n=pcm.length-overlap
    if(n<=overlap)return
    const loop=ctx.createBuffer(1,n,rate),a=loop.getChannelData(0)
    a.set(pcm.subarray(0,n))
    for(let i=0;i<overlap;i++){
      const t=i/overlap*Math.PI/2
      a[i]=pcm[n+i]*Math.cos(t)+a[i]*Math.sin(t)
    }
    const bed=this.bed=ctx.createGain()
    bed.gain.value=0
    bed.gain.setTargetAtTime(.045,ctx.currentTime,.17)
    bed.connect(this.master)
    for(const side of [-1,1]){
      const src=ctx.createBufferSource(),pan=ctx.createStereoPanner()
      src.buffer=loop;src.loop=true;src.playbackRate.value=side<0?.974:1.006
      pan.pan.value=side*.83
      src.connect(pan).connect(bed)
      src.start(0,side<0?2.74:.57)
    }
  }
  setVolume(n){
    this.volume=n
    if(this.master)this.master.gain.setTargetAtTime(n,this.ctx.currentTime,.015)
  }
  pause(value){
    if(!this.ctx)return
    if(value)this.ctx.suspend()
    else this.ctx.resume()
  }
  stop(){
    for(const src of this.sources)src.stop()
    this.sources.clear()
  }
  play(key,vol,x=0,rate=1,delay=0,offset=0,fade=0,bus=this.master){
    const ctx=this.ctx,b=this.buffers[key]
    if(!ctx||!b||this.volume===0)return
    const src=ctx.createBufferSource(),gain=ctx.createGain(),pan=ctx.createStereoPanner()
    const now=ctx.currentTime+delay
    src.buffer=b.buffer;src.playbackRate.value=rate
    gain.gain.setValueAtTime(vol,now)
    if(fade){
      gain.gain.setValueAtTime(vol,now+fade*.51)
      gain.gain.linearRampToValueAtTime(0,now+fade)
    }
    pan.pan.value=V.clamp(x*.119,-.81,.81)
    src.connect(gain).connect(pan).connect(bus)
    if(!fade)pan.connect(this.echoes)
    this.sources.add(src);src.onended=()=>this.sources.delete(src)
    src.start(now,b.start+offset,fade?Math.min(fade*rate,b.buffer.duration):b.buffer.duration)
  }
  event(e,replay=false){
    if(!this.ctx)return
    const far=e.z<0,depth=V.smooth(12,-12,e.z??0)
    const dist=1-.29*depth,delay=.038*depth
    const variation=.961+Math.random()*.077
    const pitch=variation*(replay?.94:1)
    if(this.bed){
      const gain=e.type==='result'?.063:e.type==='ready'?.049:e.type==='toss'?.031:null
      if(gain!==null)this.bed.gain.setTargetAtTime(gain,this.ctx.currentTime,.32)
    }
    switch(e.type){
      case 'swish':{
        const short=['volley','slice','drop'].includes(e.style)
        const power=(short?.26:.73)+e.pace*(short?.22:.44)
        const rate=V.clamp(.099/e.lead,.9,1.32)
        this.play('swish',.072*dist*power,e.x,rate*pitch,delay)
        break
      }
      case 'hit': {
        const serve=e.hits===1
        const soft=/Slice|Drop|Volley|Lob/.test(e.label)
        const pace=V.clamp((e.speed-65)/75)
        if(serve){
          this.play(far?'return':'drive',.52*dist,e.x,pitch*.94,delay,0,0,this.serveBus)
          break
        }
        const gain=dist*(soft?.57:.72+pace*.137)
        const roll=Math.random()
        const accent=soft?(roll<.5?'cut':'block'):e.spin>2000?(roll<.5?'pop':'string'):(roll<.5?'centre':'frame')
        this.play(far?'return':'drive',gain,e.x,pitch*(soft?.857+.12*pace:.972+.049*pace),delay)
        this.play(accent,gain*(.217+.14*pace),e.x,pitch*(soft?.93:1.02),delay+.002)
        // The second microphone carries the lower, more distant court report.
        this.play(roll<.54?'court':'distant',gain*(far?.284:.138),e.x,pitch,delay+.012)
        if(this.voices&&e.effort>0){
          const key='breath'+(e.hits%3+1)
          if(e.id===0){
            const volume=.076+.157*e.effort
            this.play(e.variant,dist*volume,e.x,pitch*(.962+.053*e.effort),delay+.017)
            this.play(key,dist*(.046+.036*pace),e.x,pitch*1.078,delay+.065)
          }else if(e.effort>.51)this.play(key,dist*(.049+.083*pace),e.x,pitch*1.12,delay+.012)
        }
        break
      }
      case 'tap':
        this.play('block',dist*.124,e.x,pitch*.812,delay,0,0,this.serveBus)
        break
      case 'dribble':
        this.play('half',dist*(e.racket?.191:.237),e.x,pitch*(e.racket?.901:.961),delay)
        break
      case 'bounce':{
        const force=V.clamp(e.force/7)
        this.play(force>.74?'bounce':force>.47?'half':'skip',dist*(.27+.34*force),e.x,pitch,delay)
        break
      }
      case 'step':
        this.play('foot'+(1+Math.floor(Math.random()*3)),dist*(.038+.069*V.clamp(e.speed/5)),e.x,pitch,delay);break
      case 'skid':{
        const roll=Math.random()
        const key=roll<.32?'step':roll>.88?'drag':roll>.69?'plant':roll>.48?'grip':'squeak'
        this.play(key,dist*(.055+.042*Math.random()),e.x,pitch*(.8+Math.random()*.219),delay)
        break
      }
      case 'net':this.play('cord',.32,e.x,pitch*.88);break
      case 'result': {
        if(!e.scored)return
        const match=e.stage==='match',big=match||e.stage==='set'||e.hits>=7
        const duration=match?4.3:big?2.95:1.56
        if(big)this.play('roar',match?.37:.265,0,pitch,.09)
        this.play(e.hits%3===2?'applause':'clap',big?.245:e.hits<3?.096:.163,-3.9,pitch,.17,.08,duration)
        this.play('applause',big?.23:.13,4.1,1.042,.26,.48,duration*.87)
      }
    }
  }
}
