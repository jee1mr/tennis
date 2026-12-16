"use strict";
// A player mesh is built once from cross-sections, then skinned in the vertex
// shader. The pixels on the two sides of each section are registered to front
// and rear views of that player's kit. No screen-space sprite deformation.
const PlayerModel = (() => {
  const {add,sub,mul,mad,dot,cross,blend,unit,mag,reject,mix,clamp,rotate}=V
  const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],tau=Math.PI*2
  const B={pelvis:0,body:1,neck:8,head:9,
    arm:10,forearm:12,palm:14,thigh:16,shin:18,foot:20,bat:22,knot:23,ends:24,
    shoulder:26,wrist:28,freeDigits:30,elbow:34,knee:36,distal:38,thumb:42,felt:43}
  const boneCount=44
  const levels=[0,.16,.34,.52,.72,.88,1]
  const mat=(o,x,y,z)=>[...x,0,...y,0,...z,0,...o,1]
  function upFrame(o,up,across,stretch=1){
    const y=unit(up),x=unit(reject(across,y),X)
    return mat(o,x,mul(y,stretch),unit(cross(x,y)))
  }
  function segment(start,end,x,length){
    const d=sub(start,end)
    return upFrame(start,d,x,mag(d)/length)
  }
  // Transport the sleeve frame along the arm as it bends, without flipping
  // the cuff when the forearm becomes parallel to the shoulders.
  function transported(x,y,to){
    const from=unit(y),dest=unit(to),ax=cross(from,dest),c=dot(from,dest)
    if(c<-.994)return unit(reject(x,dest),X)
    const v=cross(ax,x)
    return unit(reject(mad(add(x,v),cross(ax,v),1/(1+c)),dest),X)
  }
  // First and second finger bends are separate, so the pads can turn up
  // round the felt while the knuckles stay beneath the ball.
  function fingers(bones,r,x,y){
    const z=unit(cross(x,y)),toss=r.toss
    const cup=toss?.cup??0,holding=toss?.weight??0
    const open=1-r.support
    const spread=open*(1-cup)*(.17+.29*(toss?.follow??0))
    const local=(a,b,c)=>mad(mad(mad(r.off,x,a),y,b),z,c)
    for(let k=0;k<4;k++){
      const slot=.031-k*.0205
      const root=local(mix(.002,.014,open),slot*(1+.47*spread),mix(.021,.001,open))
      const reach=[.038,.043,.041,.035][k]
      const across=unit(mad(y,x,-slot*spread*7))
      const ahead=unit(reject(x,across))
      const first=mix(mix(-.34,.17+.064*k,open),mix(.051,.126,cup),holding)
      const second=mix(mix(-1.67,.702+.076*k,open),mix(.19,1.124,cup),holding)
      const a=rotate(ahead,across,-first),b=rotate(ahead,across,-second)
      const joint=mad(root,a,reach)
      const length=[.038,.043,.039,.032][k]
      bones[B.freeDigits+k]=mat(root,mul(a,reach/.04),across,cross(a,across))
      bones[B.distal+k]=mat(joint,mul(b,length/.04),across,cross(b,across))
    }
    const thumbDir=unit(add(mad(mul(x,.84),y,.47+spread),mul(z,mix(-.22,.57,open))))
    const up=unit(reject(y,thumbDir))
    bones[B.thumb]=mat(local(-.031,.016,.007),thumbDir,up,cross(thumbDir,up))
  }
  function transforms(r,clock){
    const {j,hip,shoulder,chestRight,chestUp,chestFront,head,face,grip,off,axis,normal}=r
    const bones=[]
    const hipX=unit(sub(j[12],j[11]))
    bones[B.pelvis]=upFrame(hip,unit(blend(Y,chestUp,.33)),hipX)
    for(const [index,t] of levels.entries()){
      const x=unit(blend(hipX,chestRight,t)), y=unit(blend(Y,chestUp,.56+.44*t))
      const centre=mad(blend(hip,shoulder,t),chestFront,-.027*Math.sin(t*Math.PI))
      bones[B.body+index]=upFrame(centre,y,x)
    }
    bones[B.neck]=segment(head,shoulder,chestRight,.19)
    const headX=unit(cross(face,Y)),headY=cross(headX,face)
    bones[B.head]=mat(head,headX,headY,mul(face,-1))
    const knot=mad(mad(head,face,-.105),headY,.012)
    bones[B.knot]=mat(knot,headX,headY,mul(face,-1))
    for(let i=0;i<2;i++){
      const side=i?1:-1, s=j[5+i],el=j[7+i],w=j[9+i],hand=i?grip:off
      const tilt=side*.23+.18*Math.sin(clock*11+i*2)+r.w*.3*Math.sin(r.t*16)
      const streamer=rotate(headX,face,tilt)
      bones[B.ends+i]=mat(knot,streamer,rotate(headY,face,tilt),mul(face,-1))
      const limbY=sub(s,el)
      const armX=transported(chestRight,chestUp,limbY)
      const foreX=transported(armX,limbY,sub(el,w))
      // The sleeve cap follows the humerus when the arm rises past the ear.
      // The inside of the sleeve tucks into the body instead of inverting.
      const anchor=mad(mad(s,chestRight,-side*.015),chestUp,-.011)
      bones[B.shoulder+i]=upFrame(anchor,limbY,armX)
      bones[B.arm+i]=segment(s,el,armX,.32)
      bones[B.forearm+i]=segment(el,w,foreX,.28)
      const elbowY=unit(add(unit(limbY),unit(sub(el,w))))
      bones[B.elbow+i]=upFrame(el,elbowY,transported(armX,limbY,elbowY))
      const along=unit(sub(hand,w))
      let handAxis=i?axis:unit(blend(foreX,axis,r.support))
      let handX=unit(reject(along,handAxis),X)
      if(!i&&r.toss){
        const {x,y,weight}=r.toss
        handAxis=unit(blend(handAxis,y,weight))
        handX=unit(reject(blend(handX,x,weight),handAxis),x)
      }
      bones[B.wrist+i]=segment(w,hand,handAxis,.077)
      bones[B.palm+i]=upFrame(hand,handAxis,handX)
      if(!i)fingers(bones,r,handX,handAxis)
      const h=j[11+i], knee=j[13+i], ankle=j[15+i],toe=j[17+2*i],heel=j[18+2*i]
      const {x:shoeX,y:shoeY,z}=Rig.shoeFrame(unit(sub(toe,heel)))
      const legX=unit(blend(hipX,shoeX,.45))
      const shinX=unit(blend(legX,shoeX,.5))
      const kneeY=unit(add(unit(sub(h,knee)),unit(sub(knee,ankle))))
      bones[B.thigh+i]=segment(h,knee,legX,.45)
      bones[B.knee+i]=upFrame(knee,kneeY,blend(legX,shinX))
      bones[B.shin+i]=segment(knee,ankle,shinX,.45)
      bones[B.foot+i]=mat(ankle,shoeX,shoeY,z)
    }
    bones[B.bat]=racketFrame(grip,axis,normal)
    const zero=[0,0,0]
    bones[B.felt]=r.felt?mat(r.felt.centre,...r.felt.axes):mat(off,zero,zero,zero)
    return new Float32Array(bones.flat())
  }
  const racketFrame=(grip,axis,normal)=>mat(grip,unit(cross(axis,normal)),axis,normal)
  // The ball and racket share the skin's depth buffer when they're close.
  // The hit tick represents peak compression. Flatten only along the face
  // normal and cup the strings against the back of the ball. Flight and
  // scoring always use the unmodified centre of mass.
  function placeBall(r,snap,radius){
    const local=v=>v.map((q,i)=>q*r.mirror[i])
    const centre=local(sub(snap.ball,r.world([0,0,0])))
    const axes=Flight.attitude(snap.spinTrack,snap.time).axes.map(v=>mul(local(v),radius))
    const felt=r.felt={centre,axes}
    const offset=sub(centre,r.tip),normal=r.normal
    if(Math.abs(r.t)>.003||mag(offset)>.085)return
    const depth=dot(offset,normal)
    const into=clamp(1-Math.abs(depth)/Flight.R)
    if(!into)return
    const speed=snap.hit?.time===snap.time?snap.hit.speed:96
    const squeeze=into*(.134+.153*V.smooth(31,168,speed))
    for(let i=0;i<3;i++){
      const a=axes[i]
      axes[i]=mad(mul(a,1+squeeze*.36),normal,-1.36*squeeze*dot(a,normal))
    }
    const sign=normal[2]>0?-1:1
    felt.dip=[dot(offset,cross(r.axis,normal)),Rig.BED+dot(offset,r.axis),
      depth-sign*radius*(1-squeeze)]
  }
  function mesh(id){
    const fed=id===1, fc=fed?341:346,bc=fed?914:910
    const data=[],triangles=[],lines=[]
    const skin=fed?[.76,.5,.35]:[.665,.39,.25],dark=[.081,.083,.1],chalk=[.96,.95,.91]
    const kit=fed?[.78,.08,.105]:[.77,.97,.31]
    const boneData=(p,n,b,tex,albedo,light=1)=>{
      const index=data.length/16
      data.push(...p,...n,b,...tex,...albedo,light)
      return index
    }
    const solid=(p,n,b,color,l)=>boneData(p,n,b,[0,0,0,0,-2],color,l)
    const mapped=(p,n,b,map,angle,light)=>{
      const [fx,fy,fw,bx,by,bw]=map
      const dx=Math.sin(angle)*(fed?1:-1),a=Math.cos(angle)
      return boneData(p,n,b,[(fx-fw*dx)/1254,fy/1254,(bx+bw*dx)/1254,by/1254,a],[1,1,1],light)
    }
    function join(lo,hi,N){
      for(let i=0;i<N;i++){
        const next=(i+1)%N
        triangles.push(lo+i,lo+next,hi+i,lo+next,hi+next,hi+i)
      }
    }
    // Each ring is [bone, y, x radius, z radius, UV strip or material,
    // x offset, z offset, vertical normal, occlusion, cloth ripple].
    function loft(rows,N=18,shape=null){
      let last
      rows=rows.flatMap((row,i)=>{
        if(!i||rows[i-1][4].length===row[4].length)return [row]
        const seam=[...row]
        seam[4]=rows[i-1][4]
        return [seam,row]
      })
      for(let j=0;j<rows.length;j++){
        const [b,y,rx,rz,col,ox=0,oz=0,ny=0,ao=1,cloth=0]=rows[j]
        const first=data.length/16
        for(let i=0;i<N;i++){
          const t=i*tau/N,s=Math.sin(t),c=Math.cos(t)
          let f=1+cloth*(Math.sin(5*t+j*.51)+.51*Math.sin(11*t-j*.34))
          const p=[ox+rx*s*f,y+cloth*.045*Math.sin(t*4+j),oz-rz*c*f]
          if(shape)shape(p,t,j)
          const n=unit([s,ny,-c*rx/Math.max(.001,rz)])
          if(col.length===3)solid(p,n,b,col,ao)
          else mapped(p,n,b,col,t,ao)
        }
        if(j)join(last,first,N)
        last=first
      }
    }
    function oval(b,centre,r,color,N=12,K=7){
      const rows=[]
      for(let i=0;i<=K;i++){
        const t=(i/K-.5)*Math.PI
        rows.push([b,centre[1]+r[1]*Math.sin(t),Math.cos(t)*r[0],Math.cos(t)*r[2],
          color,centre[0],centre[2],Math.tan(t),.96])
      }
      loft(rows,N)
    }
    function pipe(b,pts,r,color,N=8){
      let last,oldAxis
      for(let j=0;j<pts.length;j++){
        const a=pts[j],d=unit(sub(pts[Math.min(pts.length-1,j+1)],pts[Math.max(0,j-1)]))
        const e=unit(reject(oldAxis|| (Math.abs(d[2])<.9?Z:X),d),X),q=cross(d,e)
        oldAxis=e
        const first=data.length/16
        for(let i=0;i<N;i++){
          const v=add(mul(e,Math.sin(i*tau/N)),mul(q,Math.cos(i*tau/N)))
          solid(mad(a,v,r),v,b,typeof color==='function'?color(j,i):color,1)
        }
        if(j)join(last,first,N)
        last=first
      }
    }
    const shirt=(y,width,back=y)=>[fc,y,width,bc,back,width]
    const belly=B.body
    loft([
      [belly,-.014,.135,.09,shirt(568,65),0,0,-1,.62],
      [belly,-.017,.19,.139,shirt(576,94),0,0,-.42,.83,.014],
      [belly,-.007,.194,.14,shirt(568,99),0,0,-.06,.96,.026],
      [belly,.011,.19,.138,shirt(561,97),0,0,.08,.97,.022],
      [belly,.031,.178,.129,shirt(549,97),0,0,.19,.97,.025],
      [belly+1,-.024,.168,.12,shirt(543,93),0,0,.36,.96,.021],
      [belly+1,-.004,.174,.124,shirt(530,92),0,0,-.2,1,.032],
      [belly+1,.026,.159,.109,shirt(505,91),0,0,.25,.99,.02],
      [belly+2,-.016,.156,.107,shirt(475,89),0,0,0,1,.016],
      [belly+2,.026,.154,.109,shirt(447,89),0,0,-.06,1,.014],
      [belly+3,0,.162,.118,shirt(408,93),0,0,-.09,1,.012],
      [belly+3,.045,.169,.13,shirt(378,96),0,0,-.11,.99,.01],
      [belly+4,.005,.182,.137,shirt(337,100),0,-.005,-.11,1,.007],
      [belly+4,.05,.191,.138,shirt(306,100),0,-.007,-.04,1,.006],
      [belly+5,.016,.201,.129,shirt(280,119),0,-.004,.18,1,.007],
      [belly+6,-.01,.207,.116,shirt(263,108),0,0,.2,1,.007],
      [belly+6,.025,.21,.109,shirt(255,103,247),0,0,.36,1,.006],
      [belly+6,.048,.189,.096,shirt(258,89,238),0,0,.75,1,.005],
      [belly+6,.059,.156,.089,shirt(257,75,232),0,0,.98,.99],
      [belly+6,.073,.122,.082,shirt(257,59,222),0,0,1.06,.95],
      [belly+6,.081,.082,.079,shirt(257,49,217),0,0,1.15,.88],
      [belly+6,.079,.042,.041,skin,0,0,1,.79]
    ],32,(p,t)=>{
      if(p[1]>.025&&Math.abs(p[2])<.1)p[1]-=.018*Math.max(0,Math.cos(t))**3*V.smooth(.125,.08,Math.hypot(p[0],p[2]))
    })
    // Taped neckline and narrow stitched outside edge.
    const collar=fed?[.62,.045,.061]:dark
    const trim=[]
    for(let j=0;j<=32;j++){
      const a=j*tau/32
      trim.push([.083*Math.sin(a),.083-.018*Math.max(0,-Math.cos(a))**3,.079*Math.cos(a)])
    }
    pipe(belly+6,trim,.0067,collar)
    const trunk=fed?[.105,.132,.187]:[.097,.092,.116]
    loft([
      [B.pelvis,-.131,.066,.045,trunk,0,.012,-1,.65],
      [B.pelvis,-.106,.135,.093,shirt(672,83),0,.018,-.71,.77,.019],
      [B.pelvis,-.07,.177,.122,shirt(650,106),0,.017,-.35,.87,.02],
      [B.pelvis,-.022,.183,.129,shirt(626,107),0,.012,0,.97,.017],
      [B.pelvis,.041,.158,.11,shirt(609,99),0,.008,.26,.95,.012],
      [B.pelvis,.069,.143,.08,trunk,0,0,.65,.74]
    ],24)
    const throat=(y,w)=>[fc,y,w,fc,y,w]
    loft([[B.neck,0,.047,.051,throat(197,23),0,0,0,.79],
      [B.neck,-.057,.057,.059,throat(196,24),0,.004,0,.84],
      [B.neck,-.089,.058,.06,throat(201,30),0,.004,.05,.9],
      [B.neck,-.116,.064,.064,throat(207,34),0,.002,.17,.94],
      [B.neck,-.136,.074,.066,throat(214,31),0,0,.26,.98],
      [B.neck,-.18,.089,.073,throat(221,29),0,0,.38,.93]],28,(p,t)=>{
        p[2]-=.003*(Math.sin(5*t)+.51*Math.sin(3*t))
      })
    const face=(y,w,y2=y,w2=w)=>[fc,y,w,bc,y2,w2]
    const hair=fed?[.20,.143,.113]:[.162,.12,.097]
    // The head is its own joint with an asymmetric jaw and occipital volume.
    const headStart=data.length,spokes=64
    loft([
      [9,-.117,0,0,throat(193,5),0,-.041,-2.2,.79],
      [9,-.116,.022,.028,throat(187,16),0,-.047,-1.5,.89],
      [9,-.103,.045,.057,[fc,173,24,fc,197,23],0,-.027,-.71,.95],
      [9,-.086,.06,.077,face(163,32,153,37),0,-.016,-.38,.98],
      [9,-.071,.068,.087,face(153,37,148,39),0,-.009,-.25,.99],
      [9,-.056,.072,.093,face(143,41,142,41),0,-.004,-.2,1],
      [9,-.044,.075,.097,face(136,44,136,44),0,0,-.14,1],
      [9,-.032,.077,.099,face(129,46,131,45),0,.002,-.08,1],
      [9,-.018,.078,.101,face(119,47,123,46),0,.003,-.02,1],
      [9,-.006,.079,.102,face(111,48,117,47),0,.003,0,1],
      [9,.005,.08,.103,face(106,48,112,47),0,.003,0,1],
      [9,.018,.081,.106,face(98,49,105,48),0,.004,0,1],
      [9,.047,.085,.11,face(79,47,91,50),0,.005,.04,1],
      [9,.082,.09,.109,face(58,46,63,51),0,.008,.22,1],
      [9,.105,.074,.094,face(46,36,46,44),0,.009,.45,1],
      [9,.123,.053,.069,face(fed?39:34,22,37,26),0,.01,.88,1],
      [9,.139,.022,.031,face(fed?38:29,13,30,14),0,.009,1.46,1],
      [9,.142,0,0,hair,0,.005,2,1]
    ],spokes,(p,t)=>{
      const [x,y,z]=p
      const bump=(cx,cy,w,h)=>Math.exp(-(((x-cx)/w)**2+((y-cy)/h)**2))
      if(z<0){
        // Nose bridge, wings, orbital recesses, brow, lips and cheekbones.
        p[2]-=.018*bump(0,-.04,.011,.019)+.009*bump(0,-.023,.009,.029)
        p[2]-=.006*(bump(.012,-.044,.009,.009)+bump(-.012,-.044,.009,.009))
        p[2]-=.005*bump(0,-.071,.031,.008)+.006*bump(0,-.095,.027,.013)
        for(const s of [-1,1]){
          p[2]+=.005*bump(.027*s,-.012,.018,.011)
          p[2]-=.004*bump(.031*s,.005,.023,.009)+.006*bump(.047*s,-.038,.024,.02)
        }
      }
      if(y>.079)p[1]+=.003*Math.sin(9*t)*Math.sin(t*3)+.002*Math.cos(14*t)
    })
    // Give the nose, brow and jaw their own shading as the head turns.
    const ringsOfHead=(data.length-headStart)/(spokes*16)
    const at=(row,col)=>headStart+(row*spokes+(col+spokes)%spokes)*16
    const pos=(row,col)=>data.slice(at(row,col),at(row,col)+3)
    for(let j=1;j<ringsOfHead-2;j++)for(let i=0;i<spokes;i++){
      const index=at(j,i),normal=data.slice(index+3,index+6)
      const up=sub(pos(j+1,i),pos(j-1,i)),across=sub(pos(j,i+1),pos(j,i-1))
      const n=unit(cross(up,across),normal)
      const shaped=unit(blend(normal,n,.64))
      for(let k=0;k<3;k++)data[index+3+k]=shaped[k]
    }
    const band=fed?chalk:dark
    oval(B.knot,[0,0,.012],[.023,.022,.024],band)
    // The rear photograph continues down behind the ears. Curve the last
    // rows back toward the neck and vary the lower hairline by strand.
    let lastNape
    const rings=[[.028,.085,.107,97],[.002,.085,.109,113],[-.024,.084,.101,130],[-.051,.081,.094,143],
      [fed?-.083:-.068,.077,.093,151],[fed?-.099:-.078,.072,.081,fed?169:158]]
    for(const [k,[y,rx,rz,ty]] of rings.entries()){
      const start=data.length/16
      for(let h=0;h<=42;h++){
        const t=(h/42-.5)*2.88,s=Math.sin(t),c=Math.cos(t)
        const fold=Math.sin(16*t+k*.84)+.5*Math.cos(21*t-k*.39)
        const fall=k>2?(.003+.0016*k)*fold+.018*Math.pow(s,4):0
        const p=[s*(rx+fold*.002),y+fall,c*(rz+fold*.002)+.005]
        const u=(bc+s*(fed?1:-1)*(fed?53:50))/1254
        boneData(p,unit([s,-.12,c]),B.head,[u,ty/1254,u,ty/1254,-1],[1,1,1],.91+fold*.07)
        if(k&&h){
          const a=lastNape+h,b=start+h
          triangles.push(a-1,b-1,b,b,a,a-1)
        }
      }
      lastNape=start
    }
    for(let i=0;i<2;i++){
      const side=i?1:-1, atlasSide=fed?side:-side
      oval(9,[.078*side,-.018,.001],[.014,.029,.017],skin,12)
      oval(9,[.089*side,-.015,.001],[.0035,.016,.01],skin.map(v=>v*.72),10)
      // Fine curls catch the light above the headband.
      for(let k=0;k<18;k++){
        const a=k*2.39996
        const x=.074*Math.sin(a)*side,z=.083*Math.cos(a)
        const h=.098-.013*Math.cos(a*5)
        const tint=hair.map(v=>v*(1.1+.38*Math.sin(k*1.47)))
        pipe(9,[[x,h-.016,z],[x*.95+.005,h+.003,z+.003],[x*.8+.01,h+.01,z*.89],
          [x*.53+.009,h+.013,z*.66],[x*.37,h+.009,z*.55]],.0027,tint,5)
      }
      const end=B.ends+i
      loft([[end,0,.015,.007,band,side*.006,.016,0,.84],
        [end,-.037,.019,.006,band,.004*side,.032,0,.93],
        [end,-.081,.019,.006,band,.009*side,.04,0,1],
        [end,-.12-(i?.012:0),.004,.004,band,.014*side,.046,-1,1]],10)
      const arm=B.arm+i,fore=B.forearm+i,palm=B.palm+i
      const limb=(y,off,w,off2=off,y2=y,w2=w)=>[fc-atlasSide*off,y,w,bc+atlasSide*off2,y2,w2]
      const hem=fed?371:349
      loft([
        [B.shoulder+i,.072,0,0,limb(261,95,8),0,0,5,.96],
        [B.shoulder+i,.066,.033,.04,limb(264,98,14),0,0,1.58,.985],
        [B.shoulder+i,.05,.057,.063,limb(266,101,18),0,0,.92,1],
        [B.shoulder+i,.031,.071,.075,limb(269,105,21),0,0,.46,.99,.004],
        [B.shoulder+i,.014,.08,.083,limb(274,109,21),0,0,.3,.99,.006],
        [arm,-.012,.081,.085,limb(284,114,23),0,0,.07,.99,.009],
        [arm,-.053,.077,.082,limb(298,119,24),0,0,-.05,.99,.013],
        [arm,-.119,.066,.074,limb(329,131,25),0,0,-.14,1,.023],
        [arm,-.171,.066,.069,limb(hem-9,138,21),0,0,-.04,1,.012],
        [arm,-.179,.068,.07,limb(hem-5,138,22),0,0,-.1,.94],
        [arm,-.184,.055,.059,limb(hem-5,138,22),0,0,-.8,.75],
        [arm,-.177,.054,.059,limb(hem+17,145,19),0,0,.14,.86],
        [arm,-.199,.054,.059,limb(hem+21,146,18)],
        [arm,-.244,.049,.055,limb(399,153,22)],
        [arm,-.28,.043,.046,limb(417,161,18)],
        [arm,-.297,.043,.045,limb(424,164,17)],
        [B.elbow+i,.009,.042,.045,limb(428,166,17),0,0,.06,.98],
        [B.elbow+i,-.007,.044,.045,limb(433,168,17),0,0,0,.96],
        [fore,-.021,.046,.046,limb(439,172,18)],
        [fore,-.031,.047,.049,limb(448,175,21)],
        [fore,-.071,.048,.049,limb(466,182,22)],
        [fore,-.125,.044,.044,limb(484,190,20)],
        [fore,-.188,.034,.033,limb(505,198,15)],
        [fore,-.242,.029,.029,skin],
        [fore,-.29,.029,.026,skin]
      ])
      if(!fed||i){
        const wrist=fed?chalk:dark
        loft([[-.166,.034],[-.17,.041],[-.179,.042],[-.243,.038],[-.25,.039],[-.257,.032]]
          .map(([y,r],k)=>[fore,y,r,r,wrist,0,0,k===0?1:0,.91+.08*(k%2)]))
      }
      // A short, tapered wrist joins the hand to the forearm in every grip.
      loft([[B.wrist+i,.009,.029,.029,skin,0,0,.2,.86],
        [B.wrist+i,-.031,.033,.031,skin,0,0,-.04,.94],
        [B.wrist+i,-.055,.04,.032,skin,0,0,-.28,.97]],12)
      oval(palm,[-.012,0,0],i?[.04,.05,.032]:[.042,.046,.024],skin,14,9)
      for(let k=0;k<4;k++){
        const tone=skin.map(x=>x*(1.055-.024*k))
        const b=i?palm:B.freeDigits+k
        const x=i?.015:0,h=i?.033-.021*k:0
        if(i){
          oval(b,[x,h,.013],[.021,.0108,.016],tone,9,6)
          const thick=.0108-.00028*k
          const shade=skin.map(x=>x*(1.012-.031*k))
          pipe(b,[[.01,h,.023],[.022,h,.019],[.03,h-.001,.006],[.027,h-.001,-.011],
            [.016,h-.003,-.023],[.007,h-.005,-.026]],thick,tone,8)
          oval(b,[.007,h-.005,-.026],[thick,thick,thick],shade,8,5)
        }else{
          const end=B.distal+k,thick=.0104-.00056*k
          pipe(b,[[-.009,0,0],[.019,0,-.002],[.04,0,0]],thick,tone,8)
          oval(end,[0,0,0],[thick,thick,thick],tone,8,5)
          pipe(end,[[0,0,0],[.021,0,-.002],[.04,0,.004]],thick*.89,tone,8)
          oval(end,[.04,0,.004],[.009,thick*.89,.009],tone,8,5)
          oval(end,[.033,0,-.004],[.007,.006,.0015],tone.map(x=>x*1.12),7,4)
        }
      }
      if(i){
        pipe(palm,[[-.022,-.004,-.016],[-.009,.013,-.031],[.008,.022,-.036],[.019,.037,-.026]],.0136,skin)
        oval(palm,[.019,.037,-.026],[.013,.014,.013],skin)
      }else{
        pipe(B.thumb,[[0,0,0],[.026,-.002,.003],[.048,.004,.009],[.068,.001,.008]],.0126,skin,9)
        oval(B.thumb,[.068,.001,.008],[.013,.012,.012],skin,8,6)
      }
      const thigh=B.thigh+i,shin=B.shin+i,foot=B.foot+i
      const hemY=fed?778:751
      loft([
        [B.pelvis,.01,.073,.084,trunk,.089*side,.007,1,.83],
        [B.pelvis,-.031,.092,.113,limb(621,62,42),.095*side,.011,.12,.95,.019],
        [thigh,-.084,.101,.117,limb(644,65,47),0,.011,.04,.95,.023],
        [thigh,-.116,.102,.112,limb(678,67,45),0,0,-.07,.99,.022],
        [thigh,-.185,.098,.108,limb(716,69,45),0,-.009,0,.98,.021],
        [thigh,-.229,.092,.102,limb(hemY-15,70,46),0,-.006,0,.98,.029],
        [thigh,-.246,.098,.104,limb(hemY,71,46),0,0,-.09,.92,.017],
        [thigh,-.25,.068,.076,trunk,0,0,-.89,.7],
        [thigh,-.236,.071,.079,limb(hemY+22,72,35),0,.001,.2,.76],
        [thigh,-.262,.072,.082,limb(hemY+25,73,33)],
        [thigh,-.318,.067,.077,limb(797,76,30)],
        [thigh,-.385,.058,.068,limb(823,79,27)],
        [thigh,-.41,.056,.064,limb(836,81,24),0,-.003],
        [B.knee+i,.021,.055,.066,limb(842,82,25),0,-.006,.06,.98],
        [B.knee+i,.005,.056,.067,limb(849,83,24),0,-.007,0,.98],
        [B.knee+i,-.019,.055,.061,limb(862,85,23),0,-.006,-.06,.97],
        [shin,-.045,.054,.057,limb(878,87,24),0,-.002],
        [shin,-.09,.053,.064,limb(897,89,25),0,.008],
        [shin,-.149,.062,.075,limb(932,95,30),0,.017],
        [shin,-.199,.059,.067,limb(958,97,27),0,.014],
        [shin,-.24,.05,.057,limb(987,99,22),0,.012],
        [shin,-.284,.04,.045,limb(1005,101,18),0,.004],
        [shin,-.301,.032,.035,skin]
      ],20)
      const sock=fed?chalk:dark
      loft([[-.268,.046],[-.272,.049],[-.3,.045],[-.314,.044],[-.337,.041],[-.354,.042],[-.362,.04],[-.391,.039],[-.421,.04],[-.452,.043],[-.47,.033]]
        .map(([y,r],k)=>[shin,y,r,r*1.07,sock,0,.003,k===0?.73:0,k%2?.98:.9,.009]))
      // Hard court shoe, tread, heel structure, toe guard and laces.
      const outsole=fed?[.78,.70,.59]:[.79,.88,.36]
      loft([
        [foot,-.098,0,0,outsole,0,-.064,-8,.73],
        [foot,-.098,.038,.109,outsole,0,-.064,-1,.72],
        [foot,-.092,.059,.15,outsole,0,-.064,-.42,.83],
        [foot,-.086,.061,.152,outsole,0,-.064,-.16,.89],
        [foot,-.082,.061,.152,chalk,0,-.064,0,.98],
        [foot,-.078,.062,.153,chalk,0,-.064,.09,.94],
        [foot,-.074,.061,.152,chalk,0,-.064,0,.84],
        [foot,-.07,.062,.153,chalk,0,-.064,0,.98],
        [foot,-.056,.06,.149,chalk,0,-.064,.18,.98],
        [foot,-.052,.059,.146,chalk,0,-.064,.31,.85],
        [foot,-.047,.056,.14,limb(1186,103,26,104,1184),0,-.06,.21,1],
        [foot,-.031,.053,.128,limb(1169,102,26,104,1165),0,-.057,.3,1],
        [foot,-.008,.05,.096,limb(1143,101,22,103,1153),0,-.033,.4,1],
        [foot,.021,.046,.067,limb(1122,101,22,103,1140),0,-.002,.62,1],
        [foot,.028,.034,.043,chalk,0,0,1,.86],
        [foot,.025,.022,.024,sock,0,0,1,.68]
      ],24,(p,t)=>{
        // Toe spring and medial arch.
        const lift=V.smooth(-.14,-.219,p[2])
        p[1]+=.018*lift+.004*V.smooth(.038,.092,p[2])
        const arch=Math.exp(-(((p[2]+.028)/.043)**2))
        if(p[0]*side<0)p[0]*=1-.18*arch
      })
      const heel=fed?[.77,.085,.108]:dark
      pipe(foot,[[-.047,-.033,.022],[-.035,-.032,.064],[0,-.024,.079],
        [.035,-.032,.064],[.047,-.033,.022]],.008,heel)
      for(const s of [-1,1]){
        const edge=s===side?.054:.049
        pipe(foot,[[s*.044,-.038,.044],[s*edge,-.041,-.024],[s*.056,-.043,-.092],[s*.042,-.04,-.149]],
          .0032,fed?[.81,.81,.8]:[.89,.59,.45],5)
        pipe(foot,[[s*.042,.004,-.025],[s*edge,-.018,-.052],[s*.055,-.036,-.076]],.0039,chalk,6)
        pipe(foot,[[s*.046,-.01,-.055],[s*.054,-.027,-.08],[s*.053,-.038,-.1]],.003,chalk,6)
      }
      for(let k=0;k<5;k++){
        const y=.014-k*.008,z=-.048-k*.017
        for(const s of [-1,1])pipe(foot,[[-.029*s,y,z],[0,y+.004,z-.006],[.029*s,y-.004,z-.014]],.0028,chalk,5)
      }
      for(let k=0;k<7;k++){
        const z=.038-k*.031
        pipe(foot,[[-.036,-.095,z+.008],[0,-.096,z],[.036,-.095,z+.008]],.002,outsole.map(v=>v*.68),5)
      }
    }
    // Hidden with a zero scale while the ball is in open court.
    oval(B.felt,[0,0,0],[1,1,1],[.891,.984,.205],26,17)
    const racketStart=triangles.length
    const racket=fed?[.77,.115,.09]:[1,.53,.074],strings=fed?[.81,.77,.63]:[.33,.32,.23]
    const g=B.bat,bed=Rig.BED
    pipe(g,[[0,-.087,0],[0,.108,0]],.018,fed?chalk:dark,12)
    pipe(g,[[0,-.092,0],[0,-.081,0]],.021,racket,12)
    for(const s of [-1,1]){
      pipe(g,[[0,.096,0],[s*.016,.175,0],[s*.052,.265,0],[s*.097,.341,0]],.011,(j)=>j>1?racket:dark)
    }
    const hoop=[]
    for(let i=0;i<=54;i++){
      const a=i*tau/54;hoop.push([.124*Math.sin(a),bed+.163*Math.cos(a),0])
    }
    pipe(g,hoop,.0112,(j)=> j<5||j>49||j>19&&j<35?dark:racket,9)
    function string(a,b){
      // Interior samples let the bed deflect independently of the frame.
      let last
      for(let i=0;i<=12;i++){
        const next=boneData(blend(a,b,i/12),Z,g,[0,0,0,0,-3],strings,1)
        if(i)lines.push(last,next)
        last=next
      }
    }
    for(let k=-9;k<=9;k++){
      const v=k/10,h=.124*Math.sqrt(1-v*v)
      string([-h,bed+.163*v,0],[h,bed+.163*v,0])
    }
    for(let k=-7;k<=7;k++){
      const v=k/8,h=.163*Math.sqrt(1-v*v)
      string([.124*v,bed-h,0],[.124*v,bed+h,0])
    }
    return {vertices:new Float32Array(data),faces:new Uint16Array(triangles.concat(lines)),count:triangles.length,strings:lines.length,racketStart}
  }
  return {mesh,transforms,racketFrame,placeBall,boneCount,bat:B.bat,felt:B.felt}
})()
