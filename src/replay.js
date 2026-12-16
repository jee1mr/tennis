"use strict";
// Replays read the recorded match. A paused or scrubbed replay never advances
// the live simulation, runs the AI or re-rolls a bounce.
class Replay {
  constructor(data){
    this.data=data
    this.start=data.frames[0].time
    this.end=data.frames.at(-1).time
    this.time=Math.max(this.start,this.end-6)
    this.speed=.5
    this.paused=false
    this.remainder=0
    this.zoom=true
    this.focus=null
    this.contacts=data.events.filter(e=>e.type==='hit'&&e.time>=this.start&&e.time<=this.end)
  }
  get progress(){return (this.time-this.start)/Math.max(.00001,this.end-this.start)}
  seek(time){
    this.time=V.clamp(time,this.start,this.end)
    this.paused=true
    this.remainder=0
    if(this.focus&&Math.abs(this.time-this.focus.time)>1.1)this.focus=null
  }
  nearest(time=this.time){
    return this.contacts.reduce((prev,e)=>!prev||Math.abs(e.time-time)<Math.abs(prev.time-time)?e:prev,null)
  }
  scrub(time){
    const hit=this.nearest(time)
    const tolerance=V.clamp((this.end-this.start)*.004,.014,.054)
    this.seek(hit&&Math.abs(hit.time-time)<tolerance?hit.time:time)
  }
  frame(direction){
    const seq=this.data.frames
    // A shot can occur between two regular 60 Hz samples. Walk the actual
    // sequence in either direction, including those extra contact samples.
    const next=direction>0?seq.find(f=>f.time>this.time+1e-7):seq.findLast(f=>f.time<this.time-1e-7)
    this.seek(next?.time??(direction>0?this.end:this.start))
  }
  contact(direction){
    const list=this.contacts
    if(!list.length)return
    const e=direction<0?(list.findLast(e=>e.time<this.time-.002)??list.at(-1)):
      (list.find(e=>e.time>this.time+.002)??list[0])
    this.seek(e.time)
    this.focus=e
    this.zoom=true
  }
  toggle(){
    if(this.paused&&this.time>=this.end){this.time=this.start;this.focus=null}
    this.paused=!this.paused
  }
  advance(delta,fire){
    if(this.paused)return
    const old=this.time
    const next=Math.min(this.end,old+this.remainder+delta*this.speed)
    const contact=next-old<.1&&this.contacts.find(e=>e.time>old&&e.time<=next)
    this.time=contact?contact.time:next
    this.remainder=next-this.time
    for(const e of this.data.events)if(e.time>old&&e.time<=this.time)fire(e)
    if(this.time>=this.end)this.paused=true
  }
  sample(){
    const seq=this.data.frames
    let lo=0,hi=seq.length-1
    while(hi-lo>1){const m=(lo+hi)>>1;if(seq[m].time<=this.time)lo=m;else hi=m}
    const a=seq[lo],b=seq[hi]
    if(a.time===this.time)return a
    if(b.time===this.time)return b
    const u=V.clamp((this.time-a.time)/(b.time-a.time))
    const players=(u<.5?a:b).players.map((p,i)=>{
      const result={...p}
      for(const k of ['x','z','vx','vz','cycle'])result[k]=V.mix(a.players[i][k],b.players[i][k],u)
      result.feet=a.players[i].feet.map((foot,j)=>{
        const next=b.players[i].feet[j],f={...foot}
        for(const k of ['x','z','lift'])f[k]=V.mix(foot[k],next[k],u)
        f.dir=V.unit(V.blend(foot.dir,next.dir,u))
        return f
      })
      const l=a.players[i].joints,r=b.players[i].joints
      const joints=result.joints={time:this.time,stroke:result.stroke}
      for(const k of ['axis','normal'])joints[k]=V.unit(V.blend(l[k],r[k],u))
      for(const k of ['elbows','knees'])joints[k]=l[k].map((v,j)=>V.blend(v,r[k][j],u))
      return result
    })
    return {...a,time:this.time,players,ball:V.blend(a.ball,b.ball,u)}
  }
  view(s){
    if(!this.zoom)return {}
    const [x,y]=V.project(s.ball)
    const follow=Scene.view(V.mix(836,x,.79),V.mix(470,y,.72),1.53)
    if(!this.focus)return {camera:follow}
    // A jump to impact frames the whole stroke. Ease back to the ball
    // after the follow-through, including when scrubbing in reverse.
    const e=this.focus,p=s.players[e.i],high=e.label==='Smash'||/serve/i.test(e.label)
    const [u,v,k]=V.project([p.x,high?1.42:1.18,p.z])
    const t=V.smooth(.5,1.04,Math.abs(this.time-e.time))
    const close=Scene.view(u,v,Math.min(3.65,(high?216:257)/k))
    return {camera:V.blend(close,follow,t)}
  }
}
