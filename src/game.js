"use strict";
// Deterministic fixed-step simulation. Rendering, audio and input sample this
// state and never advance the ball or a player's feet on their own clocks.
class Tennis {
  constructor(options={},onEvent=()=>{}){
    this.options={level:1,format:'breaker',player:0,watch:false,manual:false,assist:true,routines:true,drill:'mixed',...options}
    this.score=new MatchScore(this.options.format)
    this.onEvent=onEvent
    this.seed=options.seed??Math.floor(Math.random()*4294967295)
    this.clock=0
    this.stats=[0,1].map(()=>({points:0,winners:0,aces:0,attempts:0,firstIn:0,doubleFaults:0,
      errors:0,net:0,netWon:0,shots:0,fastest:0,breaks:0,opportunities:0,
      forehands:0,backhands:0,volleys:0,topspin:0,drives:0,driveSpeed:0,bestSpin:0}))
    this.best=0
    this.history=null
    this.record=null
    this.result=null
    this.second=false
    this.load=[0,0]
    this.keys={style:'flat',aim:0,held:false,since:0}
    this.prepare()
  }
  random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
    return this.seed/4294967296
  }
  scatter(){return (this.random()+this.random()+this.random()-1.5)*1.32}
  human(i){return i===0&&!this.options.watch}
  get manual(){return this.options.manual&&!this.options.watch}
  get serving(){return this.score.server}
  get practice(){return this.score.practice}
  get netDrill(){return this.practice&&!this.options.watch&&this.options.drill==='volley'}
  get wing(){
    if(!this.practice||this.options.watch)return 0
    if(this.options.drill==='forehand')return 1
    if(this.options.drill==='backhand')return -1
    if(this.options.drill==='alternate'){
      const s=this.stats[0]
      return (s.forehands+s.backhands)%2?-1:1
    }
    return 0
  }
  get level(){return this.practice?1:this.options.level}
  get replaySource(){
    // A practice rally can run for minutes. Let the player review the last
    // stroke without dropping the point or waiting for an error.
    if(this.record?.frames.length&&(this.practice&&this.hits||['result','over'].includes(this.stage))){
      return this.record
    }
    return this.history
  }
  get userReady(){return !this.options.watch&&this.stage==='ready'}
  emit(type,data={}){
    const event={type,time:this.clock,...data}
    if(this.record)this.record.events.push(event)
    this.onEvent(event)
  }
  player(index){
    return {index,id:index?1-this.options.player:this.options.player,end:index?-1:1,
      x:0,z:0,vx:0,vz:0,cycle:0,stroke:null,split:-5,rush:false,
      load:this.load[index],lastStep:-4}
  }
  prepare(){
    this.stage='ready'
    this.started=this.clock
    this.keys.held=false;this.keys.aim=0
    this.players=[this.player(0),this.player(1)]
    if(this.netDrill&&!this.manual)this.players[0].rush=true
    const server=this.players[this.serving],receiver=this.players[1-this.serving]
    const side=server.end*this.score.side
    this.box=-side
    server.x=side*(server.id===0?1.23:1.06)
    server.z=server.end*12.12
    receiver.x=-side*1.68
    receiver.z=receiver.end*(receiver.id===0?13.38:12.84)
    const spot=[server.x+server.end*(server.id===0?-.29:-.064),2.787,server.z-server.end*.387]
    const routine=Service.routine(server.id,this.options.routines&&!this.practice)
    server.stroke={style:'serve',clip:Rig.clipFor(server.id,1,'serve'),at:this.clock+routine.duration,routine,point:spot,mark:spot,side:1,
      kick:this.second?1:0,cut:0,origin:[server.x,server.z]}
    this.hits=0;this.hitter=null;this.flight=null;this.plan=null;this.pending=null
    this.lastHit=null;this.feedback='';this.bounced=false;this.servePower=null;this.netStrike=null;this.landing=null
    this.missReason=''
    this.cpuServe=null;this.tapStyle=null;this.volleyBuffer=null
    this.scoreView=this.score.snapshot()
    for(const p of this.players)p.feet=Rig.feet(p,this.clock,1/120)
    this.servingElapsed=-1
    this.setRelease(server)
    this.spinTrack=Flight.rotation(this.clock)
    this.tossBall(server)
    for(const p of this.players)p.joints=Rig.joints(p,this.clock,this.ball,1/120)
    this.emit('ready')
  }
  get canSkip(){
    if(this.stage!=='toss')return false
    const s=this.players[this.serving].stroke
    return s.routine.arcs.length>1&&this.servingElapsed<s.routine.arcs.at(-2).start-.1
  }
  skipRoutine(){
    if(!this.canSkip)return
    const server=this.players[this.serving],s=server.stroke
    const routine=Service.shorten(s.routine,Math.max(0,this.servingElapsed))
    const at=s.at+(routine.duration-s.routine.duration)
    server.stroke={...s,at,routine}
    this.players[1-this.serving].split=at
  }
  // Keep the ball in the moving palm except during free flight. Both
  // bounce and racket sounds are keyed to the impulses in this sequence.
  dribble(server,s,u){
    const local=Rig.basis(server)
    const world=q=>[server.x+q[0]*local[0],q[1],server.z+q[2]*server.end]
    const before=this.servingElapsed
    this.servingElapsed=u
    if(s.routine.rackets&&u>=s.routine.feedAt&&u<s.routine.arcs[0].start){
      this.ball=world(Service.feedBall(u))
      if(this.spinTrack[0].seat)this.spinTrack=Flight.letGo(this.spinTrack)
      return true
    }
    for(const a of s.routine.arcs){
      if(u<a.start)break
      if(a.racket&&before<a.start){
        const pos=world(a.a)
        this.emit('tap',{x:pos[0],z:pos[2],index:a.index})
      }
      if(before<a.at&&u>=a.at){
        const point=world(a.spot)
        this.landing={point,at:this.clock-(u-a.at),force:a.force}
        this.emit('dribble',{x:point[0],z:point[2],racket:a.racket,index:a.index,force:a.force})
      }
      if(u<a.finish){
        this.ball=world(Service.flight(a,u))
        if(this.spinTrack[0].seat)this.spinTrack=Flight.letGo(this.spinTrack)
        return true
      }
    }
    return false
  }
  setRelease(p){
    // Match the speed of the lifting fingers to the first instant of free
    // flight. Retain the measured arm arc on either side of that instant.
    const release=Rig.releaseTime(p.id)
    const at=p.stroke.at+release
    const seat=t=>Rig.pose(p,t,null).toss.centre
    const r=Rig.pose(p,at,null)
    this.releasePoint=r.world(r.toss.centre)
    const velocity=V.mul(V.sub(p.stroke.point,this.releasePoint),-1/release)
    velocity[1]-=4.905*release
    const local=velocity.map((d,i)=>d*r.mirror[i])
    const captured=V.mul(V.sub(seat(at+.002),seat(at-.002)),250)
    p.stroke={...p.stroke,releaseAdjust:V.sub(local,captured)}
  }
  tossBall(server){
    let s=server.stroke
    const t=this.clock-s.at,release=Rig.releaseTime(server.id)
    if(this.stage==='toss'){
      const type=this.serveType()
      const kick=V.mix(s.kick,type==='kick'?1:0,.129)
      const cut=V.mix(s.cut,type==='slice'?1:0,.129)
      // Commit the toss at release. A late change of spin can still change
      // the wrist path, but the airborne ball must finish the same parabola.
      const point=t>release?s.point:V.add(s.mark,[
        Rig.basis(server)[0]*(cut*.136-kick*.149),-kick*.041-cut*.02,server.end*(kick*.135-cut*.022)])
      const pace=this.cpuServe?.pace??this.servePower?.pace??(this.keys.held?.91:this.second?.24:.37)
      s={...s,kick,cut,point,pace}
      const aim=(this.cpuServe||this.servePower||this.keys).aim
      s.face=Play.face(server,s,aim,[0,-4,0],this.box,this.second)
      server.stroke=s
    }
    if(t<=release&&this.dribble(server,s,s.routine.duration+t))return
    if(t>release&&this.spinTrack[0].seat)this.spinTrack=Flight.letGo(this.spinTrack)
    if(t<=release){
      const r=Rig.pose(server,this.clock,null)
      this.ball=r.world(r.toss.centre)
      this.spinTrack=Flight.inPalm(this.clock,this.spinTrack,r)
    }else{
      const k=V.clamp(1-t/release)
      this.ball=V.blend(this.releasePoint,s.point,k)
      this.ball[1]+=4.905*release*release*k*(1-k)
    }
  }
  begin(){
    if(this.stage!=='ready')return false
    this.started=this.clock
    this.stage='toss'
    this.record={frames:[],events:[],start:this.clock}
    const p=this.players[this.serving]
    if(!this.human(this.serving)){
      const wide=this.random()<.46
      this.cpuServe={aim:this.box*(wide?.78:-.79),pace:this.second?.23+this.random()*.28:.51+this.random()*.45,
        quality:.67+this.random()*.26,style:this.second?'kick':wide&&this.random()<.49?'slice':'flat'}
    }
    const receiver=this.players[1-this.serving]
    receiver.split=p.stroke.at
    receiver.returning=true
    this.breakChance=!this.score.breaker&&!!this.score.stakes(1-this.serving)
    this.emit('toss',{server:this.serving})
    this.capture()
    return true
  }
  aim(n){this.keys.aim=V.clamp(n,-1,1)}
  style(name){this.keys.style=name}
  rush(yes){
    if(this.manual)return
    if(this.human(0)&&['ready','toss','rally'].includes(this.stage)){
      const p=this.players[0]
      if(yes===p.tactic)return
      p.tactic=yes;p.rush=yes
      if(this.stage!=='rally'){
        // An approach called during the service motion starts on landing.
        this.emit('tactic',{rush:yes})
        return
      }else if(this.hitter===0){
        p.recovery=Play.recover(p,this.plan?.point??[0,0,0])
      }else if(!this.pending&&!this.miss&&this.plan.at-this.clock>.58){
        // Once the swing has begun the same input applies to recovery.
        const next=Play.intercept(this.flight,p,this.profile(0),this.clock-this.sent,this.wing)
        if(next){
          this.plan={...next,human:true,at:this.sent+next.time,reaction:this.plan.reaction}
          this.players[1].split=this.plan.at
          p.read=V.unit([next.x-p.x,0,next.z-p.z],[0,0,0])
          p.receive={at:this.plan.at,side:next.side,front:next.front}
        }
      }
      this.emit('tactic',{rush:yes})
    }
  }
  press(){
    if(this.options.watch||this.keys.held)return
    if(this.stage==='ready')this.begin()
    if(!['toss','rally'].includes(this.stage))return
    this.keys.held=true;this.keys.since=this.clock
  }
  // The on-court cue and input scoring share the same clock. A short hop
  // may need a swing earlier than the usual just-after-bounce window.
  releaseTime(){
    if(this.stage==='toss'){
      const p=this.players[this.serving],s=p.stroke
      const airborne=-Rig.releaseTime(p.id)
      const rise=s.point[1]-this.releasePoint[1]
      return s.at-airborne*.5+rise/(9.81*airborne)
    }
    const bounce=this.flight.bounces[0]?.t??Infinity
    return this.plan.time<bounce?this.plan.at-.095:Math.min(this.sent+bounce+.047,this.plan.at-.074)
  }
  release(){
    const k=this.keys
    if(!k.held)return
    k.held=false
    const held=this.clock-k.since
    if(this.stage==='toss'&&this.serving===0){
      if(held>.26){
        const diff=this.clock-this.releaseTime()
        this.servePower={quality:V.clamp(1-Math.abs(diff)*1.35,.14,1),pace:V.clamp(1-Math.abs(diff)*.88,.25,1),
          aim:k.aim,style:k.style}
      }else this.tapStyle=k.style
      return
    }
    if(this.stage!=='rally'||this.pending||!this.plan)return
    if(this.hitter===0){
      if(this.options.assist&&this.players[0].rush&&this.plan.at-this.clock<.215){
        this.volleyBuffer={aim:k.aim,style:k.style,quality:.68,pace:.31}
      }
      return
    }
    const diff=this.clock-this.releaseTime()
    const error=Math.abs(diff)
    const block=this.plan.front==='volley'&&(this.options.assist||this.practice)
    const quality=V.clamp(1-(error/(this.options.assist?.38:.268))**1.45,block?.68:0,1)
    this.pending={aim:k.aim,style:k.style,timing:block?Math.max(-.15,diff):diff,quality,
      pace:V.clamp(.21+held*1.17,.3,block&&diff<-.26?.42:1)}
    this.emit('swing',{quality})
  }
  profile(i){
    const profile=Play.profile(this.players[i],this.level,this.human(i))
    if(this.manual&&i===0)profile.steer=true
    if(this.practice)profile.training=true
    return profile
  }
  serveType(){
    if(this.cpuServe)return this.cpuServe.style
    const style=this.servePower?.style??(this.keys.style!=='flat'?this.keys.style:this.tapStyle)
    return style==='slice'?'slice':style==='top'||this.second?'kick':'flat'
  }
  serve(){
    const i=this.serving,p=this.players[i],human=this.human(i)
    const pro=this.profile(i)
    const intent=this.cpuServe||{...(this.servePower||{aim:this.keys.aim,pace:this.second?.24:.37,quality:.925,safe:true}),
      style:this.serveType()}
    p.stroke={...p.stroke,pace:intent.pace}
    const f=Play.serve(p,pro,this.box,intent,this.second,()=>this.scatter())
    if(f.dead!=='Let'&&!this.second){this.stats[i].attempts++;if(!f.dead)this.stats[i].firstIn++}
    this.stats[i].fastest=Math.max(this.stats[i].fastest,Math.round(f.speed*3.6))
    if(human)this.keys.held=false
    this.stage='rally'
    this.keys.aim=0
    this.send(i,f,intent.style==='slice'?'Slice serve':intent.style==='kick'||this.second?'Kick serve':'Serve',intent)
  }
  send(i,f,label,intent){
    this.spinTrack=Flight.rotation(this.clock,f,this.spinTrack)
    this.hitter=i;this.flight=f;this.sent=this.clock
    this.hits++;this.pending=null;this.bounced=false;this.netHit=false;this.miss=false
    const p=this.players[i],r=this.players[1-i]
    this.ball=f.origin
    const stats=this.stats[i]
    stats.shots++
    if(!f.serve){
      if(p.stroke.side===1)stats.forehands++
      else stats.backhands++
      if(p.stroke.style==='volley'||p.stroke.style==='smash')stats.volleys++
      if(p.stroke.style==='top')stats.topspin++
      if(p.stroke.style==='top'||p.stroke.style==='flat'){
        stats.drives++;stats.driveSpeed+=f.speed*3.6
        stats.bestSpin=Math.max(stats.bestSpin,Math.round(f.spin))
      }
    }
    this.lastHit={i,label,speed:Math.round(f.speed*3.6),spin:Math.round(f.spin),rpm:Math.round(V.mag(f.omega)*30/Math.PI),
      time:this.clock,hits:this.hits}
    const drive=['flat','top','smash'].includes(p.stroke.style)
    const effort=drive?V.clamp(.22+.61*V.smooth(78,132,this.lastHit.speed)+
      (p.stroke.style==='top'?.13:0)+p.load*.14):0
    // Choose the voice by player identity. Swapping ends must swap the sound.
    const variant=effort<.51?'push':p.stroke.style!=='top'?'driveVoice':
      (this.hits+this.score.played)%3===1?'reach':'lift'
    p.voice=effort?{at:this.clock,effort,variant}:null
    this.emit('hit',{...this.lastHit,id:p.id,effort,variant,x:f.origin[0],z:f.origin[2],quality:intent.quality})
    const profile=this.profile(1-i)
    const plan=this.plan=Play.intercept(f,r,profile,0,i===1?this.wing:0)
    p.recovery=Play.recover(p,plan?.point??f.bounces[0]?.p??[0,0,0])
    r.split=this.clock;r.returning=!!f.serve
    p.read=null;p.receive=null;p.returning=false
    if(plan){
      plan.at=this.sent+plan.time
      plan.human=this.human(1-i)
      plan.reaction=profile.react
      p.split=plan.at
      r.read=V.unit([plan.x-r.x,0,plan.z-r.z],[0,0,0])
      r.receive={at:plan.at,side:plan.side,front:plan.front}
      if(plan.human&&this.volleyBuffer&&plan.front==='volley')this.pending=this.volleyBuffer
      if(!plan.human)plan.decision=Play.decide(r,p,profile,plan,this.hits,()=>this.random(),this.practice,this.wing)
    }
    this.volleyBuffer=null
    if(f.dead||!plan)this.miss=true
  }
  stepFoot(p,dt,goal,max,time=0){
    const prior=Math.hypot(p.vx,p.vz)
    const vx=p.vx,vz=p.vz
    Play.advance(p,dt,goal,max,time)
    p.ax=V.mix(p.ax||0,(p.vx-vx)/dt,.15);p.az=V.mix(p.az||0,(p.vz-vz)/dt,.15)
    p.moved=this.clock
    const next=Math.hypot(p.vx,p.vz)
    if(prior>1.54&&next<=1.54&&this.clock-p.lastStep>.095){
      p.lastStep=this.clock
      this.emit('skid',{x:p.x,z:p.z,i:p.index,speed:prior})
    }
  }
  movement(dt){
    for(const p of this.players){
      if(p.moved!==this.clock){p.ax=(p.ax||0)*.85;p.az=(p.az||0)*.85}
      const feet=p.feet=Rig.feet(p,this.clock,dt)
      p.joints=Rig.joints(p,this.clock,this.ball,dt)
      const speed=Math.hypot(p.vx,p.vz)
      const s=p.stroke
      if(s&&!s.waiting&&s.at!==p.swept&&s.at-this.clock<=.108&&s.at>this.clock&&
          (this.stage==='toss'||this.stage==='rally')){
        p.swept=s.at
        this.emit('swish',{x:p.x,z:p.z,style:s.style,pace:s.pace??.65,lead:s.at-this.clock})
      }
      if(speed>1.02&&this.clock-p.lastStep>.132&&feet.some(f=>f.landed)){
        p.lastStep=this.clock
        this.emit('step',{x:p.x,z:p.z,i:p.index,speed})
      }
    }
  }
  styleFor(plan){
    return plan.front||plan.decision?.style||this.pending?.style||this.keys.style
  }
  touchVolley(plan){
    return plan.front==='volley'&&(plan.decision?.style??this.pending?.style??this.keys.style)==='drop'
  }
  steer(p,dt,plan,left){
    // Within one stride, let the swing plant the feet. Keep the normal
    // acceleration and reach checks so a late change of direction can miss.
    if(plan&&!this.miss&&left>=-.001&&left<=.32&&
       Math.hypot(plan.x-p.x,plan.z-p.z)<=1.05)plan.plant=true
    if(plan?.plant&&!this.miss){
      this.stepFoot(p,dt,[plan.x,plan.z],this.profile(0).speed,left)
    }else{
      const {dx=0,dz=0}=this.keys
      this.stepFoot(p,dt,[p.x+dx*2,p.z+dz*2],dx||dz?this.profile(0).speed:0)
    }
    if(Math.abs(p.x)>5.74){p.x=V.clamp(p.x,-5.74,5.74);p.vx=0}
    if(p.z<1.32||p.z>Play.courtLimit){p.z=V.clamp(p.z,1.32,Play.courtLimit);p.vz=0}
    p.rush=p.z<8.4
  }
  motion(dt,elapsed){
    const i=this.hitter,h=this.players[i],r=this.players[1-i],plan=this.plan
    if(this.manual&&i===0&&elapsed>.16)this.steer(h,dt)
    else if(elapsed>.231)this.stepFoot(h,dt,h.recovery,h.rush?5.24:3.62)
    else if(h.vx||h.vz)this.stepFoot(h,dt,[h.x,h.z],0)
    const left=plan?plan.time-elapsed:-1
    if(this.manual&&i===1)this.steer(r,dt,plan,left)
    else if(left<-.001||elapsed+1e-8<plan.reaction){
      if(r.vx||r.vz)this.stepFoot(r,dt,[r.x,r.z],0)
    }else this.stepFoot(r,dt,[plan.x,plan.z],this.profile(1-i).speed,left)
    if(left<-.001)return
    if(elapsed<Math.min(plan.reaction,Math.max(.062,plan.time-.253)))return
    const style=this.styleFor(plan),touch=this.touchVolley(plan)
    if(left<.58&&!this.miss){
      const changing=r.stroke?.at===plan.at&&r.stroke.style!==style
      if(!r.stroke||r.stroke.at!==plan.at||changing&&left>.037){
        const waiting=plan.human&&!this.practice
        const from=changing?{style:r.stroke.style,clip:r.stroke.clip,side:r.stroke.side}:null
        r.stroke={style,touch,from,changed:this.clock,start:changing?r.stroke.start:this.clock,pace:plan.decision?.pace??this.pending?.pace,clip:Rig.clipFor(r.id,plan.side,style,plan.point[1]),
          point:plan.point,side:plan.side,at:plan.at,base:[plan.x,plan.z],waiting}
      }
      if(touch!==r.stroke.touch||this.pending&&r.stroke.pace!==this.pending.pace){
        r.stroke={...r.stroke,touch,pace:this.pending?.pace??r.stroke.pace}
      }
      const aim=(plan.decision||this.pending||this.keys).aim
      if(r.stroke.aim!==aim||r.stroke.faceStyle!==style||r.stroke.faceTouch!==touch){
        const face=Play.face(r,r.stroke,aim,this.flight.state(plan.time).v)
        r.stroke={...r.stroke,aim,face,faceStyle:style,faceTouch:touch}
      }
      if(r.stroke.waiting&&(this.pending||this.options.assist&&this.keys.held)&&
          (left>.034||plan.front==='volley'&&this.options.assist)){
        r.stroke={...r.stroke,waiting:false,goAt:this.clock}
      }
      if(this.pending?.quality<.028&&plan.human&&!r.stroke.early){
        r.stroke={...r.stroke,early:true,goAt:undefined,waiting:false}
      }
    }
  }
  returnBall(){
    const plan=this.plan,i=1-this.hitter,p=this.players[i],human=this.human(i)
    const gap=Math.hypot(plan.x-p.x,plan.z-p.z)
    const intent=human?this.pending:plan.decision
    if(human&&!intent&&(this.practice||this.options.assist&&this.keys.held)){
      this.pending={aim:this.keys.aim,style:this.keys.style,quality:.73,pace:.31}
    }
    const selected=human?this.pending:intent
    const style=plan.front||selected?.style||'flat'
    const touch=this.touchVolley(plan)
    const contact={at:this.clock,style,touch,side:plan.side,point:plan.point,base:[p.x,p.z],pace:selected?.pace,
      clip:Rig.clipFor(p.id,plan.side,style,plan.point[1])}
    const incoming=this.flight.state(plan.time)
    contact.face=Play.face(p,contact,selected?.aim??0,incoming.v)
    const pose=Rig.pose({...p,stroke:contact},this.clock,plan.point)
    // Never award a return when the rig physically cannot reach the ball.
    const unreachable=V.mag(V.sub(plan.point,pose.world(pose.tip)))>.031
    const late=human&&p.stroke?.waiting
    if(unreachable||!selected||selected.quality<.028||late){
      this.miss=true
      this.feedback=unreachable?'Out of reach':!selected?'No swing':late?'Late':'Early'
      this.missReason=unreachable?'winner':!selected?'miss':late?'late':'timing'
      return
    }
    const pressure=V.clamp(.68*plan.chase+gap*1.12+p.load*.22)
    p.stroke=contact
    if(human){
      this.feedback=selected.timing===undefined?'Assisted':selected.quality>.9?'Clean':
        selected.quality>.68?'Good':selected.timing<0?'Early':'Late'
      this.keys.held=false
    }
    p.rush=p.tactic??((human?p.rush:!!selected.rush)||plan.front==='volley'||Math.abs(p.z)<6.6)
    const impact=Play.impact(p,pose,incoming)
    const f=Play.hit(p,this.profile(i),{...selected,style:touch?'drop':style},pressure,()=>this.scatter(),impact)
    const names={top:'Topspin',flat:'Flat',slice:'Slice',volley:'Volley',drop:'Drop shot',lob:'Lob',smash:'Smash'}
    const label=touch?'Drop volley':names[style]+(['top','flat','slice','volley'].includes(style)?(plan.side>0?' forehand':' backhand'):'')
    this.send(i,f,label,selected)
  }
  rally(dt){
    const f=this.flight,t=this.clock-this.sent
    this.ball=f.sample(t)
    this.motion(dt,t)
    if(!this.netHit&&f.net?.touching&&t>=f.net.t){
      this.netStrike={point:f.net.p,at:this.sent+f.net.t,clip:f.net.clip}
      this.netHit=true;this.emit('net',{x:f.net.p[0],clip:f.net.clip})
      if(f.dead==='Net'){this.faultOrOut('Net');return}
    }
    const bounce=f.bounces[0]
    if(!this.bounced&&bounce&&t>=bounce.t){
      this.landing={point:bounce.p,at:this.sent+bounce.t,force:-bounce.incoming[1]}
      this.bounced=true;this.emit('bounce',{x:bounce.p[0],z:bounce.p[2],force:-bounce.incoming[1]})
      if(f.dead){this.faultOrOut(f.dead);return}
    }
    if(!this.miss&&t+1e-7>=this.plan.time){
      this.returnBall()
      if(f!==this.flight)return
    }
    if(this.miss&&(t>=f.end-.001||this.bounced&&Math.abs(this.ball[2])>16.35)){
      if(f.dead){this.faultOrOut(f.dead);return}
      const reason=f.serve?'Ace':this.missReason==='timing'?'Early swing':this.missReason==='late'?'Late swing':this.missReason==='miss'?'Missed return':'Winner'
      this.finish(this.hitter,reason)
    }
  }
  faultOrOut(reason){
    if(this.flight.serve){
      if(reason==='Let'){this.finish(null,'Let');return}
      if(!this.second){this.finish(null,'Fault');return}
      this.stats[this.serving].doubleFaults++
      this.finish(1-this.serving,'Double fault')
    }else this.finish(1-this.hitter,reason)
  }
  finish(winner,reason){
    const scored=winner!==null
    this.ended=this.clock
    const display={winner,reason,time:this.clock,hits:this.hits,stage:'point',scored}
    if(this.human(0)&&winner===1&&this.hitter===1){
      display.note=this.missReason==='miss'?'No swing':this.missReason==='timing'?'Too early':
        this.missReason==='late'?'Too late':'Out of reach'
    }
    if(scored){
      if(this.breakChance){
        this.stats[1-this.serving].opportunities++
        if(winner!==this.serving)this.stats[winner].breaks++
      }
      this.stats[winner].points++
      if(reason==='Ace')this.stats[winner].aces++
      if(reason==='Winner'||reason==='Ace')this.stats[winner].winners++
      if(['Out','Net','Early swing','Late swing','Missed return'].includes(reason))this.stats[1-winner].errors++
      for(const p of this.players){
        if(Math.abs(p.z)<7.6){
          this.stats[p.index].net++
          if(p.index===winner)this.stats[winner].netWon++
        }
      }
      display.stage=this.score.award(winner)
      this.best=Math.max(this.best,this.hits)
      this.second=false
    }else if(reason==='Fault')this.second=true
    this.scoreView=this.score.snapshot()
    this.load=this.players.map(p=>Math.max(0,p.load-(scored?.06:.014)))
    this.keys.held=false
    this.stage=this.score.winner===null?'result':'over'
    for(const p of this.players){
      p.finish={at:this.clock,win:p.index===winner,celebrate:p.index===winner&&
        (display.stage!=='point'||this.hits>=7||reason==='Ace')}
    }
    this.result=display
    this.missReason=''
    this.emit('result',display)
  }
  capture(){
    if(!this.record)return
    const frames=this.record.frames
    // Keep all 120 Hz poses through the hitting zone. Include the exact
    // contact tick, regardless of the display frame rate.
    const close=this.players.some(p=>p.stroke&&Math.abs(this.clock-p.stroke.at)<.126)
    if(!close&&frames.length&&this.clock-frames.at(-1).time<.0165&&this.sent!==this.clock)return
    frames.push(this.snapshot())
    if(this.clock-frames[0].time>90){
      frames.splice(0,120)
      this.record.start=frames[0].time
      this.record.events=this.record.events.filter(e=>e.time>=this.record.start)
    }
  }
  snapshot(){
    const players=this.players.map(p=>({...p}))
    return {time:this.clock,players,ball:this.ball,spinTrack:this.spinTrack,landing:this.landing,netStrike:this.netStrike,
      stage:this.stage,hits:this.hits,score:this.scoreView,
      hit:this.lastHit,result:this.stage==='over'||this.stage==='result'?this.result:null,
      feedback:this.feedback,second:this.second}
  }
  step(dt){
    this.clock+=dt
    if(this.manual&&this.serving===1&&(this.stage==='ready'||this.stage==='toss')){
      this.steer(this.players[0],dt)
    }
    if(this.stage==='ready'){
      const server=this.players[this.serving]
      server.stroke={...server.stroke,at:this.clock+server.stroke.routine.duration}
      this.tossBall(server)
      if(this.options.watch&&this.clock-this.started>.79)this.begin()
    }else if(this.stage==='toss'){
      const p=this.players[this.serving]
      this.tossBall(p)
      if(this.clock>=p.stroke.at){
        p.stroke={...p.stroke,at:this.clock}
        this.serve()
      }
    }else if(this.stage==='rally'){
      this.rally(dt)
    }else{
      const elapsed=this.clock-this.ended
      for(const p of this.players)this.stepFoot(p,dt,[p.x,p.z],0)
      if(this.flight)this.ball=this.flight.sample(this.clock-this.sent)
      if(elapsed>.39&&this.record){
        this.history=this.record
        this.history.end=this.clock
        this.record=null
      }
      if(this.stage==='result'&&elapsed>(this.result.scored?1.92:1.26))this.prepare()
    }
    this.movement(dt)
    this.capture()
  }
}
