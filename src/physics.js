"use strict";
// 240 Hz hard-court ball. The aiming solver never writes the landing position.
// It estimates a launch velocity, then the same integrator runs to the second bounce.
const Flight = (() => {
  const {add,sub,mad,mul,unit,mag,dot,cross,blend,clamp,mix}=V
  const BASE=11.885, BOX=6.4, WIDTH=4.115, R=.0335, MASS=.0577
  const AIR=1.2*Math.PI*R*R/(2*MASS), DRAG=AIR*.53, HZ=240
  const netHeight=x=>.914+.156*Math.min(1,(x/5.03)**2)
  const rpm=Math.PI/30,spinDrag=.034
  function acceleration(v,omega){
    const speed=mag(v)
    const liftAxis=cross(omega,v)
    const ratio=R*mag(liftAxis)/Math.max(1,speed*speed)
    const lift=.405*(1-Math.exp(-2.18*ratio))
    const f=mad(mul(v,-DRAG*speed),unit(liftAxis),speed*speed*AIR*lift)
    f[1]-=9.81
    return f
  }
  function step(p,v,w,h){
    const vh=mad(v,acceleration(v,w),h*.5)
    return [mad(p,vh,h),mad(v,acceleration(vh,w),h),mul(w,1-spinDrag*h)]
  }
  function rebound(v,w){
    // Impulse at the bottom of a hollow felt ball. Friction acts against
    // the contact patch's slip, including the velocity due to spin.
    const slip=[v[0]+R*w[2],0,v[2]-R*w[0]]
    const e=clamp(.818-.0078*Math.abs(v[1]),.685,.815)
    const normal=-(1+e)*v[1], inertia=.59
    const tangential=Math.min(.55*normal,mag(slip)*inertia/(1+inertia)*1.135)
    const impulse=mul(unit(slip,[0,0,0]),-tangential)
    return [[v[0]+impulse[0],-v[1]*e,v[2]+impulse[2]],
      [w[0]-impulse[2]/(inertia*R),w[1]*.94,w[2]+impulse[0]/(inertia*R)]]
  }
  // Store each change of rotation axis at the exact impulse time. Sampling
  // orientation analytically avoids aliasing at 3000+ rpm in a 60 Hz replay.
  function attitude(track,time){
    const {axes,spin,at}=track.findLast(s=>time>=s.at)??track[0]
    const rate=mag(spin),elapsed=Math.max(0,time-at)
    const axis=unit(spin),angle=-Math.expm1(-spinDrag*elapsed)*rate/spinDrag
    return {axes:axes.map(v=>V.rotate(v,axis,angle)),rate:rate*Math.exp(-spinDrag*elapsed)}
  }
  function rotation(time,flight=null,prior=null){
    const initial=prior?attitude(prior,time).axes:[[1,0,0],[0,1,0],[0,0,1]]
    const track=[{at:time,axes:initial,spin:flight?.omega??[2.1,-1.2,.76]}]
    if(!flight)return track
    const events=flight.net?.spin?[flight.net,...flight.bounces]:flight.bounces
    for(const e of events){
      const at=time+e.t
      track.push({at,axes:attitude(track,at).axes,spin:e.spin})
    }
    return track
  }
  // Capture the seam's orientation in the palm at each catch. While held
  // the reference is fixed there. Estimate the small residual rotation
  // at release from the change in the three axes over the last tick.
  function inPalm(time,prior,rig){
    const {x,y,z}=rig.toss
    const frame=[x,y,z].map(v=>v.map((q,i)=>q*rig.mirror[i]))
    const last=prior[0]
    const seat=last.seat??attitude(prior,time).axes.map(v=>frame.map(u=>dot(u,v)))
    const axes=seat.map(([a,b,c])=>mad(mad(mul(frame[0],a),frame[1],b),frame[2],c))
    let spin=[0,0,0]
    if(last.seat&&time>last.at){
      for(let i=0;i<3;i++)spin=add(spin,cross(last.axes[i],axes[i]))
      spin=mul(spin,.5/(time-last.at))
    }
    return [{at:time,axes,spin,seat}]
  }
  function letGo(prior){
    const {at,axes,spin}=prior[0]
    return [{at,axes,spin:mul(spin,Math.min(1,2.4/Math.max(.001,mag(spin))))}]
  }
  function launch(origin,destination,speed,spin,sidespin,tilt=0,hang=0){
    const d=sub(destination,origin),length=Math.hypot(d[0],d[2])
    const u=unit([d[0],0,d[2]])
    const w=mul([spin*u[2]+tilt*u[0],sidespin,-spin*u[0]+tilt*u[2]],rpm)
    const travel=hang||Math.expm1(DRAG*length)/(DRAG*speed)
    const dt=travel/40
    let velocity=mad(mul(u,speed),[0,1,0],d[1]/travel+4.905*travel)
    // Shoot a coarse trial and compensate for drag and Magnus drift in 3D.
    for(let j=0;j<5;j++){
      let p=origin,v=velocity,s=w
      for(let k=0;k<40;k++)[p,v,s]=step(p,v,s,dt)
      const err=sub(destination,p)
      if(mag(err)<.001)break
      velocity=mad(velocity,err,(1+DRAG*length*.76)/travel)
    }
    return {velocity,omega:w}
  }
  // Estimate a flight time from the fraction of the trajectory at the net.
  // Drag shifts that fraction forward. A cut shot needs extra time to allow
  // for lift. The numerical flight still determines actual tape clearance.
  function dropTime(origin,goal,clearance,spin){
    const z=Math.abs(origin[2]),d=z+Math.abs(goal[2])
    const length=Math.hypot(goal[0]-origin[0],d)
    const ratio=clamp(z/d,.03,.97)
    const t=Math.expm1(DRAG*length*ratio)/Math.expm1(DRAG*length)
    const net=netHeight(mix(origin[0],goal[0],ratio))+R
    const rise=net+clearance-mix(origin[1],R,t)
    const lift=.00154*length*length*clamp(-spin/2800,.48,1.1)
    return clamp(Math.sqrt(Math.max(0,rise/(4.905*t*(1-t))+lift)),Math.max(.445,length*.061),1.65)
  }
  function inside(p,serve,dir){
    const z=p[2]*dir,x=p[0],margin=.017
    // A small contact patch touching any part of a line is good.
    return z>0&&z<=(serve?BOX:BASE)+margin&&Math.abs(x)<=WIDTH+margin&&
      (!serve||x*serve>=-.025-margin)
  }
  function trace(origin,velocity,omega,serve=0){
    let p=origin,v=velocity,w=omega
    const dt=1/HZ, dir=Math.sign(v[2]),frames=[p],bounces=[]
    let net=null,dead=null
    for(let i=1;i<=HZ*6;i++){
      let [q,vel,spin]=step(p,v,w,dt)
      if(!net&&!dead&&q[2]*dir>=0&&p[2]*dir<=0){
        const a=p[2]/(p[2]-q[2]),hit=blend(p,q,a),height=netHeight(hit[0])
        const touching=Math.abs(hit[0])<6.41&&hit[1]-R<=height
        const clip=touching&&hit[1]>height-.003
        net={t:(i-1+a)*dt,p:hit,touching,clip,height}
        if(clip){
          // A ball that just brushes the tape keeps most of its downward
          // speed. A thicker contact loses pace and can tumble over short.
          const grazing=clamp((hit[1]-height+.003)/(R+.003))
          const y=vel[1]
          vel=mul(vel,.24+.76*grazing**1.2)
          vel[1]=mix(.42+.06*Math.abs(y),y,grazing**.78)
          spin=mul(spin,.56+.44*grazing)
          q=mad(hit,vel,(1-a)*dt)
        }else if(touching){
          dead='Net'
          vel=[vel[0]*.21,Math.min(.49,vel[1]*.18),-vel[2]*.046]
          q=mad(hit,vel,(1-a)*dt);spin=mul(spin,.12)
        }
        if(touching)net.spin=spin
      }
      if(q[1]<R&&vel[1]<0){
        const a=clamp((p[1]-R)/(p[1]-q[1]))
        const point=blend(p,q,a)
        point[1]=R
        const incoming=blend(v,vel,a)
        const [out,newSpin]=rebound(incoming,spin)
        if(!bounces.length&&!dead){
          if(!inside(point,serve,dir))dead='Out'
          else if(serve&&net?.clip)dead='Let'
        }
        bounces.push({t:(i-1+a)*dt,p:point,incoming,out,spin:newSpin})
        ;[q,vel,spin]=step(point,out,newSpin,(1-a)*dt)
      }
      p=q;v=vel;w=spin
      frames.push(p)
      if(bounces.length>=2||Math.abs(p[2])>19||Math.abs(p[0])>12)break
    }
    const end=(frames.length-1)/HZ
    function sample(t){
      const a=clamp(t*HZ,0,frames.length-1)
      const i=Math.floor(a)
      return blend(frames[i],frames[Math.min(i+1,frames.length-1)],a-i)
    }
    function state(t){
      const last=bounces.findLast(b=>b.t<=t)||(net?.touching&&net.t<=t?net:null)
      const spin=mul(last?.spin??omega,Math.exp(-spinDrag*(t-(last?.t??0))))
      let v
      if(t<=0)v=velocity
      else if(last?.out&&t-last.t<dt)v=last.out
      else v=mul(sub(sample(t),sample(t-dt)),HZ)
      return {v,spin}
    }
    return {origin,velocity,omega,serve,speed:mag(velocity),net,bounces,dead,end,sample,state}
  }
  function shot(origin,options){
    const {x,z,speed,spin=0,curve=0,tilt=0,hang=0,serve=0,bias=0,angle=0}=options
    const {velocity,omega}=launch(origin,[x,R,z],speed,spin,curve,tilt,hang)
    velocity[1]+=bias
    velocity[0]+=angle
    const flight=trace(origin,velocity,omega,serve)
    flight.spin=spin
    return flight
  }
  return {BASE,BOX,WIDTH,R,HZ,netHeight,launch,trace,shot,dropTime,inside,rebound,rotation,attitude,inPalm,letGo}
})()
