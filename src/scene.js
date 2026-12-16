"use strict";
const Scene=(()=>{
  const W=1672,H=941
  const {clamp,mix,blend,project,mag,sub}=V
  const camDefault=[836,470.5,1]
  function view(cx,cy,z){
    return [clamp(cx,W*.5/z,W-W*.5/z),clamp(cy,H*.5/z,H-H*.5/z),z]
  }
  function canvasLayer(ctx,cam){
    const r=ctx.canvas.width/W,k=cam[2]*r
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height)
    ctx.setTransform(k,0,0,k,(W*.5-cam[0]*cam[2])*r,(H*.5-cam[1]*cam[2])*r)
  }
  function falloff(c,x,y,rx,ry,alpha,rotation=0){
    if(rx<=0||ry<=0||alpha<.003)return
    c.save();c.translate(x,y);c.rotate(rotation);c.scale(rx,ry)
    c.globalAlpha=clamp(alpha)
    const g=c.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,'#061721');g.addColorStop(.37,'#061721ab');g.addColorStop(1,'#06172100')
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
  }
  // A soft area light through the palms, projected onto the ground plane.
  // Rasterise one silhouette so the two legs cast a single shadow where
  // they overlap. The smaller contact patches stay sharp at the shoes.
  const shadow=document.createElement('canvas')
  shadow.width=384;shadow.height=242
  const pen=shadow.getContext('2d')
  function cast(c,r,hip,x,y,s){
    const side=project([hip[0],0,hip[2]+.1])
    const horizontal=.93*s,vertical=(side[1]-y)*10
    const shear=(side[0]-x)*10
    const scale=94
    pen.resetTransform();pen.clearRect(0,0,shadow.width,shadow.height)
    pen.setTransform(scale,0,0,scale,155,121)
    pen.strokeStyle=pen.fillStyle='#03131f'
    pen.lineCap='round'
    const floor=p=>{
      const a=r.world(p)
      return [a[0]-hip[0]+a[1]*.45,a[2]-hip[2]+a[1]*.33]
    }
    const link=(a,b,d)=>{
      pen.lineWidth=d;pen.beginPath();pen.moveTo(...floor(a))
      pen.lineTo(...floor(b));pen.stroke()
    }
    link(r.hip,r.shoulder,.355);link(r.shoulder,r.head,.187)
    for(let i=0;i<2;i++){
      const j=r.j
      link(j[5+i],j[7+i],.128);link(j[7+i],j[9+i],.083)
      link(j[11+i],j[13+i],.165);link(j[13+i],j[15+i],.105)
      link(j[17+2*i],j[18+2*i],.115)
    }
    link(r.grip,r.tip,.03)
    c.save()
    c.translate(x,y);c.transform(horizontal/scale,0,shear/scale,vertical/scale,0,0)
    c.globalAlpha=.195
    if('filter' in c)c.filter='blur('+Math.max(1.5,s*.043*c.canvas.width/W)+'px)'
    else c.globalAlpha=.09
    c.drawImage(shadow,-155,-121)
    c.restore()
  }
  function playerShadow(c,r){
    const hip=r.world(r.hip),[x,y,s]=project([hip[0],0,hip[2]])
    cast(c,r,hip,x,y,s)
    falloff(c,x+.112*s,y,s*.82,s*.175,.255,.014)
    falloff(c,x+.26*s,y+s*.051,s*1.14,s*.289,.124,-.033)
    for(let i=0;i<2;i++){
      const a=r.world(r.j[15+i]),toe=r.world(r.j[17+i*2]),heel=r.world(r.j[18+i*2])
      const [u,v,m]=project([a[0],0,a[2]])
      const [fx,fy]=project([toe[0],0,toe[2]]),[bx,by]=project([heel[0],0,heel[2]])
      const h=a[1]-Rig.shoeFrame(V.unit(sub(r.j[17+2*i],r.j[18+2*i]))).h
      const power=clamp(1-h*7.4)
      const angle=Math.atan2(fy-by,fx-bx)
      falloff(c,u+.03*m,v,m*.31,m*.096,power*.38+.05)
      falloff(c,mix(fx,bx,.45),mix(fy,by,.45)+.003*m,Math.hypot(fx-bx,fy-by)*.66+.066*m,m*.034,.72*power,angle)
    }
  }
  const feltSeam=Array.from({length:57},(_,i)=>{
    const a=i*Math.PI/28,h=.81*Math.cos(2*a)
    return [Math.cos(a)*Math.cos(h),Math.sin(a)*Math.cos(h),Math.sin(h)]
  })
  function seam(c,snap,radius,shutter){
    if(!snap.spinTrack)return
    const {axes:[a,b,d],rate}=Flight.attitude(snap.spinTrack,snap.time)
    const front=V.unit([-.024*snap.ball[0],.26,1])
    const across=V.unit(V.cross([0,1,0],front))
    const up=V.cross(front,across)
    c.beginPath()
    let drawing=false
    for(const [x,y,z] of feltSeam){
      const point=V.mad(V.mad(V.mul(a,x),b,y),d,z)
      if(V.dot(point,front)<-.04){drawing=false;continue}
      const u=radius*V.dot(point,across),v=-radius*V.dot(point,up)
      if(drawing)c.lineTo(u,v)
      else c.moveTo(u,v)
      drawing=true
    }
    const blur=clamp(shutter*rate*.72)
    c.globalAlpha=1-.78*blur
    c.strokeStyle='#7994058a';c.lineWidth=radius*.155;c.stroke()
    c.strokeStyle='#ffffeedb';c.lineWidth=radius*(.097+.061*blur);c.stroke()
  }
  // Keep the ball readable on the far court. Close replays use true size.
  function ballRadius(s,zoom,minRadius){
    return Math.max(minRadius/zoom,mix(clamp(s*.0405,3.38,6.5),s*Flight.R,V.smooth(1,2.25,zoom)))
  }
  function drawBall(c,snap,previous,zoom,minRadius,shutter){
    const [x,y,s]=project(snap.ball)
    const elapsed=snap.landing?snap.time-snap.landing.at:2
    const squash=elapsed>=0?V.smooth(.023,0,elapsed):0
    const radius=ballRadius(s,zoom,minRadius)
    const [x0,y0]=project(previous||snap.ball)
    const d=Math.hypot(x-x0,y-y0)
    if(d>1&&d<s*.87){
      const length=Math.min(d*.47*(shutter/.0036),2.5*radius)
      c.save();c.translate(x,y);c.rotate(Math.atan2(y0-y,x0-x))
      const trail=c.createLinearGradient(0,0,length,0)
      trail.addColorStop(0,'rgba(231,251,80,.55)')
      trail.addColorStop(1,'rgba(219,249,67,0)')
      c.fillStyle=trail;c.beginPath();c.moveTo(0,-radius*.94)
      c.quadraticCurveTo(length*1.46,-radius*.69,length,0)
      c.quadraticCurveTo(length*1.46,radius*.69,0,radius*.94);c.fill()
      c.restore()
    }
    c.save();c.translate(x,y+radius*.2*squash)
    c.scale(1+.17*squash,1-.22*squash)
    const g=c.createRadialGradient(-.36*radius,-.45*radius,0,0,0,radius)
    g.addColorStop(0,'#ffffce');g.addColorStop(.33,'#f4ff74');g.addColorStop(.7,'#d4f438');g.addColorStop(1,'#8da91d')
    c.beginPath();c.arc(0,0,radius,0,Math.PI*2)
    c.fillStyle=g;c.strokeStyle='rgba(28,40,13,.62)';c.lineWidth=.79/Math.sqrt(zoom);c.stroke();c.fill()
    c.clip()
    seam(c,snap,radius,shutter)
    c.restore()
  }
  function target(c,opts){
    if(opts.stance){
      const [x,y,s]=project(opts.stance)
      c.save()
      c.beginPath();c.ellipse(x,y,s*.62,s*.22,0,0,2*Math.PI)
      c.fillStyle='#ffffff26';c.fill()
      c.strokeStyle='#ffffffd9';c.lineWidth=2.5;c.stroke()
      c.restore()
    }
    if(!opts.target)return
    const [x,y,s]=project(opts.target),k=opts.accuracy||0
    const r=s*(.34-k*.15)
    c.save();c.translate(x,y);c.scale(1,.345)
    c.beginPath();c.arc(0,0,r,0,Math.PI*2)
    c.strokeStyle='#defd86';c.globalAlpha=.77;c.lineWidth=2.15;c.stroke()
    c.fillStyle='#deff772d';c.fill();c.fillStyle='#f6ffc8'
    c.beginPath();c.arc(0,0,4.5,0,Math.PI*2);c.fill()
    c.restore()
  }
  const tape=x=>356.5-9.3*(Math.abs(x-836)/512)**1.43
  function net(c,snap,court,software){
    const event=snap.netStrike,age=event?snap.time-event.at:2
    const wave=age>=0&&age<.56
    const guard=software&&snap.players[1].z>-5.95
    const [x,y]=project(snap.ball)
    const passing=snap.ball[2]<0&&y>340&&y<442&&x>310&&x<1354
    if(!guard&&!passing&&!wave)return
    const fx=project([snap.players[1].x,0,snap.players[1].z])[0]
    const impact=wave?project(event.point)[0]:0
    c.save();c.beginPath()
    if(guard)c.rect(fx-151,344,302,92)
    if(passing){c.moveTo(x+8,y);c.arc(x,y,8,0,Math.PI*2)}
    if(wave)c.rect(impact-142,344,284,92)
    c.clip()
    c.beginPath()
    for(let u=323;u<1344;u+=12)c.lineTo(u,tape(u))
    c.lineTo(1342,435);c.lineTo(323,435);c.closePath();c.clip()
    c.globalAlpha=.23;c.drawImage(court,0,0)
    c.globalAlpha=1
    const bump=u=>{
      if(!wave)return 0
      const delay=age-Math.abs(impact-u)*.00084
      return delay<=0?0:(event.clip?3.9:6.8)*Math.exp(-delay*9-((u-impact)**2)/8650)*Math.sin(delay*53)
    }
    // A thin moving grid masks the shins behind the tape. Never redraw
    // uncovered parts of the court during a normal baseline rally.
    c.strokeStyle='rgba(8,23,28,.54)';c.lineWidth=.88
    c.beginPath()
    for(let u=328;u<1340;u+=4){
      if((!guard||Math.abs(u-fx)>155)&&(!passing||Math.abs(u-x)>20)&&(!wave||Math.abs(u-impact)>145))continue
      c.moveTo(u,tape(u)+4)
      c.quadraticCurveTo(u+.4*bump(u),387+bump(u),u,435)
    }
    c.stroke()
    c.beginPath()
    for(let u=323;u<1344;u+=5)c.lineTo(u,tape(u)+2.32+bump(u))
    c.strokeStyle='#efeee8';c.lineWidth=5.06;c.stroke()
    c.restore()
  }
  function create(main){
    const [floor,models,overlay]=main.querySelectorAll('canvas')
    const plane=main.querySelector('#plane')||main
    const below=floor.getContext('2d'),above=overlay.getContext('2d'),court=main.querySelector('#venue')
    let gl=null,last=null,lastTime=null,prevCam='',crop=0,minRadius=0
    try{gl=Players.create(models)}catch(err){console.error('3D renderer:',err)}
    const resize=()=>{
      crop=Math.max(0,1-main.clientWidth/plane.clientWidth)
      minRadius=2.12*W/Math.max(plane.clientWidth,1)
      const width=Math.round(clamp(plane.clientWidth*devicePixelRatio,984,2200))
      if(models.width===width)return
      for(const c of [models,overlay,floor]){
        c.width=width;c.height=Math.round(width*H/W)
      }
    }
    const observer=new ResizeObserver(resize)
    observer.observe(main);observer.observe(plane);resize()
    function broadcast(p){
      if(!crop)return camDefault
      // Keep the full singles court in frame until the receiver is pulled wide.
      const x=project([p.x,0,p.z])[0]-W*.5
      const shift=Math.sign(x)*Math.max(0,Math.abs(x)-215)*.54
      return [W*.5+clamp(shift,-W*.5*crop,W*.5*crop),H*.5,1]
    }
    function paint(snap,opts={}){
      const cam=opts.camera||broadcast(snap.players[0])
      const camKey=cam.join('/')
      if(camKey!==prevCam){
        court.style.transform='translate('+((836-cam[0]*cam[2])*100/W)+'%,'+((470.5-cam[1]*cam[2])*100/H)+'%) scale('+cam[2]+')'
        prevCam=camKey
      }
      const poses=snap.players.map(p=>({p,r:Rig.pose(p,snap.time,snap.ball)}))
      canvasLayer(below,cam);canvasLayer(above,cam)
      const b=snap.ball,[x,y,s]=project([b[0],0,b[2]]),h=Math.max(0,b[1])
      // Near a hand or racket, resolve the actual depth of fingers, felt
      // and strings. Between players use the lightweight flight layer.
      let onMesh=false
      for(const {p,r} of poses){
        const hand=r.toss?mag(sub(b,r.world(r.off))):1
        const close=hand<.38||mag(sub(b,r.world(r.tip)))<.52||
          (h<2.1&&Math.hypot(b[0]-p.x,b[2]-p.z)<.69)
        if(!close||!snap.spinTrack)continue
        const scale=project(b)[2]
        const radius=mix(Flight.R,ballRadius(scale,cam[2],minRadius)/scale,V.smooth(.102,.36,hand))
        PlayerModel.placeBall(r,snap,radius)
        onMesh=true
        break
      }
      falloff(below,x+s*h*.054,y+s*.006*h,s*(.068+h*.022),s*(.026+h*.01),.87/(1+h*1.67))
      target(below,opts)
      for(const {r} of poses)playerShadow(below,r)
      const software=!gl||gl.gl.isContextLost()
      if(!software)gl.draw(poses,snap.time,cam,opts.shutter)
      else Fallback.draw(below,poses[1].p,poses[1].r,snap.time)
      const trail=opts.shutter!==0&&snap.time>lastTime&&snap.time-lastTime<.075&&last?blend(b,last,clamp(.014/(snap.time-lastTime))):null
      last=b;lastTime=snap.time
      // A player can occlude the ball when it is on the net side of their body.
      const behind=snap.stage!=='ready'&&snap.stage!=='toss'&&snap.players.some(p=>Math.abs(b[0]-p.x)<.32&&b[2]<p.z-.1&&Math.abs(b[2]-p.z)<2.8&&h<1.78)
      const layer=behind||b[2]<0&&project(b)[1]>340?below:above
      const shutter=opts.shutter??.0036
      if(!onMesh&&b[2]<0)drawBall(layer,snap,trail,cam[2],minRadius,shutter)
      net(below,snap,court,software)
      if(software)Fallback.draw(below,poses[0].p,poses[0].r,snap.time)
      if(!onMesh&&b[2]>=0)drawBall(layer,snap,trail,cam[2],minRadius,shutter)
      return poses
    }
    return {paint,ready:Promise.all([court.decode(),gl?.ready]),gl}
  }
  return {create,view}
})()
