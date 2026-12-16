"use strict";
const Players = (() => {
  const vertex=`#version 300 es
    precision highp float;
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in float joint;
    layout(location=3) in vec4 uv;
    layout(location=4) in float facing;
    layout(location=5) in vec3 tint;
    layout(location=6) in float ao;
    uniform mat4 bone[${PlayerModel.boneCount}];
    uniform vec3 mirror;
    uniform vec3 offset;
    uniform vec3 camera;
    uniform vec4 windowNDC;
    uniform vec3 cloth;
    uniform vec3 stringDip;
    uniform float effort;
    out vec2 projected;
    out vec3 jaw;
    centroid out vec3 color;
    centroid out vec4 coord;
    centroid out float side;
    centroid out float light;
    centroid out vec3 N;
    centroid out vec3 world;
    flat out int part;
    void main(){
      part=int(joint);
      mat4 local=bone[part];
      vec3 pos=position;
      jaw=position;
      if(facing< -2.5){
        float reach=length((pos.xy-stringDip.xy)/vec2(.124,.163));
        pos.z+=stringDip.z*(1.-smoothstep(.07,1.,reach));
      }
      if(part==9){
        float chin=(1.-smoothstep(-.101,-.07,pos.y))*(1.-smoothstep(-.047,.005,pos.z));
        pos.y-=.017*effort*chin;
        pos.z+=.0045*effort*chin;
      }
      if(part>=1 && part<=6){
        float a=atan(normal.x,-normal.z);
        float flex=1.-float(part)*.128;
        float fold=sin(5.*a+6.*uv.y+cloth.y)*.005+.002*cos(9.*a+uv.y*31.);
        pos.xz+=normal.xz*flex*(fold+cloth.x*.003);
        pos.y+=flex*.005*sin(3.*a+cloth.z);
      }
      world=mirror*(local*vec4(pos,1.)).xyz + offset;
      N=mirror*(mat3(local)*normal);
      float k=world.z/11.885;
      float u=k*max(0.,1.-abs(k));
      float d=209.7*k/(1.-.3256*k)-(k>0.?246.:16.)*u*u;
      float s0=81.13+.14528*d;
      float s=s0/(1.+.000136*world.y*s0);
      float e=clamp(k,-1.,1.);
      vec2 p=vec2(835.65+.01318*d+world.x*s,434.+d-world.y*s*(1.055-.063*e-.097*e*e));
      projected=p;
      vec2 xy=(p-camera.xy)*camera.z/vec2(836.,-470.5);
      gl_Position=vec4(xy*windowNDC.xy+windowNDC.zw,(-world.z-.185*world.y)*.045,1.);
      color=tint;coord=uv;side=facing;light=ao;
    }`
  const fragment=`#version 300 es
    precision highp float;
    centroid in vec3 color;
    centroid in vec4 coord;
    centroid in float side;
    centroid in float light;
    centroid in vec3 N;
    centroid in vec3 world;
    flat in int part;
    in vec2 projected;
    in vec3 jaw;
    uniform float effort;
    uniform sampler2D kit;
    uniform vec3 chest;
    uniform vec3 head;
    uniform vec3 collar;
    uniform vec3 shoulderL;
    uniform vec3 shoulderR;
    uniform vec3 elbowL;
    uniform vec3 elbowR;
    uniform vec3 pelvis;
    uniform vec3 heldBall;
    uniform float alpha;
    out vec4 pixel;
    float sphere(vec3 center, float r, float fade){
      return 1.-smoothstep(r,r+fade,distance(world,center));
    }
    void main(){
      vec3 n=normalize(N);
      bool shirt=part>0 && part<=7;
      bool shoulder=part==10||part==11||part==26||part==27;
      if((shirt&&part>=5)||shoulder){
        vec3 l=world-shoulderL;
        vec3 r=world-shoulderR;
        vec3 nearArm=length(l)<length(r)?l:r;
        float connection=1.-smoothstep(.10,.17,length(nearArm));
        vec3 seam=normalize(nearArm+.15*(collar-chest));
        n=normalize(mix(n,seam,connection*.84));
      }
      vec3 base=mix(texture(kit,coord.zw,-.33).rgb,texture(kit,coord.xy,-.33).rgb,smoothstep(-.31,.31,side));
      if(side < -1.5)base=color;
      vec3 sun=normalize(vec3(-.56,.85,-.23));
      vec3 eye=normalize(vec3(-.024*world.x,.26,1.));
      float key=max(dot(n,sun),0.);
      float sky=n.y*.5+.5;
      float rim=pow(clamp(1.-dot(eye,n),0.,1.),3.);
      float bounce=max(-n.y,0.);
      float skin=smoothstep(.075,.20,base.r-base.b)*smoothstep(.10,.32,base.g);
      vec3 shade=vec3(.648,.688,.76)+vec3(.27,.254,.204)*sky+key*vec3(.34,.292,.185);
      shade+=vec3(.028,.048,.086)*bounce;
      float spec=pow(max(0.,dot(n,normalize(sun+eye))),28.);
      float fill=pow(max(0.,dot(n,normalize(vec3(.38,.88,.45)))),10.);
      vec3 c=base*shade*light+.046*spec+rim*vec3(.09,.104,.109)*sky;
      c+=skin*(.069*spec+.049*fill)*vec3(1.,.90,.78);
      if(part==22)c+=.097*spec;
      if(part==${PlayerModel.felt}){
        vec3 q=normalize(jaw);
        float phi=atan(q.y,q.x);
        float seam=abs(asin(clamp(q.z,-1.,1.))-.81*cos(2.*phi));
        float thread=1.-smoothstep(.046,.09+fwidth(seam)*.36,seam);
        vec3 felt=mix(vec3(.878,.988,.193),vec3(1.,1.,.854),thread);
        c=felt*(.732+.249*sky+.121*key)+.102*fill;
        c*=1.-.224*rim;
      }else if(part==14||part==28||(part>=30&&part<=33)||(part>=38&&part<=42)){
        c*=1.-.265*sphere(heldBall,.032,.023);
      }
      if(shirt||shoulder){
        // Soft contact shadows where the arms and chin come close to cloth.
        vec3 v=head-world;
        float block=length(v-sun*max(0.,dot(v,sun)));
        c*=1.-.15*sphere(head,.145,.119)-.18*(1.-smoothstep(.071,.168,block));
        if(shirt)c*=1.-.21*max(sphere(elbowL,.078,.149),sphere(elbowR,.078,.149));
        if(shirt)c*=1.-.117*sphere(pelvis,.088,.118);
      }
      if(part>=10 && part<=15)c*=mix(.61,1.,smoothstep(.134,.387,distance(world,chest)));
      if(part==8)c*=mix(.87,.99,smoothstep(.084,.154,distance(world,head)));
      if(part==16||part==17)c*=mix(.74,1.,smoothstep(.10,.28,distance(world,pelvis)));
      if(part==9){
        c*=.98+.075*smoothstep(-.10,.07,world.y-head.y);
        if(jaw.z<-.074 && effort>.01){
          float lip=length(vec2(jaw.x/.021,(jaw.y+.084)/(.002+.005*effort)));
          c=mix(c,vec3(.134,.055,.036),effort*(1.-smoothstep(.65,1.14,lip)));
        }
      }
      c*=mix(.65,1.,smoothstep(.0,.14,world.y));
      c=mix(c,vec3(.52,.66,.77),.037*clamp(-world.z/12.,0.,1.));
      // Put the mesh on the far player's pixels only. The near player's
      // arm, head and racket must remain in front even when both rush in.
      if(world.z<0. && projected.y>340. && projected.y<435.){
        float u=abs(projected.x-836.)/512.;
        float top=356.5-9.3*pow(u,1.43);
        if(u<1. && projected.y>=top){
          vec2 d=abs(fract(projected/vec2(4.,4.08)+.5)-.5);
          float strand=1.-smoothstep(.058,.165,min(d.x,d.y));
          c=mix(c,vec3(.037,.088,.119),strand*.60+.06);
          c=mix(c,vec3(.92,.927,.91),1.-smoothstep(4.08,5.33,projected.y-top));
        }
      }
      pixel=vec4(c*alpha,alpha);
    }`
  function shader(gl,kind,src){
    const s=gl.createShader(kind)
    gl.shaderSource(s,src);gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
    return s
  }
  function link(gl,vert,frag){
    const p=gl.createProgram()
    for(const [type,code] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
      const sh=shader(gl,type,code)
      gl.attachShader(p,sh)
      gl.deleteShader(sh)
    }
    gl.linkProgram(p)
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
    return p
  }
  // Supersample a player's bounding box. Native MSAA produces a stipple
  // on thin triangles on some integrated GPUs. An explicit resolve also
  // lets us match the slight lens softness of the venue.
  function surface(gl){
    const fbo=gl.createFramebuffer(),color=gl.createTexture(),depth=gl.createRenderbuffer()
    const size=Math.min(1536,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
    gl.bindTexture(gl.TEXTURE_2D,color)
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,size,size)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,size,size)
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('No player render target')
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    const resolve=link(gl,`#version 300 es
      out vec2 uv;
      uniform vec2 extent;
      void main(){
        vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
        uv=v*extent;
        gl_Position=vec4(v*2.-1.,0.,1.);
      }`,`#version 300 es
      precision highp float;
      in vec2 uv;
      out vec4 pixel;
      uniform sampler2D src;
      void main(){
        vec2 d=vec2(.84)/vec2(textureSize(src,0));
        vec4 c=texture(src,uv);
        vec4 soft=texture(src,uv+d)+texture(src,uv-d)+texture(src,uv+vec2(d.x,-d.y))+texture(src,uv+vec2(-d.x,d.y));
        pixel=c*.74+soft*.065;
      }`)
    const extent=gl.getUniformLocation(resolve,'extent')
    const {project,clamp}=V
    function box(r,camera){
      const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
      let x0=width,x1=0,y0=height,y1=0
      const bounds=[...r.j,r.grip,r.off,r.tip,r.head]
      if(r.felt)bounds.push(r.felt.centre)
      for(const v of bounds){
        const [cx,cy,s]=project(r.world(v))
        const x=width*((cx-camera[0])*camera[2]/1672+.5)
        const y=height*((camera[1]-cy)*camera[2]/941+.5)
        const pad=s*.32*width/1672*camera[2]+6
        x0=Math.min(x0,x-pad);x1=Math.max(x1,x+pad)
        y0=Math.min(y0,y-pad);y1=Math.max(y1,y+pad)
      }
      const left=clamp(Math.floor(x0),0,width),bottom=clamp(Math.floor(y0),0,height)
      const w=clamp(Math.ceil(x1),0,width)-left,h=clamp(Math.ceil(y1),0,height)-bottom
      if(w<1||h<1)return null
      const rw=Math.min(w*2,size),rh=Math.min(h*2,size)
      const ndc=[width/w,height/h,(width-2*left-w)/w,(height-2*bottom-h)/h]
      return {left,bottom,w,h,rw,rh,ndc}
    }
    function begin({rw,rh}){
      gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
      gl.viewport(0,0,rw,rh)
      gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,rw,rh)
      gl.enable(gl.DEPTH_TEST)
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    }
    function end({left,bottom,w,h,rw,rh}){
      gl.disable(gl.SCISSOR_TEST)
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      gl.viewport(left,bottom,w,h)
      gl.disable(gl.DEPTH_TEST)
      gl.useProgram(resolve)
      gl.bindVertexArray(null)
      gl.bindTexture(gl.TEXTURE_2D,color)
      gl.uniform2f(extent,rw/size,rh/size)
      gl.drawArrays(gl.TRIANGLES,0,3)
    }
    return {box,begin,end}
  }
  function build(gl){
    const program=link(gl,vertex,fragment),layer=surface(gl)
    gl.useProgram(program)
    const U={}
    const handle=gl.getUniformLocation(program,'bone['+PlayerModel.bat+']')
    for (const key of ['camera','alpha','bone','mirror','offset','chest','windowNDC','head','collar','shoulderL','shoulderR','elbowL','elbowR','pelvis','heldBall','stringDip','cloth','effort'])U[key]=gl.getUniformLocation(program,key)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    const models=kitTextures.map(uri=>{const image=new Image();image.src=uri;return image})
    const meshes=models.map((image,id)=>{
      const m=PlayerModel.mesh(id),vao=gl.createVertexArray(),tex=gl.createTexture()
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER,m.vertices,gl.STATIC_DRAW)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.faces,gl.STATIC_DRAW)
      let offset=0
      ;[3,3,1,4,1,3,1].forEach((n,idx)=>{
        gl.enableVertexAttribArray(idx)
        gl.vertexAttribPointer(idx,n,gl.FLOAT,false,64,offset)
        offset+=4*n
      })
      gl.bindTexture(gl.TEXTURE_2D,tex)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([168,168,161,255]))
      const ready=image.decode().then(()=>{
        gl.bindTexture(gl.TEXTURE_2D,tex)
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
      })
      return {vao,tex,count:m.count,strings:m.strings,racketStart:m.racketStart,ready}
    })
    function expose(r,m,old,camera,shutter){
      const before=V.project(r.world(V.mad(old.grip,old.axis,Rig.BED)))
      const now=V.project(r.world(r.tip))
      const span=Math.hypot(before[0]-now[0],before[1]-now[1])*camera[2]
      const amount=Math.min(shutter/old.dt,11/Math.max(.01,span),1)
      const strength=V.smooth(1.7,6.4,amount*span)
      if(!strength)return false
      // Integrate the moving 3D frame over a short shutter interval. Depth
      // testing keeps it behind a shoulder when it wraps around the player.
      const count=m.count-m.racketStart,offset=m.racketStart*2
      gl.drawElements(gl.TRIANGLES,m.racketStart,gl.UNSIGNED_SHORT,0)
      gl.depthMask(false);gl.enable(gl.CULL_FACE)
      for(let k=5;k>=1;k--){
        const u=amount*k/5
        const axis=V.unit(V.blend(r.axis,old.axis,u))
        const normal=V.unit(V.reject(V.blend(r.normal,old.normal,u),axis))
        const frame=PlayerModel.racketFrame(V.blend(r.grip,old.grip,u),axis,normal)
        gl.uniformMatrix4fv(handle,false,frame)
        gl.uniform1f(U.alpha,strength*(.157-.016*k))
        gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,offset)
      }
      gl.disable(gl.CULL_FACE);gl.depthMask(true)
      gl.uniformMatrix4fv(handle,false,PlayerModel.racketFrame(r.grip,r.axis,r.normal))
      gl.uniform1f(U.alpha,1-.32*strength)
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,offset)
      return true
    }
    function draw(poses,time,camera=[836,470.5,1],shutter=.0036){
      gl.clear(gl.COLOR_BUFFER_BIT)
      for(const {p,r} of poses.slice().reverse()){
        const rect=layer.box(r,camera)
        if(!rect)continue
        layer.begin(rect)
        gl.useProgram(program)
        gl.uniform3fv(U.camera,camera)
        gl.uniform4fv(U.windowNDC,rect.ndc)
        const m=meshes[p.id]
        gl.bindVertexArray(m.vao);gl.bindTexture(gl.TEXTURE_2D,m.tex)
        gl.uniformMatrix4fv(U.bone,false,PlayerModel.transforms(r,time))
        gl.uniform3fv(U.mirror,r.mirror)
        gl.uniform3f(U.offset,p.x,0,p.z)
        gl.uniform3fv(U.chest,r.world(V.blend(r.hip,r.shoulder,.72)))
        gl.uniform3fv(U.head,r.world(r.head))
        gl.uniform3fv(U.collar,r.world(r.shoulder))
        gl.uniform3fv(U.shoulderL,r.world(V.blend(r.j[5],r.shoulder,.12)))
        gl.uniform3fv(U.shoulderR,r.world(V.blend(r.j[6],r.shoulder,.12)))
        gl.uniform3fv(U.elbowL,r.world(r.j[7]))
        gl.uniform3fv(U.elbowR,r.world(r.j[8]))
        gl.uniform3fv(U.pelvis,r.world(r.hip))
        gl.uniform3fv(U.heldBall,r.felt?r.world(r.felt.centre):[0,-10,0])
        gl.uniform3fv(U.stringDip,r.felt?.dip??[0,0,0])
        gl.uniform3f(U.cloth,Math.sin(time*2.7+p.id),2.1*r.chestRight[2],time*2.4+r.chestUp[0]*3)
        const age=time-(p.voice?.at??-1)
        const mouth=V.smooth(-.026,.131,age)*V.smooth(.536,.273,age)
        gl.uniform1f(U.effort,mouth*(p.voice?.effort||0)*(p.id?.39:1))
        gl.uniform1f(U.alpha,1)
        const old=p.joints?.previous
        if(!old||!shutter||!expose(r,m,old,camera,shutter)){
          gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0)
        }
        gl.uniform1f(U.alpha,.42)
        gl.drawElements(gl.LINES,m.strings,gl.UNSIGNED_SHORT,m.count*2)
        layer.end(rect)
      }
    }
    return {draw,ready:Promise.all(meshes.map(m=>m.ready))}
  }
  function create(canvas){
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:true,powerPreference:'default'})
    if(!gl)return null
    let engine=build(gl)
    canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
    canvas.addEventListener('webglcontextrestored',()=>engine=build(gl))
    return {draw:(...args)=>engine.draw(...args),ready:engine.ready,gl}
  }
  return {create}
})()
