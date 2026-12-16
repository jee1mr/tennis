"use strict";
// Same rig and meshes on browsers with WebGL disabled. Rasterize just the
// bounding boxes of the players. Per-vertex colours are cached at load time.
const Fallback = (()=>{
  const assets=[]
  function load(id){
    const image=new Image()
    const mesh=PlayerModel.mesh(id)
    const object=assets[id]={mesh}
    image.onload=()=>{
      const sheet=document.createElement('canvas')
      sheet.width=image.naturalWidth;sheet.height=image.naturalHeight
      const ctx=sheet.getContext('2d')
      ctx.drawImage(image,0,0)
      const tex=ctx.getImageData(0,0,sheet.width,sheet.height).data
      const v=mesh.vertices
      for(let n=0;n<v.length;n+=16){
        if(v[n+11]<-1.5)continue
        const i=n+(v[n+11]>0?7:9)
        const idx=4*(Math.floor(v[i]*sheet.width)+sheet.width*Math.floor(v[i+1]*sheet.height))
        for(let k=0;k<3;k++)v[n+12+k]=tex[idx+k]/255
      }
    }
    image.src=kitTextures[id]
    object.tile=document.createElement('canvas')
    object.ctx=object.tile.getContext('2d')
    object.tile.width=object.tile.height=640
    object.z=new Float32Array(640*640)
    object.buffer=object.ctx.createImageData(640,640)
    object.pts=new Float32Array(mesh.vertices.length/16*6)
    return object
  }
  function draw(ctx,p,r,time){
    const {mesh,tile,ctx:tc,pts,z,buffer}=assets[p.id]||load(p.id)
    const [cx,cy,u]=V.project([p.x,1,p.z])
    const a=Math.max(1,Math.min(2,135/u))
    const v=mesh.vertices, t=PlayerModel.transforms(r,time)
    let xmin=639,xmax=0,ymin=639,ymax=0
    for(let n=0,k=0;n<v.length;n+=16,k+=6){
      const i=v[n+6]*16
      const x=v[n],y=v[n+1]
      let w=v[n+2]
      if(v[n+11]<-2.5&&r.felt?.dip){
        const [dx,dy,dz]=r.felt.dip
        w+=dz*V.smooth(1,.07,Math.hypot((x-dx)/.124,(y-dy)/.163))
      }
      const X=p.x+(t[i]*x+t[i+4]*y+t[i+8]*w+t[i+12])*r.mirror[0]
      const Y=t[i+1]*x+t[i+5]*y+t[i+9]*w+t[i+13]
      const Z=p.z+(t[i+2]*x+t[i+6]*y+t[i+10]*w+t[i+14])*r.mirror[2]
      const [px,py]=V.project([X,Y,Z])
      const sx=320+(px-cx)*a,sy=320+(py-cy)*a
      pts[k]=sx;pts[k+1]=sy;pts[k+2]=Z+.185*Y
      xmin=Math.min(xmin,sx);xmax=Math.max(xmax,sx)
      ymin=Math.min(ymin,sy);ymax=Math.max(ymax,sy)
      const nx=v[n+3],ny=v[n+4],nz=v[n+5]
      const f=(.86+.195*(t[i+1]*nx+t[i+5]*ny+t[i+9]*nz)-.092*r.mirror[0]*(t[i]*nx+t[i+4]*ny+t[i+8]*nz))*v[n+15]*255
      pts[k+3]=f*v[n+12];pts[k+4]=f*v[n+13];pts[k+5]=f*v[n+14]
    }
    const rgba=buffer.data,indices=mesh.faces
    z.fill(-100);rgba.fill(0)
    for(let i=0;i<mesh.count;i+=3){
      const A=indices[i]*6,B=indices[i+1]*6,C=indices[i+2]*6
      const x=pts[A],y=pts[A+1],bx=pts[B],by=pts[B+1],cx=pts[C],cy=pts[C+1]
      const den=(by-cy)*(x-cx)+(cx-bx)*(y-cy)
      if(Math.abs(den)<.0001)continue
      const x0=Math.max(0,Math.ceil(Math.min(x,bx,cx))),x1=Math.min(639,Math.max(x,bx,cx))
      const y0=Math.max(0,Math.ceil(Math.min(y,by,cy))),y1=Math.min(639,Math.max(y,by,cy))
      for(let j=y0;j<=y1;j++)for(let h=x0;h<=x1;h++){
        const a=((by-cy)*(h-cx)+(cx-bx)*(j-cy))/den
        const b=((cy-y)*(h-cx)+(x-cx)*(j-cy))/den
        const c=1-a-b
        if(Math.min(a,b,c)<-.0001)continue
        const depth=a*pts[A+2]+b*pts[B+2]+c*pts[C+2],idx=j*640+h
        if(z[idx]>depth)continue
        z[idx]=depth
        for(let k=0;k<3;k++)rgba[4*idx+k]=a*pts[A+3+k]+b*pts[B+3+k]+c*pts[C+3+k]
        rgba[4*idx+3]=255
      }
    }
    tc.putImageData(buffer,0,0)
    tc.beginPath()
    for(let i=mesh.count;i<indices.length;i+=2){
      const A=indices[i]*6,B=indices[i+1]*6
      const x=Math.round((pts[A]+pts[B])*.5),y=Math.round((pts[A+1]+pts[B+1])*.5)
      if(z[y*640+x]>(pts[A+2]+pts[B+2])*.5+.004)continue
      tc.moveTo(pts[A],pts[A+1]);tc.lineTo(pts[B],pts[B+1])
    }
    tc.strokeStyle='#7c786e66';tc.lineWidth=.84;tc.stroke()
    ctx.drawImage(tile,cx-320/a,cy-320/a,640/a,640/a)
  }
  return {draw}
})()
