"use strict";
// Court units are metres. Y is elevation. Z increases towards the broadcast camera.
const V = (() => {
  const clamp = (n, min=0, max=1) => Math.min(max, Math.max(min,n))
  const mix = (a,b,t) => a+(b-a)*t
  const smooth = (a,b,x) => {const t=clamp((x-a)/(b-a)); return t*t*(3-2*t)}
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
  const mul=(a,n)=>[a[0]*n,a[1]*n,a[2]*n]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const mag=a=>Math.sqrt(dot(a,a))
  const unit=(a,fallback=[0,1,0])=>{const d=mag(a);return d>1e-7?mul(a,1/d):fallback}
  const mad=(a,b,n)=>[a[0]+n*b[0],a[1]+n*b[1],a[2]+n*b[2]]
  const blend=(a,b,t=.5)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]
  const reject=(a,axis)=>mad(a,axis,-dot(a,axis))
  const rotate=(a,axis,t)=>mad(mad(mul(a,Math.cos(t)),cross(axis,a),Math.sin(t)),axis,dot(axis,a)*(1-Math.cos(t)))
  // Solve a two-bone chain, keeping the bend in the plane of the captured joint.
  function hinge(base,tip,pole,upper,lower,previous=null,dt=0) {
    const d=sub(tip,base),axis=unit(d),length=clamp(mag(d),Math.abs(upper-lower)+.001,upper+lower-.001)
    const x=(upper*upper-lower*lower+length*length)/(2*length)
    const y=Math.sqrt(Math.max(0,upper*upper-x*x))
    const mid=mad(base,axis,x)
    let toward=unit(reject(sub(pole,base),axis),[0,0,-1])
    if(previous){
      // The valid bends form a circle around the line from shoulder to
      // wrist (or hip to ankle). Transport the old bend onto that circle.
      // This avoids flipping sides when a captured pole grazes the axis.
      const before=unit(reject(sub(previous,mid),axis),toward)
      const turn=Math.atan2(dot(axis,cross(before,toward)),dot(before,toward))
      const limit=dt*(upper>.4?7.2:10.8)/Math.max(.098,y)
      if(Math.abs(turn)>limit)toward=rotate(before,axis,clamp(turn,-limit,limit))
    }
    return mad(mid,toward,y)
  }
  // Fit the five cross-court lines and both singles sidelines in court.png.
  // The art isn't a single pinhole projection. Use a smooth correction that
  // vanishes with zero slope at the net and baselines. See renderer.js too.
  function courtDepth(k){
    const u=k*Math.max(0,1-Math.abs(k))
    return 209.7*k/(1-.3256*k)-(k>0?246:16)*u*u
  }
  function project([x,h,z]){
    const k=z/11.885,d=courtDepth(k),e=clamp(k,-1,1)
    const s0=81.13+.14528*d,s=s0/(1+.000136*h*s0)
    return [835.65+.01318*d+x*s,434+d-h*s*(1.055-.063*e-.097*e*e),s]
  }
  function unproject(x,y) {
    const d=y-434
    let k=d/(209.7+.3256*d)
    for(let i=0;i<5;i++){
      const u=Math.max(0,1-Math.abs(k))
      const slope=209.7/(1-.3256*k)**2-(k>0?492:32)*k*u*(2*u-1)
      k-=(courtDepth(k)-d)/slope
    }
    return [(x-835.65-.01318*d)/(81.13+.14528*d),0,11.885*k]
  }
  return {clamp,mix,smooth,add,sub,mul,dot,cross,mag,unit,mad,blend,reject,rotate,hinge,project,unproject}
})()
