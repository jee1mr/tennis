"use strict";
// Captures use a canonical right-handed skeleton. Mirroring in court space
// also mirrors the footwork, shoulder turn, wrist path and racket.
const Rig = (() => {
  const {clamp,mix,smooth,add,sub,mul,dot,cross,mag,unit,mad,blend,reject,rotate,hinge}=V
  const up=[0,1,0],forward=[0,0,-1],right=[1,0,0]
  const clips={}
  for(const [key,[lead,source]] of Object.entries(motionData.clips)){
    const track=new Int16Array(Uint8Array.from(atob(source),v=>v.charCodeAt(0)).buffer)
    clips[key]={lead,track}
  }
  function sample(key,t) {
    const {lead,track}=clips[key]
    const at=clamp(lead+t*motionData.hz,0,track.length/63-1.00001)
    const offset=Math.floor(at)*63, f=at%1
    const read=k=>mix(track[offset+k],track[offset+k+63],f)*.001
    const j=[]
    for(let i=0;i<63;i+=3)j.push([read(i),read(i+1),read(i+2)])
    return j
  }
  function curve(list,t){
    if(t<=list[0][0])return list[0].slice(1)
    let i=1
    while(i<list.length&&list[i][0]<t)i++
    if(i>=list.length)return list.at(-1).slice(1)
    const a=list[Math.max(0,i-2)],b=list[i-1],c=list[i],d=list[Math.min(i+1,list.length-1)]
    const span=c[0]-b[0], u=(t-b[0])/span
    return [1,2,3].map(k=>mix(b[k],c[k],u*u*(3-2*u))+u*(1-u)*span*
      ((1-u)*(c[k]-a[k])/(c[0]-a[0])-u*(d[k]-b[k])/(d[0]-b[0])))
  }
  // Racket directions, from the dominant hand to the centre of the string bed.
  // The marker set ends at the fingers. Weight transfer and pronation are separate.
  const path={
    serve:[[-2.31,.74,-.65,-.16],[-2.014,.81,-.54,-.21],[-1.82,.76,-.62,-.178],[-1.6,.65,-.74,-.1],[-1.32,.61,-.79,-.12],[-1.22,.12,-.95,-.31],[-1.03,.66,-.71,.25],[-.82,.56,.32,.8],[-.63,.26,.95,.12],[-.38,.03,.94,.34],[-.25,-.13,.61,.82],[-.16,-.45,-.35,.78],[-.094,-.56,-.82,.25],[-.055,.16,-.36,.93],[-.03,.24,.48,.87],[0,.09,.98,-.14],[.04,.35,.2,-.93],[.104,.21,-.88,-.4],[.21,-.63,-.69,.34],[.37,-.78,-.44,.48],[.58,-.95,.2,-.27],[.7,-.35,.48,-.8]],
    drive:[[-.6,.8,.6,0],[-.42,.54,.79,.26],[-.25,.16,.58,.78],[-.155,.08,-.16,.98],[-.084,.32,-.51,.8],[-.045,.72,-.4,.59],[0,.99,-.04,-.09],[.055,.35,.54,-.76],[.12,-.53,.7,-.5],[.23,-.79,.57,.18],[.37,-.61,.4,.73],[.57,-.65,.73,-.2]],
    reverse:[[-.62,.76,.61,-.2],[-.33,.27,.84,.46],[-.17,.12,.09,.96],[-.093,.27,-.54,.85],[-.04,.79,-.49,.53],[0,.98,.02,-.09],[.05,.35,.76,-.53],[.101,-.62,.72,-.27],[.162,-.87,.43,.31],[.225,-.26,.31,.93],[.294,.57,.42,.72],[.36,.88,.45,-.13],[.445,.55,.78,-.29],[.56,.26,.72,-.65]],
    two:[[-.61,-.66,.7,.23],[-.42,-.18,.74,.65],[-.22,-.3,.12,.95],[-.12,-.41,-.21,.89],[-.055,-.77,-.28,.59],[0,-.98,.04,-.19],[.069,-.51,.57,-.64],[.16,.46,.81,-.33],[.24,.69,.66,.35],[.305,.75,.41,.47],[.395,.51,.75,-.28],[.53,-.23,.81,-.39]],
    one:[[-.62,-.89,.35,-.2],[-.35,-.43,.78,.45],[-.2,-.17,.63,.76],[-.12,-.27,-.16,.96],[-.065,-.46,-.43,.79],[0,-.99,-.04,-.1],[.05,-.26,.39,-.86],[.12,.63,.49,-.57],[.26,.76,.58,.36],[.43,.6,.71,.29],[.6,.45,.57,-.69]],
    cut:[[-.54,-.7,.71,0],[-.29,-.42,.84,.46],[-.17,-.42,.59,.76],[-.08,-.65,.43,.56],[0,-.97,.1,-.16],[.07,-.63,-.27,-.72],[.17,.1,-.45,-.91],[.33,.72,-.19,-.63],[.52,.67,.48,-.6]]
  }
  // A reverse forehand wraps back above the hitting shoulder. The recorded
  // drive finishes across the body, so redirect both wrist and elbow as the
  // racket rises. Coordinates are relative to the dominant shoulder.
  const reverseWrist=[[.04,.074,-.043,-.506],[.085,-.012,.201,-.53],
    [.129,-.114,.384,-.373],[.174,-.12,.479,-.201],[.229,-.055,.5,-.016],
    [.29,.095,.421,.018],[.365,.202,.246,-.1],[.453,.211,.044,-.311],
    [.549,.072,-.098,-.399],[.62,-.06,-.153,-.38]]
  // A slice drives forward under the ball. The disguised drop checks its
  // speed before impact and keeps the racket face open in a short finish.
  // Positions are offsets from contact, in metres, in the hitting frame.
  const sliceBed=[[-.24,-.48,.745,1.05],[-.155,-.326,.612,.934],
    [-.098,-.12,.442,.835],[-.055,-.045,.312,.657],[-.027,.011,.15,.362],
    [0,0,0,0],[.031,-.169,-.122,-.352],[.074,-.43,-.193,-.515],
    [.153,-.794,-.086,-.55],[.29,-1.17,.11,-.49],[.43,-1.12,.15,-.38]]
  const dropBed=[[-.245,-.57,.708,.945],[-.143,-.25,.533,.774],
    [-.086,-.106,.289,.467],[-.042,-.019,.135,.243],[0,0,0,0],
    [.046,-.082,-.075,-.176],[.091,-.129,-.097,-.205],[.188,-.215,-.048,-.24],
    [.324,-.283,.086,-.21],[.414,-.417,.16,-.14]]
  const sliceAxis=[[-.24,.37,.789,.448],[-.14,.55,.541,.69],
    [-.053,.78,.35,.543],[0,.94,.143,-.177],[.07,.35,-.14,-.91],
    [.153,.05,-.31,-.9],[.29,-.43,.1,-.72],[.43,-.57,.33,-.679]]
  const dropAxis=[[-.245,.37,.789,.448],[-.136,.663,.513,.563],
    [-.057,.885,.375,.28],[0,.94,.19,-.17],[.092,.815,.212,-.49],
    [.221,.683,.283,-.604],[.404,.481,.395,-.716]]
  function actionTime(s,time){
    const t=time-s.at
    if(s.early)return t+.137*smooth(-.31,-.122,t)
    if(!s.waiting&&s.goAt===undefined)return t
    // A player who prepares without committing keeps the racket back.
    const block=s.style==='volley'
    const startLoad=block?-.072:-.215,length=block?.051:.103
    const load=v=>v<=startLoad?v:startLoad+length*(1-Math.exp(-(v-startLoad)/length))
    if(s.waiting)return load(t)
    const start=s.goAt-s.at
    if(t<=start)return load(t)
    if(t>=0)return t
    return t+(load(start)-start)*smooth(0,start,t)
  }
  // The tossing hand turns from palm down on the dribble to palm up for
  // the toss. Define the ball seat and finger pose in this same frame.
  const releaseTime=id=>id===0?-1.07:-.958
  function tossFrame(id,t,off,wrist){
    const release=releaseTime(id)
    if(t>release+.378)return null
    const roll=smooth(-1.782,-1.535,t)
    const along=unit(sub(off,wrist))
    const flat=unit([along[0],0,along[2]],forward)
    const pitch=Math.asin(clamp(along[1],-.97,.97))*mix(.39,.73,roll)
    const x=mad(mul(flat,Math.cos(pitch)),up,Math.sin(pitch))
    const y=rotate(unit(cross(up,flat)),x,(roll-1)*Math.PI)
    const z=unit(cross(x,y))
    const cup=smooth(-2.188,-2.258,t)+smooth(-1.792,-1.698,t)*smooth(release+.033,release-.039,t)
    const follow=smooth(release-.037,release+.047,t)
    const centre=mad(mad(mad(off,x,.031+follow*.019),y,.002),z,.043)
    const weight=smooth(release+.378,release+.129,t)
    return {x,y,z,cup,follow,weight,centre}
  }
  function basis(p){
    return [p.end*(p.id===0?-1:1),1,p.end]
  }
  function clipFor(id,side,style,h){
    if(style==='serve'||style==='smash')return id===0?'serveL':'serveR'
    if(side>0)return h>1.20?'driveHigh':h<.86?'driveLow':id===0?'drive':'driveStep'
    if(['slice','drop','volley'].includes(style))return 'cut'
    if(id===1&&h<.73)return 'cut'
    if(id===1)return h>1.06?'oneHigh':'one'
    return h>1.02?'twoHigh':h<.89?'twoLow':'two'
  }
  function weight(s,t){
    if(!s)return 0
    if(s.style==='serve')return smooth(.69,.34,t)
    if(s.style==='drop')return smooth(-.58,-.18,t)*smooth(.477,.229,t)
    return smooth(s.style==='volley'?-.42:-.58,s.style==='volley'?-.105:-.18,t)*smooth(.61,.31,t)
  }
  // On serve returns the hop starts around impact, with the first foot
  // landing about 130 ms later. Use a smaller, earlier hop in a rally.
  function splitPhase(p,time){
    const start=p.split??-10
    return time-start-(p.returning?.059+.006*Math.sin(1.46*start+p.id):0)
  }
  function neutral(p,time){
    const a=time*3.1+p.id,phase=splitPhase(p,time)
    const split=Math.exp(-(((phase-.017)/.093)**2))
    const dip=Math.exp(-(((phase+.128)/.073)**2))+.84*Math.exp(-(((phase-.141)/.074)**2))
    const flex=.014*Math.cos(a*1.73)+.058*split-.038*dip
    const balance=.041*Math.sin(a*.79)+.013*Math.sin(2.3*a)
    const readiness=.017*Math.sin(a*1.13)+.02*split
    const width=(p.id?.336:.389)+.052*smooth(-.08,.078,phase)*smooth(.34,.146,phase)
    const y=(p.id?.872:.831)+flex, turn=.025*Math.sin(a)
    const j=[
      [turn,y+.66,-.31],[-.03,y+.68,-.30],[.03,y+.68,-.30],
      [-.078,y+.66,-.19],[.078,y+.66,-.19],
      [-.2,y+.508,-.182],[.2,y+.494,-.176],[-.285,y+.278,-.30],[.306,y+.263,-.29],
      [-.093,y+.334,-.527],[.086,y+.244,-.492],
      [-.114,y,0],[.114,y,0],
      [-.30,.49+flex,-.24],[.30,.49+flex,-.24],
      [-width,.10+split*.045,.005],[width,.10+split*.045,.018],
      [-width-.08,.04+split*.045,-.151],[-width+.027,.072+split*.048,.056],
      [width+.08,.04+split*.045,-.138],[width-.027,.072+split*.048,.069]
    ]
    for(let i=0;i<15;i++){
      j[i][0]+=balance*(i>12?.32:i>10?.74:1)
      if(i<11)j[i][2]+=readiness*(i>6?1.75:1)
      if(i>6&&i<11)j[i][1]+=.022*Math.cos(a*.86)
    }
    return j
  }
  const swapped=[0,2,1,4,3,6,5,8,7,10,9,12,11,14,13,16,15,19,20,17,18]
  // A cyclic section of the recovery sprint. Short side shuffles stay square.
  function stride(p,j,sx){
    const speed=Math.hypot(p.vx,p.vz),fraction=p.cycle%1
    if(speed<.04)return
    const moving=smooth(.05,1.9,speed)
    const dx=p.vx*sx/speed,dz=p.vz*p.end/speed
    // Retreat in a backpedal. Rotating a forward sprint by 180 degrees would
    // make the shoulders pass through each other when blending into ready.
    const run=smooth(1.8,4.45,speed)*(1-smooth(.21,.76,dz))
    const cs=.91*dx,sn=-Math.sqrt(1-cs*cs)
    const walk=sample('run',-.294+fraction*.538)
    const start=sample('run',-.294+((fraction+.5)%1)*.538)
    // Hide the seam by switching to the matching half stride with feet exchanged.
    const hip=blend(walk[11],walk[12]),other=blend(start[11],start[12])
    const blendWeight=smooth(.33,.47,Math.abs(fraction-.5))
    for(let k=0;k<j.length;k++){
      const side=k%2? -1:1
      const v=sub(walk[k],[hip[0],0,hip[2]]),u=sub(start[swapped[k]],[other[0],0,other[2]])
      u[2]*=-1
      const s=blend(v,u,blendWeight)
      const vx=k<13?cs:dx,vz=k<13?sn:dz
      const q=[s[0]*vx-s[2]*vz,s[1],s[0]*vz+s[2]*vx]
      if(k<11){
        const lean=.05*moving
        j[k][0]+=dx*lean;j[k][2]+=dz*lean
        j[k][1]+=moving*.04*Math.cos(fraction*4*Math.PI)
        if(k===7||k===8)q[2]-=.05
      }
      if(k>=13){
        const ss=k<17?side:k<19?-1:1
        const t=(fraction+(ss>0?.5:0))%1
        const x=t<.5?.25-t:-.25+.5*smooth(.5,1,t)
        const lift=t>.5?.16*Math.sin((t-.5)*Math.PI*2):0
        const factor=(k<=14?.52:1)*moving
        j[k][0]+=factor*(dx*x*1.35-ss*.085)
        j[k][2]+=factor*dz*x*1.35
        j[k][1]+=factor*lift
      }
      j[k]=blend(j[k],q,run*(k<11?.80:1))
    }
  }
  const BED=.446
  // Legal racket axes form a cone from the shoulder to the ball. At its
  // edge the arm is fully extended. Beyond that distance the player misses.
  function fitAxis(shoulder,point,wanted){
    const reach=sub(point,shoulder),d=Math.max(.01,mag(reach)),ray=unit(reach)
    const min=clamp((d*d+BED**2-.667**2)/(2*d*BED),-1,1)
    if(dot(wanted,ray)>=min)return wanted
    return mad(mul(ray,min),unit(reject(wanted,ray),up),Math.sqrt(Math.max(0,1-min*min)))
  }
  // Use a racket carry in the chest's moving frame. A runner's bare hand
  // can pump past the pocket. A tennis player needs the racket ahead of
  // the hips, with the head up and room for the other hand on the throat.
  function carry(p,time,shoulder,chestRight,w,t,rest){
    const speed=Math.hypot(p.vx,p.vz),sprint=smooth(1.31,4.19,speed)
    const next=p.receive,side=next?.side??0,back=side<0
    const until=next?next.at-time:9
    const see=smooth(.079,.22,time-p.split)
    const prepare=next&&next.front!=='smash'?see*smooth(back?1.03:.86,.49,until):0
    const before=t<0?smooth(-.203,-.376,t):0
    const guide=Math.max((1-w)*sprint,prepare*Math.max(before,1-w))*(1-rest)
    const two=p.id===0&&back
    const take=back?smooth(-.109,-.208,t):smooth(-.223,-.333,t)
    const cradle=mix(1-sprint,1,prepare)*Math.max(1-w,prepare*take)
    if(guide<.0001)return {guide:0,cradle}
    const right=unit([chestRight[0],0,chestRight[2]]),front=[right[2],0,-right[0]]
    const beat=Math.sin(p.cycle*Math.PI*2+.48)*sprint*(1-prepare*.81)
    const lateral=mix(.209+.033*beat,back?-.018:.109,prepare)
    const reach=mix(.317+.057*beat,.389,prepare)
    const drop=mix(-.239+.047*beat,back?-.158:-.177,prepare)
    const hand=add(mad(mad(shoulder,right,lateral),front,reach),[0,drop,0])
    const across=mix(.153+.166*beat,back?(two?-.62:-.462):.063,prepare)
    const tip=mad(mad(mul(right,across),front,.722-.335*prepare),up,.573+.215*prepare+.069*beat)
    return {guide,cradle,hand,axis:unit(tip)}
  }
  function pathFor(s,id){
    if(!s)return 'drive'
    if(s.style==='serve'||s.style==='smash')return 'serve'
    if(['volley','slice','drop'].includes(s.style))return 'cut'
    if(s.side>0)return s.style==='top'&&id===0?'reverse':'drive'
    return id===0?'two':'one'
  }
  // Change wrist speed through impact without shifting foot plants.
  function swingClock(s,t){
    if(!s)return t
    const paceScale=.83+.27*(s.pace??.68)
    const fast=s.style==='serve'?1.52:s.style==='smash'?1.49:
      s.style==='volley'?.73:s.style==='drop'?.63:s.style==='lob'?.93:
      s.style==='slice'?1.12:s.side>0?(s.clip==='driveStep'?1.34:1.55):(s.clip.startsWith('one')?1.31:1.68)
    const u=s.style==='volley'?t*.68:t
    // The ball takes momentum out of the racket at impact. Let the arm
    // continue through the stroke without overtaking a slower lob.
    const check=s.style==='smash'?.43:s.style==='top'?(s.side<0?.35:.314):.254
    const loss=t<=0?0:s.style==='lob'?.58:s.style==='serve'?.124:
      ['smash','top','flat'].includes(s.style)?check:0
    const carryThrough=s.style==='lob'?.091:.055
    return u*(1+(fast*paceScale-1)*Math.exp(-((u/.067)**2)))*
      (1-loss*Math.exp(-((u/carryThrough)**2)))
  }
  function prepared(s,time){
    return s?.start===undefined?1:smooth(s.start,Math.max(s.start+.001,Math.min(s.at-.02,s.start+.18)),time)
  }
  // Interpolate shoulder and hip turns as angles. If a player sets up for
  // an inside-out forehand while running the other way, a Cartesian blend
  // can shrink the span to zero and turn the chest upside down for a frame.
  function turn(a,b,w){
    const x=unit(a,right),y=unit(b,right)
    const yaw=mix(Math.atan2(x[2],x[0]),Math.atan2(y[2],y[0]),w)
    const rise=mix(x[1],y[1],w)
    const width=Math.sqrt(Math.max(0,1-rise*rise))
    return mul([Math.cos(yaw)*width,rise,Math.sin(yaw)*width],mix(mag(a),mag(b),w)*.5)
  }
  function volleyStance(raw,s,t){
    // A block volley starts with the racket above the wrist. Bend the
    // leading knee for a low pickup rather than reaching down from upright.
    const side=s.side,low=smooth(.99,.25,s.point[1]),high=smooth(1.15,1.95,s.point[1])
    const step=smooth(-.238,-.024,t),finish=smooth(.026,.193,t)
    const root=blend(raw[11],raw[12]),chest=blend(raw[5],raw[6])
    const hip=[side*(step-.52)*.131,.845-low*.174+high*.072+.022*finish,.079-.153*step]
    const centre=add(hip,[side*(.151+.068*low),.502-.051*low,-.123-.034*low])
    const yaw=side===1?-.63+.32*finish:1.05-.19*finish
    const span=rotate(right,up,yaw),pelvis=rotate(right,up,yaw*.69)
    for(let k=0;k<11;k++)raw[k]=add(centre,sub(raw[k],chest))
    const lead=side>0?0:1
    for(let i=0;i<2;i++){
      const sign=i?1:-1
      raw[5+i]=mad(centre,span,.195*sign)
      raw[11+i]=mad(hip,pelvis,.112*sign)
      const stride=i===lead?1:-1
      const along=stride===1?step:1-finish
      const foot=[sign*(.273-.135*along)+side*.12*step,.106,
        -stride*(.199+.16*along+low*.088)-.029]
      const lift=i===lead?Math.sin(step*Math.PI)*.112:finish*.085
      foot[1]+=lift
      const direction=unit([side*.25+sign*.2,-.125-(i===lead?0:finish*.51),-1])
      raw[15+i]=foot
      raw[17+i*2]=mad(mad(foot,up,-.033),direction,.181)
      raw[18+i*2]=mad(mad(foot,up,-.033),direction,-.066)
      const knee=add(hip,[.17*sign,-.357,-.246-.126*stride])
      raw[13+i]=blend(add(sub(raw[13+i],root),hip),knee,.81)
    }
  }
  function body(p,time){
    const mirror=basis(p)
    const s=p.stroke,t=s?actionTime(s,time):5,
      w=weight(s,t)*prepared(s,time)*(s?.waiting?smooth(.35,-.012,time-s.at):1), serve=s?.style==='serve',
      overhead=serve||s?.style==='smash', volley=s?.style==='volley',
      slice=s&&['slice','drop','volley'].includes(s.style)
    const j=neutral(p,time)
    stride(p,j,mirror[0])
    // Lean into acceleration and sit into a stop. Translate from the hips
    // up, so the stance can bear the load as the upper body changes course.
    const ax=(p.ax||0)*mirror[0],az=(p.az||0)*mirror[2]
    const brake=clamp(-(p.vx*(p.ax||0)+p.vz*(p.az||0))/53)
    const force=clamp(Math.hypot(ax,az)/19)
    for(let k=0;k<15;k++){
      const arm=k<5?.0066:k<11?.005:k<13?.0022:.0011
      j[k][0]+=arm*ax;j[k][2]+=arm*az
      j[k][1]-=(.048*brake+.018*force)*(k<13?1:.46)
    }
    const hitTime=swingClock(s,t)
    const change=s?.from?smooth(s.changed,Math.min(s.at,s.changed+.131),time):1
    if(w>0){
      const carve=slice&&!volley,soft=s.style==='drop'
      // Don't uncoil the shoulders into a full drive after taking pace off.
      const finish=soft?.056*Math.tanh(t/.068):.152*Math.tanh(t/.165)
      const raw=sample(s.clip,volley?clamp(t*.56,-.105,.107):carve&&t>0?finish:t)
      if(!carve&&Math.abs(hitTime-t)>.00006){
        const quicker=sample(s.clip,volley?clamp(hitTime,-.106,.089):hitTime)
        for(let i=7;i<=10;i++)raw[i]=quicker[i]
      }
      if(change<1){
        const old=sample(s.from.clip,t)
        for(let i=0;i<raw.length;i++)raw[i]=blend(old[i],raw[i],change)
      }
      if(volley)volleyStance(raw,s,t)
      else if(!overhead&&s.point&&(carve||s.side<0&&p.id===1)){
        const load=(carve?.119:.104)*smooth(carve?.825:.591,.277,s.point[1])*smooth(.386,.067,Math.abs(t))
        for(let i=0;i<15;i++)raw[i][1]-=load*(i<13?1:.42)
      }
      const root=blend(raw[11],raw[12])
      // Keep the recorded last step and follow-through. The game controls
      // the approach farther from contact, where the distance is variable.
      // Reduce the captured approach translation while the simulation is
      // already moving the player onto the ball. Keep the final weight shift.
      const running=smooth(.25,3.86,Math.hypot(p.vx,p.vz))
      const stay=serve?1:smooth(.42,.13,Math.abs(t))*(1-.78*running*smooth(.012,.109,-t))
      const remove=[root[0]*(1-stay),0,root[2]*(1-stay)]
      for(let k=0;k<j.length;k++){
        if(w<1&&(k===5||k===11||k===3)){
          const span=turn(sub(j[k+1],j[k]),sub(raw[k+1],raw[k]),w)
          const centre=blend(blend(j[k],j[k+1]),sub(blend(raw[k],raw[k+1]),remove),w)
          j[k]=sub(centre,span);j[++k]=add(centre,span)
        }else j[k]=blend(j[k],sub(raw[k],remove),w)
      }
    }
    const setup=serve?Service.phase(p,t):null
    if(setup)Service.body(j,setup)
    if(serve&&(s.kick||s.cut)){
      const coil=smooth(-.865,-.31,t)*smooth(-.015,-.195,t)
      const turn=(s.kick*.122-s.cut*.052)*coil
      const hip=blend(j[11],j[12])
      for(let k=0;k<11;k++){
        j[k]=add(hip,rotate(sub(j[k],hip),[0,0,1],turn))
        j[k][2]+=.53*turn
      }
    }
    const rest=p.finish?smooth(.18,1.03,time-p.finish.at):0
    if(rest>0){
      const v=time-p.finish.at
      const cheer=p.finish.celebrate?smooth(.36,.81,v)*smooth(1.65,1.13,v):0
      for(let k=0;k<13;k++){
        j[k][1]+=.116*rest
        j[k][0]+=.044*rest
        if(k<7)j[k][2]+=.099*rest
      }
      j[7]=blend(j[7],[-.326,1.14,.047],rest)
      j[9]=blend(j[9],blend([-.281,.882,-.065],[-.248,1.284,-.236],cheer),rest)
      j[8]=blend(j[8],[.315,1.14,-.01],rest)
      j[10]=blend(j[10],[.326,.89,-.195],rest)
      for(let i=0;i<2;i++){
        const d=(i?-.17:.102)*rest
        for(const k of [13+i,15+i,17+i*2,18+i*2])j[k][0]+=d
      }
    }
    return {j,mirror,s,t,w,hitTime,serve,overhead,volley,slice,change,rest,setup}
  }
  // Use the same outsole geometry for contact and rendering. The ankle
  // lifts as a player pivots onto the toe, then rises further in flight.
  function shoeFrame(dir){
    const x=unit(cross(dir,up),right)
    const z=unit([-dir[0],clamp(-dir[1]-.14,-.48,.90),-dir[2]])
    const y=unit(cross(z,x))
    const h=.064*z[1]+Math.max(.098*y[1]+.109*Math.abs(z[1]),.092*y[1]+.15*Math.abs(z[1]))
    return {x,y,z,h}
  }
  function footGoal(p,j,mirror,i){
    const toe=j[17+2*i],heel=j[18+2*i]
    const dir=unit(sub(toe,heel),forward)
    const ankle=j[15+i],hip=j[11+i]
    const {h}=shoeFrame(dir)
    // A raised ankle does not mean that the toes have left the court.
    const toeClear=toe[1]-.046,heelClear=heel[1]-.057
    const clear=Math.max(0,Math.min(ankle[1]-h,toeClear,heelClear))
    const lead=.055*smooth(1.14,4.2,Math.hypot(p.vx,p.vz))
    return {x:p.x+ankle[0]*mirror[0]+p.vx*lead,z:p.z+ankle[2]*mirror[2]+p.vz*lead,dir,
      lift:clear*smooth(.009,.052,clear),hip:[p.x+hip[0]*mirror[0],hip[1],p.z+hip[2]*mirror[2]]}
  }
  // A planted shoe belongs to the court, not the moving pelvis. Keep its
  // position until toe-off, then take a small step to the next captured pose.
  // State advances only in simulation ticks. A replay never solves new steps.
  function plant(goal,last,dt,release){
    const {x,z,dir,lift,hip}=goal
    if(!last)return {x,z,dir,lift,locked:lift<.018,age:.2,gx:x,gz:z,dx:0,dz:0}
    let age=last.age+dt,locked=last.locked,from=last.from,duration=last.duration??.137
    const dx=mix(last.dx,clamp((x-last.gx)/dt,-8,8),.436)
    const dz=mix(last.dz,clamp((z-last.gz)/dt,-8,8),.436)
    if(locked&&release){
      locked=false;age=dt;from=[last.x,last.z];duration=goal.duration??.137
    }
    // Turn the toes chiefly during flight. Limit yaw separately from heel
    // pitch, even in a crossover where the two goal axes are almost opposed.
    const before=Math.atan2(last.dir[0],-last.dir[2])
    const angle=Math.atan2(dir[0],-dir[2])-before
    const planted=last.lift<.018
    const limit=dt*(planted?.99+2.5*smooth(-.184,-.595,last.dir[1]):22.4)
    const yaw=before+clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*dt*(locked?12:42),-limit,limit)
    const angle0=Math.asin(clamp(last.dir[1],-.98,.98))
    const rate=dt*(planted?6.7:16.9)
    const step=dt*(locked?13:36)*(Math.asin(clamp(dir[1],-.92,.48))-angle0)
    let pitch=angle0+clamp(step,-rate,rate)
    const direction=()=>[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)]
    let axis=direction()
    let u=last.x,w=last.z,y=0,landed=false
    if(!locked){
      if(goal.by!==undefined)duration=clamp(Math.min(duration,age+goal.by),.059,.182)
      const phase=clamp(age/duration)
      y=Math.max(lift,(goal.split?.036:.071)*Math.sin(phase*Math.PI)**.84)
      const k=from?smooth(.078,.891,phase):1
      // Reach for the point where the shoe will land. Chasing a moving
      // target right up to touchdown makes the foot skid under the hips.
      const ahead=Math.min(.051,Math.max(0,duration-age))*smooth(.08,.026,lift)
      const tx=from?mix(from[0],x+dx*ahead,k):x,tz=from?mix(from[1],z+dz*ahead,k):z
      const f=clamp(dt*11.2/Math.max(.0001,Math.hypot(tx-u,tz-w)))
      u=mix(u,tx,f);w=mix(w,tz,f)
      if(f<1)y=Math.max(.04,y)
      if(phase===1&&lift<.029&&f===1){
        landed=true;locked=true;age=0;y=0;from=null
      }
    }
    // Preserve leg length when braking from a sprint. During push-off the
    // trailing ankle can rise before the toe leaves the surface.
    const horizontal=Math.hypot(hip[0]-u,hip[2]-w)
    let h=shoeFrame(axis).h
    const need=hip[1]-Math.sqrt(Math.max(.12,.908**2-horizontal**2))
    if(need>h+y+.012&&axis[1]<.06){
      const roll=clamp((need-h-y)*4.9,0,.38)
      pitch=Math.max(-1.026,angle0-rate,pitch-roll)
      axis=direction()
      h=shoeFrame(axis).h
    }
    const high=need-h
    if(high>y){
      const residual=Math.max(0,high-y-.052)
      const shift=clamp(residual/Math.max(.08,horizontal),0,.34)
      u=mix(u,hip[0],shift);w=mix(w,hip[2],shift)
      y=Math.max(y,Math.min(high,y+.052))
    }
    return {x:u,z:w,lift:y,dir:axis,locked,age,from,landed,duration,gx:x,gz:z,dx,dz}
  }
  function stance(p,s,t,w,goals,mirror){
    // Find the loading foot from the captured stroke. Ground it at the
    // predicted shot position while the trailing leg can step through.
    if(!s?.base||w<.14||s.style==='smash'||t<-.342||t>.205)return
    const raw=sample(s.clip,0)
    const block=s.style==='volley'
    if(block)volleyStance(raw,s,0)
    const main=block?(s.side>0?0:1):['drive','driveStep'].includes(s.clip)?0:1
    const goal=goals[main],ankle=raw[15+main]
    const goalX=s.base[0]+ankle[0]*mirror[0],goalZ=s.base[1]+ankle[2]*mirror[2]
    const range=Math.hypot(goalX-goal.hip[0],goalZ-goal.hip[2])
    const grounded=s.clip!=='driveHigh'||block
    const weight=smooth(-.308,-.136,t)*smooth(.192,.077,t)*smooth(.815,.583,range)
    goal.x=mix(goal.x,goalX,weight);goal.z=mix(goal.z,goalZ,weight)
    if(weight<.1||!grounded)return
    goal.lift*=1-weight
    goal.by=Math.max(0,-t-.029)
    goal.pin=t>=-.092&&t<.081&&range<.643
    goal.set=t>-.263&&t<-.09
  }
  function feet(p,time,dt){
    const {j,mirror,s,w,t}=body(p,time)
    const goals=[0,1].map(i=>footGoal(p,j,mirror,i))
    const last=p.feet
    if(s?.style==='serve'){
      const service=Service.feet(p,t,mirror,last,goals,dt)
      if(service)return service
    }
    const speed=Math.hypot(p.vx,p.vz),running=speed>3.56
    const phase=splitPhase(p,time)
    const split=phase>=-.041&&phase<.193&&w<.38&&!running
    stance(p,s,t,w,goals,mirror)
    if(split)for(const [i,g] of goals.entries()){
      const dx=p.read?.[0]??0,dz=p.read?.[2]??0
      const outside=dx*mirror[0]*(i?1:-1)<0
      const lead=outside!==((p.returning||Math.abs(dx)<.61)&&Math.sin(p.split*3.18+p.id)<-.346)
      const land=lead?.069:.096
      g.split=true;g.duration=.143;g.by=Math.max(0,land-phase)
      g.push=phase<-.006
      if(phase>=0){
        const pre=smooth(0,.063,phase)
        g.x-=pre*dx*.073;g.z-=pre*dz*.093
        g.lift*=smooth(land,land-.063,phase)
        if(outside&&phase>=land-.016)g.pin=true
      }
    }
    const jump=split||goals.every(v=>v.lift>.025)&&j[11][1]+j[12][1]>1.768
    const priority=goals.map(({x,z,hip,lift},i)=>{
      const prev=last?.[i]
      if(!prev?.locked)return 0
      const span=Math.hypot(hip[0]-prev.x,hip[1]-shoeFrame(prev.dir).h,hip[2]-prev.z)
      const dist=Math.hypot(x-prev.x,z-prev.z)
      const stretch=Math.max(0,span-.925)
      const urgent=stretch>.049&&dist>.098
      const g=goals[i]
      if(g.pin&&!urgent)return 0
      if(g.push||jump&&!split||urgent)return 2+stretch
      if(g.set&&dist>.109&&prev.age>.049)return .95
      if(prev.age<.107||dist<.196&&lift<.037)return 0
      const other=last[1-i]
      if(!other.locked&&((!running&&!jump)||other.age<.114)&&stretch<.027)return 0
      return lift+dist*.3+stretch
    })
    const result=goals.map((g,i)=>{
      let move=priority[i]>0&&(priority[i]>=priority[1-i]||priority[i]>1)
      if(move&&!jump&&!running&&priority[i]<2){
        const other=last[1-i]
        if(!other.locked&&other.age<.138)move=false
        if(priority[i]===priority[1-i]&&i===1)move=false
      }
      return plant(g,last?.[i],dt,move)
    })
    // A crossover can pass in front of the other shoe, never through it.
    // Move the swinging foot around the planted one in the plane of the court.
    const [a,b]=result,dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz)
    const clear=Math.abs(a.lift+shoeFrame(a.dir).h-b.lift-shoeFrame(b.dir).h)
    const room=.194*smooth(.192,.076,clear)
    if(d<room){
      const wx=a.locked&&!b.locked?0:b.locked&&!a.locked?1:.5
      const ux=d>.001?dx/d:mirror[0],uz=d>.001?dz/d:0
      a.x-=ux*(room-d)*wx;a.z-=uz*(room-d)*wx
      b.x+=ux*(room-d)*(1-wx);b.z+=uz*(room-d)*(1-wx)
    }
    if(last)for(const [i,f] of result.entries()){
      const old=last[i]
      // Set down on the court before the next push. Keep the sole in the
      // air during fast travel, and never drag a planted shoe after contact.
      const dist=Math.hypot(old.x-f.x,old.z-f.z)
      if(!f.locked)f.lift=Math.max(f.lift,.021,.045*smooth(.42,3.62,dist/dt))
      if(old.lift<.018&&f.lift<.018){
        f.x=old.x;f.z=old.z
      }else if(dist>dt*12.1){
        const gain=dt*12.1/dist
        f.x=mix(old.x,f.x,gain);f.z=mix(old.z,f.z,gain)
        f.locked=false;f.landed=false;f.lift=Math.max(.03,f.lift)
      }
      f.lift=clamp(f.lift,old.lift-dt*4.5,old.lift+dt*4.5)
    }
    return result
  }
  function pose(p,time,ball,dt=0){
    const last=dt?p.joints:null
    const exact=!dt&&p.joints?.time===time&&p.joints.stroke===p.stroke?p.joints:null
    const {j,mirror,s,t,w,hitTime,serve,overhead,volley,slice,change,rest,setup}=body(p,time)
    const local=([x,y,z])=>[(x-p.x)*mirror[0],y,(z-p.z)*mirror[2]]
    const world=([x,y,z])=>[x*mirror[0]+p.x,y,z*mirror[2]+p.z]
    const pathKey=pathFor(s,p.id)
    // Bend from the waist for low balls and lead with the shoulder on a
    // stretch. Legs remain in the recorded stance.
    if(s?.point&&w>0&&!serve){
      const target=local(s.point)
      const deviation=sub(target,j[6])
      const excess=clamp(mag(deviation)-1.035,0,.17)
      const fold=mul(unit(deviation),excess*smooth(.26,.045,Math.abs(t)))
      for(let k=0;k<11;k++)j[k]=mad(j[k],fold,k<5?.65:1)
    }
    const hipAxis=unit(sub(j[12],j[11]))
    const hip=blend(j[11],j[12]),shoulder=blend(j[5],j[6])
    const chestRight=unit(sub(j[6],j[5])),chestUp=unit(sub(shoulder,hip))
    const chestFront=unit(cross(chestUp,chestRight))
    // Give the torso a constant breadth across marker sets.
    for(let i=0;i<2;i++){
      j[5+i]=mad(shoulder,chestRight,i?.195:-.195)
      j[11+i]=mad(hip,hipAxis,i?.112:-.112)
    }
    let gaze=ball?unit(sub(local(ball),mad(shoulder,up,.205))):forward
    if(s?.point&&w>0&&!overhead){
      const fix=unit(sub(local(s.point),mad(shoulder,up,.23)))
      const focus=smooth(-.238,-.053,t)*smooth(p.id?.307:.235,.08,t)
      gaze=unit(blend(gaze,fix,focus*w))
    }
    const look=unit([clamp(gaze[0],-.85,.85),clamp(gaze[1],-.58,.89),Math.min(-.32,gaze[2])])
    const eyeLine=unit(sub(j[4],j[3]),right)
    const captured=unit([eyeLine[2],.03,-Math.max(.22,eyeLine[0])])
    let face=unit(blend(look,captured,w*(serve?.15:.49)))
    if(setup){
      const down=unit([.395,-.704,-.605])
      const inspect=smooth(-2.05,-1.756,t)
      face=unit(blend(face,blend(down,[.064,.061,-.986],inspect),setup.set))
    }
    if(overhead){
      const gazeUp=unit([.108,.79,-.66])
      const linger=smooth(-.39,-.16,t)*smooth(.199,.035,t)
      face=unit(blend(face,gazeUp,linger*.84))
    }
    if(rest>0)face=unit(blend(face,[.091,p.finish.win?.03:-.47,-.97],rest*.86))
    const neck=add(mad(shoulder,chestUp,.186),mul(chestFront,.037))
    const head=add(neck,mul(unit(add(up,mul(face,.35))),.057))
    const routine=setup?.set?Service.hands(setup,{j,head,hip,face,chestUp,chestRight,chestFront}):null
    const held=[p.id?-.388:-.328,.55+.042*Math.sin(time*2.91),-.83]
    function direction(at){
      let a=curve(path[pathKey],at)
      if(serve&&(s.kick||s.cut)){
        const brush=smooth(-.335,-.075,at)*smooth(.459,.204,at)
        const snap=smooth(-.029,.067,at)
        a[0]+=brush*(s.kick*(snap*.744-.254)+s.cut*(.113-.454*snap))
        a[1]+=brush*(s.kick*.186-s.cut*.078)*snap
        a[2]+=brush*(s.kick*.16-s.cut*.085)
      }
      if(slice&&s.side>0)a[0]*=-1
      if(volley){
        const through=smooth(-.082,.16,at)
        a=blend(a,[s.side*(.81-through*.16),.58-.31*through,.061-through*.31],.83)
      }
      if(change<1){
        const priorKey=pathFor(s.from,p.id)
        const before=curve(path[priorKey],at)
        if(priorKey==='cut'&&s.side>0)before[0]*=-1
        a=blend(before,a,change)
      }
      return unit(a)
    }
    let axis=unit(held),double=0
    const transition=4*w*(1-w)
    if(w>0){
      if(pathKey==='two')double=w
      // Take the racquet around the body during the change from a running
      // carry to a backswing. Opposing directions meet in front of the hips.
      axis=unit(mad(blend(axis,direction(hitTime),w),forward,.51*transition))
    }
    if(rest>0)axis=unit(blend(axis,[.386,-.795,-.475],rest))
    // The hand wraps around the bevel at the base of the grip.
    let grip=mad(j[10],unit(sub(j[10],j[8])),.078)
    if(transition>0){
      const takeback=t>0?forward:overhead?right:unit([s.side*.879,0,-.476])
      grip=mad(grip,takeback,(overhead?.28:t<0?.238:.159)*transition)
    }
    const run=carry(p,time,shoulder,chestRight,w,t,rest)
    if(run.guide){
      grip=blend(grip,run.hand,run.guide)
      axis=unit(blend(axis,run.axis,run.guide))
    }
    const fit=w*smooth(volley?.21:.146,.012,Math.abs(t))
    const align=(a,k)=>s.face?unit(blend(a,unit(reject(a,s.face),a),k)):a
    if(volley&&w>0){
      // Punch through the ball with a compact takeback. Guide the string
      // bed, solve the grip from it, and leave an unreachable ball untouched.
      const target=local(s.point),height=target[1]
      const advance=Math.tanh(t/.081)
      const punch=advance*(s.touch?.152:.283)
      const faceUp=mix(-.41,.62,smooth(.31,1.67,height))
      const targetAxis=unit([s.side*(.88-.14*advance),faceUp-.12*advance,-.11-.24*advance])
      const centre=add(target,[s.side*(-.078*advance+.046*advance*advance),
        -.069*advance+.05*advance*advance,-punch])
      const guide=fitAxis(j[6],centre,align(targetAxis,fit*.84))
      const set=w*smooth(.36,.076,Math.abs(t))
      axis=unit(blend(axis,guide,set))
      grip=blend(grip,mad(centre,guide,-BED),set)
    }else if(slice&&w>0){
      const soft=s.style==='drop',side=s.side,target=local(s.point)
      const low=smooth(.93,.33,target[1]),high=smooth(1.14,1.58,target[1])
      const pace=1+((s.pace??.64)-.64)*(soft?.07:.26)
      const at=t*(1+(pace-1)*Math.exp(-((t/.091)**2)))
      const coord=curve(soft?dropBed:sliceBed,at),angle=curve(soft?dropAxis:sliceAxis,at)
      angle[0]*=side
      angle[1]+=(-.45*low+.169*high)*smooth(.256,.045,Math.abs(t))
      coord[0]*=side
      coord[1]*=coord[1]<0?1-.65*low:1-.48*high
      const reset=[side>0?1.043:p.id===0?-.84:-.91,target[1],-.46]
      const centre=add(blend(target,reset,smooth(.043,.219,Math.abs(t))),coord)
      const guide=fitAxis(j[6],centre,align(unit(angle),fit*.83))
      const set=w*change*smooth(-.337,-.166,t)*smooth(.47,.247,t)
      axis=unit(blend(axis,guide,set))
      grip=blend(grip,mad(centre,guide,-BED),set)
    }else if(w>0&&s.point){
      const target=local(s.point)
      // Correct the *whole arc* with a single offset estimated at t=0.
      // Pulling every frame towards the target would stall the strings at impact.
      const ref=sample(s.clip,0)
      const g0=mad(ref[10],unit(sub(ref[10],ref[8])),.078)
      const initial=direction(0),smash=s.style==='smash'
      const wanted=smash?unit([.326,.945,-.07]):
        unit(blend(initial,unit(sub(target,g0)),overhead?.44:.78))
      const raw=grip
      const residual=fitAxis(j[6],target,align(wanted,smash?.97:.83))
      const pivot=unit(cross(initial,residual))
      axis=rotate(axis,pivot,Math.acos(clamp(dot(initial,residual),-1,1))*fit)
      const adjust=sub(mad(target,residual,-BED),g0)
      grip=mad(raw,adjust,fit*Math.min(1,(smash?.64:.509)/Math.max(.00001,mag(adjust))))
      // At the actual impact evaluate exactly on the root sample, accounting
      // for the forward bend. Keep the continuous trajectory on either side.
      const shoulderDelta=sub(shoulder,blend(ref[5],ref[6]))
      grip=mad(grip,shoulderDelta,-fit*smooth(.045,0,Math.abs(t)))
    }
    function within(hand,shoulder){
      const span=sub(hand,shoulder)
      return mag(span)>.682?mad(shoulder,unit(span),.682):hand
    }
    if(routine){
      grip=blend(grip,routine.grip,routine.set)
      axis=unit(blend(axis,routine.axis,routine.set))
    }
    if(pathKey==='reverse'&&t>.028){
      const loop=smooth(.028,.119,t)*smooth(.58,.364,t)
      grip=blend(grip,add(j[6],curve(reverseWrist,t)),loop)
      const pole=add(j[6],[.247,.135,-.296])
      j[8]=blend(j[8],pole,loop)
    }
    if(w>0&&!overhead&&!slice){
      // The hand path acts independently of racket tilt.
      const draw=s.style==='top'?1.04:s.style==='lob'?2.92:-1.78
      grip[1]+=draw*t*Math.exp(-((t/.073)**2))*w
      if(s.style==='lob'){
        // Sweep up and across on a lob. A full drive's forward extension
        // can hit a slow, steep ball a second time on the follow-through.
        const lift=smooth(.009,.143,t)*smooth(.496,.278,t)
        grip[1]+=.148*lift
        if(t>0&&t<.217){
          const bed=add(local(s.point),[-.51*s.side*smooth(0,.122,t),
            .779*Math.tanh(t/.125)+.144*lift,-.429*Math.tanh(t/.088)])
          const guide=fitAxis(j[6],bed,axis)
          const take=smooth(0,.021,t)*smooth(.154,.051,t)
          axis=unit(blend(axis,guide,take))
          grip=blend(grip,mad(bed,guide,-BED),take)
        }
      }
      if(pathKey==='two'&&t>.14){
        const lift=smooth(.14,.25,t)*smooth(.52,.285,t)
        grip[1]+=.116*lift
        grip[0]+=.055*lift
      }
    }
    if(serve&&(s.kick||s.cut)){
      const unwind=smooth(.008,.094,t)*smooth(.47,.257,t)
      grip[0]+=unwind*(s.kick*.244-s.cut*.127)
      grip[1]+=unwind*(s.kick*.084-s.cut*.046)
    }
    grip=within(grip,j[6])
    // Keep the grip outside the ribcage when a sprint blends into a takeback.
    // Near contact the string-bed constraint has priority.
    if(Math.abs(t)>.065){
      const level=dot(sub(grip,hip),chestUp)
      const centre=blend(hip,shoulder,clamp(level/mag(sub(shoulder,hip))))
      const ray=sub(grip,centre)
      const around=dot(ray,chestRight),ahead=dot(ray,chestFront)
      const depth=Math.hypot(around*.79,ahead,dot(ray,chestUp))
      if(depth<.209&&!routine){
        const outward=unit(add(mul(chestRight,around+.045),mul(chestFront,Math.max(.052,ahead))),chestFront)
        grip=within(mad(grip,outward,(.209-depth)*smooth(.065,.143,Math.abs(t))),j[6])
      }
    }
    if(last&&Math.abs(t)>.09){
      const turn=Math.acos(clamp(dot(axis,last.axis),-1,1))
      const bound=34*dt
      if(turn>bound)axis=rotate(last.axis,unit(cross(last.axis,axis)),bound)
    }
    if(Math.abs(t)>.094){
      const ray=sub(head,grip),along=clamp(dot(ray,axis),0,BED+.134)
      const offset=sub(mul(axis,along),ray)
      if(along>.082&&mag(offset)<.243){
        const outward=unit(offset,forward)
        axis=unit(mad(axis,outward,(.243-mag(offset))/Math.max(.17,along)))
      }
    }
    if(exact)axis=exact.axis
    const rimLow=grip[1]+axis[1]*BED-Math.hypot(axis[1]*.163,.124)-.016
    if(rimLow<0)grip=within(mad(grip,up,-rimLow),j[6])
    const tip=mad(grip,axis,BED)
    const pitch=s?.style==='lob'?.265:s?.style==='top'?-.116:
      (s?.style==='drop'||s?.touch)?.385:slice?.26:-.042
    const aim=s?.face?blend([0,pitch,-1],s.face,fit*.875):[0,pitch,-1]
    const normal0=unit(reject(aim,axis),right)
    const twist=w>0?clamp(t*6,-1,1)*(s.side>0?1:-1)*(slice?.42:1.04):0
    let normal=rotate(normal0,axis,twist)
    if(routine)normal=unit(reject(blend(normal,routine.normal,routine.set),axis),normal)
    if(exact)normal=unit(reject(exact.normal,axis),normal)
    else if(last){
      const old=unit(reject(last.normal,axis),normal)
      // A string bed is double-sided. Take the shorter turn into the new plane.
      if(dot(old,normal)<0)normal=mul(normal,-1)
      const turn=Math.atan2(dot(axis,cross(old,normal)),dot(old,normal))
      const bound=dt*mix(26,61,smooth(.16,.036,Math.abs(t)))
      if(Math.abs(turn)>bound&&Math.abs(t)>.006)normal=rotate(old,axis,clamp(turn,-bound,bound))
    }
    const leftGrip=mad(grip,axis,mix(.162,.103,double))
    const cradle=s?.side<0?w*smooth(-.116,-.217,t):0
    const support=Math.max(double,cradle,run.cradle)*(1-rest)
    let off=mad(j[9],unit(sub(j[9],j[7])),.082)
    if(slice&&!volley&&s.side<0){
      const open=smooth(-.233,.037,t)*smooth(.484,.278,t)
      const away=mad(mad(j[5],chestRight,-.369),chestFront,-.194)
      off=blend(off,mad(away,up,-.144),open*w)
    }
    if((p.id===0||volley)&&s?.side===1&&!overhead){
      const retract=smooth(.04,.15,t)*smooth(.507,.328,t)*w
      off=blend(off,add(j[5],[-.057,-.289,-.224]),retract*.82)
    }
    if(volley&&s.side===1)off=blend(off,add(j[5],[-.207,-.19,-.257]),.78*w)
    off=within(blend(off,leftGrip,support),j[5])
    if(routine)off=within(blend(off,routine.hand.off,routine.set),j[5])
    if(serve&&s.releaseAdjust){
      const v=t-releaseTime(p.id)
      if(Math.abs(v)<.19)off=within(mad(off,s.releaseAdjust,v*Math.exp(-((v/.062)**2))),j[5])
    }
    if(s?.style==='smash')off=blend(off,mad(shoulder,[-.18,.18,-.3],1),w*.38)
    for(let i=0;i<2;i++){
      const end=i?grip:off, parent=j[5+i]
      const guide=run.guide*(i?1:support)
      const relaxed=mad(mad(parent,chestRight,i?.079:-.079),up,-.263)
      const e=blend(j[7+i],relaxed,guide)
      const capturedBend=sub(e,blend(parent,j[9+i],.54))
      let dir=unit(blend(unit(sub(end,e)),unit(sub(end,parent)),.39))
      if(!i&&routine?.guide){
        const aligned=unit(blend(unit(sub(end,routine.elbow)),routine.hand.x,.42))
        dir=unit(blend(dir,aligned,routine.guide))
      }
      j[9+i]=mad(end,dir,-.077)
      const away=add(mul(chestRight,i?.177:-.177),mad(mul(chestFront,-.158),up,-.151))
      let armPole=blend(add(parent,add(capturedBend,mul(away,overhead?.34:.65))),relaxed,guide)
      if(!i&&routine?.guide)armPole=blend(armPole,routine.elbow,routine.guide)
      const solve=hinge(parent,j[9+i],armPole,.32,.278,last?.elbows[i],dt)
      j[7+i]=exact?.elbows[i]||blend(e,solve,.92+.08*(routine?.set??0))
      // Plant the sole. Feet use independent heel and toe pitch rather than
      // a shared body tilt, particularly during push-off and landing.
      const foot=p.feet?.[i]||footGoal(p,j,mirror,i)
      const {h}=shoeFrame(foot.dir)
      const oldAnkle=j[15+i],a=j[15+i]=local([foot.x,h+foot.lift,foot.z])
      const sole=mad(a,up,-.041)
      j[17+2*i]=mad(sole,foot.dir,.19)
      j[18+2*i]=mad(sole,foot.dir,-.066)
      // A captured knee alone is an unstable pole when the new ankle is
      // directly behind it. Carry the bend direction along with the foot.
      const knee=j[13+i],bend=sub(knee,blend(j[11+i],oldAnkle))
      const toeDir=unit([foot.dir[0],0,foot.dir[2]],forward)
      const ahead=unit([hipAxis[2],0,-hipAxis[0]],forward)
      const aim=add(mad(mad(mul(ahead,.458),toeDir,.103),hipAxis,i?.122:-.122),mul(bend,.64))
      const pole=add(j[11+i],aim)
      const k=hinge(j[11+i],a,pole,.45,.45,last?.knees[i],dt)
      j[13+i]=exact?.knees[i]||blend(knee,k,.956)
    }
    if(!exact){
      // Leave room between the knees in a crossover. At full stride they
      // can pass in depth, so only enforce the gap as they come together.
      const span=sub(j[14],j[13]),side=dot(hipAxis,span)
      const depth=mag(reject(span,hipAxis))
      const room=Math.sqrt(Math.max(0,.144**2-depth*depth))
      if(side<room&&depth<.197){
        const step=clamp((room-side)/2,0,.128)*smooth(.197,.137,depth)
        j[13]=mad(j[13],hipAxis,-step);j[14]=mad(j[14],hipAxis,step)
      }
    }
    let toss=serve?tossFrame(p.id,t,off,j[9]):null
    if(routine)toss=Service.finish(toss,routine,off)
    return {j,world,mirror,hip,shoulder,chestRight,chestFront,chestUp,head,face,grip,off,axis,tip,normal,support,toss,w,t}
  }
  function joints(p,time,ball,dt){
    const {j,axis,normal,grip,t,mirror}=pose(p,time,ball,dt)
    const old=p.joints
    // Retain only the preceding racket transform during the swing. Rebase
    // the handle so a change in court position contributes to exposure too.
    let previous=null
    if(old&&Math.abs(t)<.24&&old.time<time&&!p.stroke?.waiting){
      const d=[(old.x-p.x)*mirror[0],0,(old.z-p.z)*mirror[2]]
      previous={grip:add(old.grip,d),axis:old.axis,normal:old.normal,dt:time-old.time}
    }
    return {time,stroke:p.stroke,axis,normal,grip,previous,x:p.x,z:p.z,elbows:[j[7],j[8]],knees:[j[13],j[14]]}
  }
  return {pose,sample,clipFor,basis,BED,actionTime,releaseTime,feet,shoeFrame,joints}
})()
