"use strict";
// Interception, ball selection and racket control. None of these functions
// award a point. A shot has to clear the tape and actually land on the court.
const Play = (() => {
  const {mix,clamp,smooth,sub,mag}=V
  const levels=[
    {speed:4.77,react:.223,power:.916,error:.55,net:.17,attack:.36},
    {speed:5.82,react:.164,power:1.02,error:.404,net:.31,attack:.66},
    {speed:6.48,react:.125,power:1.069,error:.282,net:.43,attack:.85}
  ]
  const home=[12.82,12.15]
  const courtLimit=14.64
  const acc=22
  function capacity(seconds,v,max){
    const t=Math.max(0,seconds)
    const reach=clamp((max-v)/acc,0,t)
    return v*reach+acc*reach*reach*.5+max*(t-reach)
  }
  function profile(actor,level,manual){
    const fatigue=1-actor.load*.095
    if(manual)return {speed:6.22*fatigue,react:.144,power:1,error:.30,net:0}
    const skill=levels[level]
    return {...skill,speed:skill.speed*fatigue,react:skill.react+.03*actor.load}
  }
  // Find a reachable ball in space and time, not just its X at the baseline.
  // A high lob can be smashed before the bounce. Serves must bounce first.
  function intercept(f,actor,pro,elapsed=0,wing=0){
    // Players are still decelerating through the split step. Forecast the
    // position and remaining momentum at the first tick they can change course.
    const p={...actor}
    for(let n=1;elapsed+n/120<pro.react-1e-8&&(p.vx||p.vz);n++){
      advance(p,1/120,[p.x,p.z],0)
    }
    const react=Math.max(elapsed,pro.react)
    const bounce=f.bounces[0]
    const sign=p.end, across=Rig.basis(p)[0], start=sign*p.z
    const goingIn=p.rush||start<8.4
    const desired=pro.steer?start:p.rush?3.65:home[p.id]
    let best=null
    const first=Math.max(elapsed+.18,f.serve?(bounce?.t??f.end)+.08:(f.net?.t??f.end)+.02)
    const last=Math.min(f.end-.008,(bounce?.t??f.end)+1.08)
    for(let tick=Math.ceil(first*120);tick<=last*120;tick++){
      const time=tick/120
      const q=f.sample(time),d=q[2]*sign,h=q[1]
      const before=!bounce||time<bounce.t
      if(d<.42||d>courtLimit-.05||h<.26)continue
      if(before&&!goingIn&&!(h>1.95&&d>7))continue
      const overhead=before&&h>2.22
      if(h>(overhead?2.92:before?2.22:1.72))continue
      const z=sign*clamp(d+(overhead?.34:before?.54:.46),1.32,courtLimit)
      const front=before?overhead?'smash':'volley':null
      for(const side of overhead?[1]:[1,-1]){
        // Step closer to a shoe-top pickup or a high backhand. A shoulder
        // volley has a shorter lateral reach than a waist-high drive.
        const adjustment=.16*smooth(.76,.26,h)+.23*smooth(1.55,2.22,h)
        const reach=overhead?.22:before?(side>0?1.018:.86)-adjustment:
          side>0?1.043:(p.id===0?.84:.91)-.136*smooth(.56,.26,h)
        const x=q[0]-across*side*reach
        if(Math.abs(x)>5.74||Math.abs(q[0])>6.45)continue
        const dx=x-p.x,dz=z-p.z,dist=Math.hypot(dx,dz)
        const speed=(dx*p.vx+dz*p.vz)/Math.max(dist,.01)
        const budget=capacity(time-react,speed,pro.speed)
        const delay=budget-dist
        const root=Math.abs(z)
        const target=overhead?2.56:before?1.14:p.id===0?1.02:.889
        const badContact=Math.abs(target-h)
        const chase=clamp(1-delay/1.6)
        // Prefer forehands when equally balanced. Avoid changing direction
        // through the ball or taking a defensive half-volley without cause.
        const drillPenalty=wing&&side!==wing&&!front?3.8:0
        const preference=pro.steer?dist*.55:pro.training?dist*.15:dist*.065+(side<0?p.id===0?.19:.06:0)
        const cost=drillPenalty+Math.max(0,-delay)*7+chase*.78+badContact*1.5+
          Math.abs(desired-root)*.24+time*.19+preference+
          (before?(overhead?-.87:goingIn?-.38:.3):0)+(!before&&time-bounce.t<.137?.34:0)
        if(!best||cost<best.cost)best={x,z,side,time,point:q,front,delay,cost,dist,chase}
      }
    }
    return best
  }
  function advance(p,dt,goal,max,seconds=0){
    const dx=goal[0]-p.x,dz=goal[1]-p.z,dist=Math.hypot(dx,dz)
    const stop=Math.sqrt(Math.max(0,2*acc*dist))
    const pace=seconds>.19?dist/Math.max(.07,seconds-.185):max
    const speed=Math.min(max,stop,pace,dist*18)
    const scale=speed/Math.max(dist,.000001)
    const ux=dx*scale-p.vx,uz=dz*scale-p.vz
    const a=Math.min(1,dt*acc/Math.max(.00001,Math.hypot(ux,uz)))
    p.vx+=a*ux;p.vz+=a*uz
    p.x+=p.vx*dt;p.z+=p.vz*dt
    const v=Math.hypot(p.vx,p.vz)
    p.cycle+=v*dt/mix(1.46,2.38,smooth(1.8,4.35,v))
    p.load=clamp(p.load+(v*v*.00134-.0026)*dt)
  }
  // Recover onto the bisector of the opponent's reachable angles.
  function recover(p,q){
    const z=p.rush?3.42:home[p.id], blend=p.rush?.48:.12
    return [clamp(q[0]*blend,-2.42,2.42),z*p.end]
  }
  function decide(p,other,pro,plan,rally,rng,practice,wing=0){
    const {front,point,side,chase}=plan
    const open=other.x>.36?-1:other.x<-.36?1:(rng()>.5?1:-1)
    const cross=point[0]<0?1:-1
    const pressured=chase>.72||point[1]<.48
    const short=Math.abs(point[2])<9.9
    const central=Math.abs(point[0])<1.54
    const balanced=chase<.39&&point[1]>.62&&rally>1
    // Patience runs out. The longer the rally, the more readily a player
    // pulls the trigger, and a receiver dragged wide leaves the open court.
    const grind=smooth(3,13,rally)
    const stretched=Math.abs(other.x)>1.75&&rally>1
    const attack=!pressured&&(short||stretched&&rng()<.42+.45*pro.attack||
      balanced&&rng()<pro.attack*(central?1.29:.62)*(1+1.8*grind))
    const net=Math.abs(other.z)<7.1
    const lane=rng()<.69?open:rng()<.62?cross:-open
    let style=front||'flat',aim=lane*mix(.50+.22*grind,.967,rng()),rush=!!front
    if(practice){
      style=front||(rng()<.72?'top':'flat')
      // Feed the requested side relative to the receiver's dominant arm.
      // Keep the bounce far enough in from the sideline for a full swing.
      const target=wing?Rig.basis(other)[0]*wing*mix(.41,.595,rng()):(rng()-.5)*.96
      return {aim:target,style,rush:false,quality:.97,pace:wing?.19:.27}
    }
    if(!front){
      if(net&&rng()<.47)style='lob'
      else if(net)style=point[1]>.83?'flat':'top'
      else if(Math.abs(other.z)>12.4&&point[1]>.61&&!pressured&&rally>2&&rng()<(attack?.16:.094))style='drop'
      else if(attack)style=point[1]>.81&&(p.id===1||rng()<.75)?'flat':'top'
      else if(pressured)style=point[1]<.68||side<0?'slice':'top'
      else if(p.id===0)style=rng()<.83?'top':'flat'
      else if(side<0&&rng()<.45)style='slice'
      else style=point[1]>.77&&rng()<.65?'flat':'top'
      if(!pressured&&(attack||rng()<.14)&&!net&&rally>=2)rush=rng()<(attack?pro.net+(short?.38:.12):pro.net)
      if(attack)aim=open*mix(.784,.945,rng())
    }
    if(style==='drop')aim=lane*.62
    if(net&&style!=='lob')aim=open*mix(.77,.94,rng())
    if(pressured&&!front&&style!=='lob'){
      aim=(rng()<.68?cross:-cross)*mix(.42,.85,rng())
      if(rng()<.25)style='top'
    }
    if(front)aim=open*mix(.66,.925,rng())
    if(p.id===0&&side>0&&!attack&&!pressured&&!net&&!front&&rng()<.30)aim=.73
    const quality=clamp(.99-pro.error*rng()*.42-chase*.245-p.load*.09,.37,1)
    const pace=clamp((attack?.86:pressured?.32:.52+.14*grind)+rng()*(attack?.15:.35))
    return {aim,style,rush,quality,pace}
  }
  function targetServe(server,box,aim,second){
    return [box*clamp(2.02+box*aim*(second?1.37:1.75),.22,3.88),0,-server.end*(second?5.53:5.83)]
  }
  function serve(p,pro,box,intent,second,rnd){
    const {aim,style,pace,quality}=intent
    const kick=style==='kick'||(second&&style!=='slice')
    const slice=style==='slice'
    const [x,,z]=targetServe(p,box,aim,second)
    const hand=p.id===0?-1:1
    const speed=((kick?35.8:slice?38.8:43.1)+pace*(kick?7:10.8)+(p.id?1.1:-.46))*(.65+.35*pro.power)
    const scatter=(.22+(1-quality)*.96+.27*pace)*(.84+pro.error*.51)*(intent.safe?.54:1)
    return Flight.shot(p.stroke.point,{x:x+rnd()*scatter,z:z+rnd()*scatter*(second?.9:1.34),
      speed,spin:kick?3180:slice?970:840,curve:hand*(kick?650:slice?2330:1210),
      tilt:hand*(kick?1620:290),serve:box,bias:rnd()*scatter*.63})
  }
  function target(p,style,aim,pace){
    const deep=Math.abs(p.z)
    const depth={drop:1.867+.039*deep+.139*pace,lob:10.44,volley:7.95,smash:7.37,
      slice:7.64+pace*1.55,flat:7.34+pace*3.19,top:7.6+pace*2.56-.58*aim*aim}[style]
    return [aim*(style==='drop'?3.42:3.836),0,-p.end*depth]
  }
  // Turn the strings towards the expected change in ball velocity. The
  // tangential part of the impulse comes from brushing up or slicing down.
  // This estimate is available during preparation, before hit variation.
  function face(p,stroke,aim,incoming,box=0,second=false){
    const q=stroke.point,style=stroke.touch?'drop':stroke.style
    const pace=stroke.pace??.65
    const goal=box?targetServe(p,box,aim,second):target(p,style,aim,pace)
    const d=sub(goal,q),length=Math.hypot(d[0],d[2])
    const duration={lob:1.86+.18*pace,drop:.69+.049*Math.abs(q[2])}[style]
    const speed=duration?length*1.12/duration:
      {serve:45,smash:34,top:25+8*pace,flat:26+10*pace,slice:22,volley:19}[style]
    const flight=duration||length*1.2/speed
    const path={serve:-.038,smash:-.043,top:-.161,flat:-.081,
      slice:.124,drop:.194,volley:.082,lob:.041}[style]
    const v=[d[0]*speed/length,4.905*flight-q[1]/flight,d[2]*speed/length]
    const impulse=V.unit(sub(v,incoming))
    const local=Rig.basis(p)
    return V.unit([impulse[0]*local[0],impulse[1]+path,impulse[2]*local[2]])
  }
  // Estimate string-bed velocity over the final tick of the stroke. Use the
  // stroke's local clock, so pausing, frame rate and replay cannot affect spin.
  function impact(p,pose,incoming){
    const {point,at}=p.stroke,dt=1/120
    const before=Rig.pose({...p,x:p.x-p.vx*dt,z:p.z-p.vz*dt},at-dt,point)
    const strings=V.mul(sub(pose.world(pose.tip),before.world(before.tip)),1/dt)
    const n=pose.normal.map((v,i)=>v*pose.mirror[i])
    const outward=V.mul(n,n[2]*p.end>0?-1:1)
    const up=V.unit(V.reject([0,1,0],outward))
    const across=V.cross(outward,up)
    const arm=V.mul(outward,-Flight.R)
    const patch=V.add(incoming.v,V.cross(incoming.spin,arm))
    const slip=sub(strings,patch)
    // A tangential impulse accelerates the ball's centre and spins the felt.
    // Model partial grip on the strings and keep the requested shot shape.
    const rotation=V.add(incoming.spin,V.mul(V.cross(arm,slip),.86/(Flight.R*Flight.R)))
    const forward=V.dot(strings,outward),approach=-V.dot(incoming.v,outward)
    const rebound=p.stroke.style==='volley'?.42:.29
    return {exit:forward+rebound*(forward+approach),
      spin:-V.dot(rotation,across)*30/Math.PI,curve:rotation[1]*30/Math.PI}
  }
  function hit(p,pro,intent,pressure,rnd,impact=null){
    const {aim,style,quality,pace}=intent
    const q=p.stroke.point,back=p.stroke.side<0,hand=p.id===0?-1:1
    const [x,,z]=target(p,style,aim,pace)
    const stretch=clamp(pressure*.67+(1-quality)*.62)
    const touch=style==='drop'
    const error=pro.error*(touch?.733:.69+.81*pace)+.62*stretch+(1-quality)*.72
    const distance=Math.hypot(x-q[0],z-q[2])
    const scale=clamp(Math.sqrt(distance/22),.56,1.09)
    const height=q[1]
    const highBackhand=back&&p.id===1&&['flat','top'].includes(style)?smooth(1.12,1.68,height):0
    const speedFactor=pro.power*(1-.19*stretch)*(back?.971:1)*(1-.093*highBackhand)
    const plan={
      top:[(25+pace*8.5)*scale,(p.id===0?3320:2640)+pace*430,hand*315],
      flat:[(26.6+pace*10.2)*scale,1030+pace*450,hand*95],
      slice:[(19.2+pace*5.1)*scale,-2280,hand*794],
      drop:[11.2*scale,p.stroke.touch?-2060:-2850,hand*896],
      lob:[15*scale,2500,hand*170],
      volley:[(19+pace*7)*scale,-1110,hand*457],
      smash:[(31+pace*10)*Math.max(.83,scale),1460,hand*810]
    }[style]
    let speed=plan[0]*speedFactor,hang=0
    if(style==='lob')hang=1.86+.18*pace+.10*stretch
    if(style==='slice')speed=plan[0]*(.88+.12*speedFactor)
    let spin=plan[1],curve=plan[2]*(back?-1:1)
    if(impact){
      const drive=style==='top'||style==='flat'
      if(!hang&&!touch){
        const ratio=clamp(impact.exit*scale/plan[0],.81,1.19)
        speed*=mix(1,ratio,style==='volley'?.34:.245)
      }
      const weight=style==='top'?.34:drive?.26:style==='smash'?.07:.215
      spin+=weight*clamp(impact.spin-spin,-1360,1390)
      if(drive)spin*=1-.065*stretch-.069*highBackhand
      curve+=clamp((impact.curve-curve)*.19,-410,410)
    }
    if(touch){
      const clearance=.15+.086*smooth(3,12,Math.abs(q[2]))+.077*stretch
      hang=Flight.dropTime(q,[x,Flight.R,z],clearance,spin)
      // A poorly timed block carries deeper into court.
      hang+=clamp(((impact?.exit??12)-12)*.00135,-.014,.023)
    }
    const options={
      x:x+rnd()*error+((intent.timing||0)*p.stroke.side*Rig.basis(p)[0]*1.24),
      z:z+rnd()*error*(touch?.731:1.35)-p.end*(touch?.862*stretch:0),speed,hang,spin,curve,
      bias:rnd()*error*(touch?.322:.42),tilt:style==='top'?hand*(back?-395:670):0
    }
    let f=Flight.shot(q,options)
    // Low pickups and short volleys need a higher launch angle. Ease some
    // speed for a controlled pickup; a rushed drive can still catch the tape.
    if(!hang&&f.net&&f.net.p[1]<1.15&&height<1.35&&quality>.46&&(style!=='flat'||pace<.76)){
      options.speed*=clamp(.82+.12*height,.74,.945)
      f=Flight.shot(q,options)
    }
    return f
  }
  return {courtLimit,profile,intercept,advance,recover,decide,serve,impact,hit,target,targetServe,face,home,levels}
})()
