"use strict";
// Preparation for a serve, in the same local court frame as the stroke rig.
// All times here are seconds, including the bounces. The slow-motion videos
// provide the order of the movements, not the speed of the ball.
const Service=(()=>{
  const {add,mad,mul,sub,dot,cross,unit,blend,reject,rotate,clamp,smooth,mix}=V
  const up=[0,1,0],front=[0,0,-1],right=[1,0,0]
  const firstTap=.57,racketBeat=.472,handBeat=.634
  const gather=2.266
  const pad=[.298,.864,-.192],feed=[.237,.771,-.245],feedAt=firstTap-.165
  const bounceSpot=id=>id?[.22,.864,-.322]:[.213,.874,-.363]
  const setPoint=id=>id?[.212,.859,-.227]:[.305,.927,-.289]
  // A single arc runs from release to catch, with a court impulse in
  // between. Solve the time of the impulse for the two endpoint heights.
  function arc(start,duration,a,b,racket,index){
    const down=t=>(a[1]-Flight.R)/t+4.905*t
    const up=t=>(b[1]-Flight.R)/(duration-t)+4.905*(duration-t)
    let lo=.055,hi=duration-.055
    for(let i=0;i<24;i++){
      const t=(lo+hi)*.5
      if(up(t)>down(t)*.772)hi=t
      else lo=t
    }
    const t=(lo+hi)*.5,spot=blend(a,b,t/duration)
    spot[1]=Flight.R
    return {start,at:start+t,finish:start+duration,a,b,spot,force:down(t),out:up(t),racket,index}
  }
  function schedule(id,rackets,hands){
    const arcs=[],point=bounceSpot(id)
    const handStart=rackets?firstTap+rackets*racketBeat+.167:.47
    for(let i=0;i<rackets;i++){
      const b=i===rackets-1?point:pad
      arcs.push(arc(firstTap+i*racketBeat,racketBeat,pad,b,true,i))
    }
    for(let i=0;i<hands;i++){
      arcs.push(arc(handStart+i*handBeat,.482,point,point,false,i))
    }
    const end=arcs.at(-1).finish
    return {id,rackets,hands,arcs,handStart,end,duration:end+gather,feedAt}
  }
  function routine(id,full){
    return schedule(id,full&&!id?9:0,full?(id?3:5):1)
  }
  function shorten(plan,u){
    // Let an airborne ball finish its flight. Keep enough time to return
    // the free hand to the next catch, even halfway through a gesture.
    const {id,rackets,hands,handStart}=plan
    const taps=clamp(1+Math.ceil((u+.15-firstTap)/racketBeat),0,rackets)
    const remaining=taps<rackets?1:clamp(1+Math.floor((u-handStart+.09)/handBeat),1,hands)
    return taps===rackets&&hands===remaining?plan:schedule(id,taps,remaining)
  }
  function flight(a,u){
    const age=u-a.at
    const b=blend(a.a,a.b,clamp((u-a.start)/(a.finish-a.start)))
    b[1]=Flight.R+age*((age<0?-a.force:a.out)-4.905*age)
    return b
  }
  function feedBall(u){
    const b=blend(feed,pad,clamp((u-feedAt)/(firstTap-feedAt)))
    b[1]+=4.905*(firstTap-u)*(u-feedAt)
    return b
  }
  function phase(p,t){
    const plan=p.stroke.routine
    if(!plan||t>.44)return null
    const {id,rackets,end,handStart,duration}=plan
    const u=Math.max(0,duration+t),ready=1-smooth(0,rackets?firstTap:.402,u)
    const beat=Math.max(0,(u-firstTap)/racketBeat)
    const tap=beat%1,hand=(u-handStart)/handBeat,reach=rackets?handStart-.167:0
    const volley=rackets?smooth(0,firstTap,u)*smooth(reach-.016,reach-.412,u):0
    const travel=smooth(end+.031,end+.522,u)
    const together=Math.max(ready,travel)
    const raise=smooth(id?-1.514:-1.534,id?-1.109:-1.222,t)
    const set=1-raise
    return {plan,u,t,id,ready,tap,reach,hand,volley,travel,together,set}
  }
  // Both players rest on their leading leg for the hand bounces. Roger
  // folds from the hips, Rafa lets the back heel lift. The hips rock back
  // while the ball settles by the throat of the racket.
  function body(j,state){
    const {id,u,t,together,volley}=state
    const rise=smooth(-1.57,-.935,t),rest=1-rise
    const shift=1-smooth(-.818,-.055,t)
    const w=smooth(-.016,-.23,t)
    const rock=smooth(-2.218,-1.313,t)*smooth(-.392,-.94,t)
    const breathe=.008*Math.sin(3.07*u)
    const sway=.015*Math.sin(u*3.77)*(1-together)
    const hip=blend(j[11],j[12]),shoulder=blend(j[5],j[6])
    const held=[id?-.162:-.115,(id?.944:.964)-.024*together+breathe-.009*volley,
      .116+.022*together+.129*rock+sway]
    const standing=[id?-.091:-.086,.962,.227]
    const squat=smooth(-.72,-.277,t)*smooth(-.093,-.225,t)
    const loaded=[mix(0,standing[0],shift),
      Math.min(hip[1],.968)-squat*(id?.105:.133),
      shift*(standing[2]-(id?.05:.19)*smooth(-.794,-.25,t))]
    const base=blend(hip,blend(held,loaded,rise),w)
    const delta=sub(base,hip)
    const lean=[(id?.207:.165)+.009*together,.482-.044*volley-(id?.046:0)+.024*rock,
      -.208-.052*volley-.037*together+.083*rock]
    const upper=blend(add(shoulder,delta),add(base,lean),rest)
    const width=unit(reject([id?.472:.628,.11+.077*volley,.795],unit(lean)))
    const crest=sub(upper,shoulder)
    for(let k=0;k<11;k++)j[k]=add(j[k],crest)
    for(let k=11;k<15;k++)j[k]=mad(j[k],delta,k<13?1:.52)
    for(let i=0;i<2;i++){
      const side=i?1:-1
      j[5+i]=blend(j[5+i],mad(upper,width,side*.195),rest)
      const across=unit([.387,.006,.919])
      j[11+i]=blend(j[11+i],mad(base,across,side*.112),rest)
      j[7+i]=blend(j[7+i],add(j[5+i],[side*.034,-.284,side*.087]),rest)
      j[9+i]=blend(j[9+i],add(j[5+i],[.084,-.531,-.015]),rest)
    }
    if(t>0){
      const step=smooth(.009,.194,t)*smooth(.44,.232,t)
      const absorb=smooth(.021,.164,t)*smooth(.36,.201,t)
      for(let k=0;k<15;k++){
        j[k][2]-=step*(k<13?(id?.358:.249):.139)
        j[k][1]-=absorb*(id?.047:.012)*(k<13?1:.5)
      }
    }
  }
  // Platform for Roger, pinpoint for Rafa. In both cases the non-racket
  // foot is in front. Keep the toe behind the line throughout the load.
  function stance(id,t){
    const bring=id?0:smooth(-.858,-.319,t)
    const launch=smooth(-.19,-.073,t)
    const tip=smooth(-.634,-.191,t)
    const rock=smooth(-1.98,-1.31,t)*smooth(-.914,-1.221,t)
    return [
      {x:id?-.046:-.023,z:-.016,dir:unit([.754,-.139-.25*tip-.363*launch+.135*rock,-.682]),
        lift:0},
      {x:id?-.309:mix(-.235,-.207,bring),z:id?.407:mix(.411,.072,bring),
        dir:unit([.98,-.135-.44*tip-.278*launch-.221*(id?0:1)*(1-rock)*(1-tip),-.14]),
        lift:.041*Math.sin(Math.PI*bring)}
    ]
  }
  function feet(p,t,mirror,last,goals,dt){
    if(!p.stroke?.routine||t>.331)return null
    const rising=stance(p.id,t)
    const [startX,startZ]=p.stroke.origin
    return rising.map((f,i)=>{
      const prior=last?.[i],goal=goals[i]
      const takeoff=i?(p.id?-.165:-.127):-.104
      const flight=smooth(takeoff,i?.078:.166,t)
      const kick=i?smooth(.041,.207,t):0
      const step=i?smooth(.214,.328,t):0
      const landing=i?.328:(p.id?.186:.163)
      const x=mix(startX+mirror[0]*mix(f.x,i?.13+.127*kick:-.088,flight),goal.x,step)
      const z=mix(startZ+mirror[2]*mix(f.z,i?.21+.247*kick:-.555,flight),goal.z,step)
      const roll=smooth(-.091,.103,t)*smooth(.293,.186,t)
      const shoe=i?unit([.314,-.827,-.426]):unit([.186,-.18-.704*roll,-.96])
      const dir=unit(blend(blend(f.dir,shoe,flight),goal.dir,step))
      const hop=clamp((t-takeoff)/(landing-takeoff))
      const ground=Math.sin(Math.PI*hop)*(i?.113+.346*kick:.119)
      const dx=goal.hip[0]-x,dz=goal.hip[2]-z
      const minHeight=goal.hip[1]-Math.sqrt(Math.max(.05,.89**2-dx*dx-dz*dz))
      const recovery=i?.045*smooth(.315,.273,t)*smooth(.213,.268,t):0
      const lift=Math.max(f.lift,mix(ground,goal.lift,step),recovery,minHeight-Rig.shoeFrame(dir).h)
      const locked=lift<.001,landed=locked&&prior&&!prior.locked
      return {x,z,dir,lift,locked,landed,age:prior&&prior.locked===locked?prior.age+dt:0,
        gx:x,gz:z,dx:0,dz:0,duration:.138}
    })
  }
  function palm(x,normal,cup=1){
    const a=unit(x,right),y=unit(cross(normal,a),[0,0,-1])
    return {x:a,y,z:unit(cross(a,y)),cup,follow:0,weight:1}
  }
  function seat(frame){
    return mad(mad(mul(frame.x,.031),frame.y,.002),frame.z,.043)
  }
  function ballHand(point,frame){
    return {...frame,off:sub(point,seat(frame))}
  }
  function mixHand(a,b,t){
    const x=unit(blend(a.x,b.x,t),b.x)
    const y=unit(reject(blend(a.y,b.y,t),x),b.y)
    return {x,y,z:unit(cross(x,y)),off:blend(a.off,b.off,t),cup:mix(a.cup,b.cup,t),
      follow:mix(a.follow,b.follow,t),weight:mix(a.weight,b.weight,t)}
  }
  // A pad on the fingers follows a point on the moving shirt or head.
  // Keep each landmark in its parent's frame while the shoulders roll.
  function adjustments(state,r,base){
    const {u,reach,plan}=state
    const t=u-firstTap
    if(!plan.rackets||t<=0||u>=reach)return base
    const {j,face,head,hip,chestRight:x,chestFront:z,chestUp:y}=r
    const skull=unit(cross(face,up)),crown=unit(cross(skull,face))
    const place=(o,a,b,c)=>mad(mad(mad(o,x,a),y,b),z,c)
    const facial=(a,b,c)=>mad(mad(mad(head,skull,a),crown,b),face,c)
    const touch=(point,along,normal,cup=.68)=>{
      const f=palm(along,normal,cup)
      return {...f,off:mad(mad(point,f.x,-.054),f.z,-.025)}
    }
    const tug=(out,h)=>touch(place(hip,-.131+out,h,-.126),mul(y,-1),z,.87)
    const sleeve=(side,extra)=>{
      const site=place(j[side<0?5:6],side*.013,-.047-extra,.083)
      return touch(site,mad(y,x,.61*side),mul(z,-1),.87)
    }
    const ear=(side,back)=>touch(facial(.101*side,.006+back*.36,.021-back),
      mad(crown,face,-.27),mul(skull,-side),.37)
    const brow=a=>touch(facial(a,.057,.096),mad(crown,skull,.73),mul(face,-1),.28)
    const free=(a,b,c)=>({...palm(mad(y,z,.87),mul(z,-1),.34),off:place(hip,a,b,c)})
    const keys=[
      [0,base],[.173,free(-.293,.086,.175)],[.342,free(-.251,-.046,-.067)],
      [.523,tug(.014,-.115)],[.644,tug(.004,-.079)],[.77,tug(-.041,-.123)],
      [.927,free(-.292,.129,.089)],[1.068,free(-.084,.365,.229)],
      [1.226,sleeve(1,0)],[1.336,sleeve(1,.041)],[1.464,free(-.015,.432,.248)],
      [1.614,sleeve(-1,0)],[1.72,sleeve(-1,.042)],[1.839,free(-.234,.538,.186)],
      [2.024,brow(-.068)],[2.217,brow(.058)],[2.355,brow(.084)],
      [2.518,ear(1,0)],[2.653,ear(1,.052)],[2.812,brow(.062)],
      [2.986,touch(facial(.002,.004,.121),crown,mul(face,-1),.84)],
      [3.073,touch(facial(-.009,-.017,.119),crown,mul(face,-1),.84)],
      [3.253,ear(-1,0)],[3.382,ear(-1,.051)],[3.582,free(-.319,.402,.218)],
      [3.84,free(-.29,.22,.241)],[4.16,base]]
    let k=1
    while(k<keys.length-1&&keys[k][0]<t)k++
    const [a,from]=keys[k-1],[b,to]=keys[k]
    const gesture=mixHand(from,to,smooth(a,b,t))
    return mixHand(base,gesture,smooth(reach-.035,reach-.414,u))
  }
  function hands(state,r){
    const {id,plan,u,t,reach,ready,tap,together,travel,set}=state
    const {end,handStart,rackets}=plan
    const phase=clamp((u-handStart)/handBeat,0,plan.hands-.00001)%1*handBeat
    const catching=clamp((u-end)/.174)
    const beat=2*Math.PI*(u-handStart)/handBeat
    const palmFlat=unit([.834,-.054,-.557])
    const roll=rackets?smooth(reach-.416,reach-.096,u):smooth(.01,.449,u)
    const turn=roll*(1-smooth(end+.021,end+.451,u))
    const down=rotate(up,palmFlat,Math.PI*turn)
    const airborne=phase<.482&&u>=handStart&&u<end
    const away=airborne?Math.sin(Math.PI*phase/.482):0
    const cradled=ballHand(setPoint(id),palm([.713,-.19,-.704],up))
    const point=bounceSpot(id)
    const handDrop=airborne?-.104*Math.sin(Math.PI*phase/.482)**.71:
      .064*Math.sin(Math.PI*clamp((phase-.482)/.152))
    const press=point.slice()
    press[1]+=u<handStart?.08*Math.sin(Math.PI*clamp((handStart-u)/.167)):
      u>end?.063*Math.sin(Math.PI*catching):handDrop
    press[2]-=.021*away
    let hand=ballHand(press,palm(palmFlat,down,1-.89*away))
    const serveIn=clamp((u-feedAt)/.13)
    const drop=ballHand(add(feed,[-.193*serveIn,.057*serveIn,-.053*serveIn]),palm(palmFlat,up,1-serveIn))
    if(rackets&&u<reach)hand=mixHand(drop,hand,smooth(firstTap,reach,u))
    hand=mixHand(hand,cradled,rackets?Math.max(travel,1-smooth(0,.341,u)):together)
    hand=adjustments(state,r,hand)
    // The crown of the frame passes under the hip during hand bounces.
    const hang=[id?.169:.166,.915+.014*Math.sin(beat-.6),id?.349:.366]
    const idle=unit([id?.205:.151,-.955,.283+.066*Math.cos(beat)])
    const lifted=1-Math.cos(2*Math.PI*tap)
    const tapping=unit([.425,-.059-.033*lifted,-.904])
    const power=rackets?smooth(0,.51,u)*smooth(reach-.028,reach-.413,u):0
    const centre=add(pad,[.012*lifted,Flight.R+.062*lifted-.018*Math.sin(2*Math.PI*tap),.014*lifted])
    const control=mad(centre,tapping,-Rig.BED)
    const setAxis=unit(id?[.281,-.724,-.618]:[.791,-.112,-.67])
    const setNormal=unit(reject([-.072,.96,-.293],setAxis))
    const settle=mad(mad(setPoint(id),setAxis,-.204),setNormal,-.041)
    const grip=blend(blend(hang,control,power),settle,together)
    grip[0]+=.096*4*together*(1-together)
    const readyAxis=rackets&&u<firstTap?setAxis:idle
    const axis=unit(blend(blend(readyAxis,tapping,power),setAxis,together))
    if(rackets&&u<firstTap)grip[1]+=.115*Math.sin(Math.PI*u/firstTap)
    const normal=unit(reject(blend(blend([.643,.091,-.74],up,power),setNormal,together),axis))
    const elapsed=u-firstTap
    const lift=rackets?smooth(.727,1.056,elapsed)*smooth(3.883,3.508,elapsed)*
      smooth(reach-.075,reach-.41,u):0
    const pull=rackets?smooth(.016,.38,elapsed)*smooth(.951,.754,elapsed)*
      smooth(reach-.075,reach-.41,u):0
    const side=mad(r.j[5],r.chestRight,-.231)
    const lowered=mad(mad(side,up,-.227),r.chestFront,-.12)
    const raised=mad(mad(r.j[5],r.chestFront,.309),up,-.24)
    const elbow=blend(lowered,raised,lift)
    return {grip,axis,normal,hand,set,elbow,guide:Math.max(lift,pull)*set}
  }
  function finish(frame,setup,off){
    const {x,y,z,cup,follow,weight}=mixHand({...frame,off},setup.hand,setup.set)
    const centre=add(off,seat({x,y,z}))
    return {x,y,z,cup,follow,weight,centre}
  }
  return {routine,shorten,phase,flight,feedBall,body,feet,hands,finish}
})()
