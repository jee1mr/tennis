const test=require('node:test')
const assert=require('node:assert/strict')
const {V,Flight,Play,Rig}=require('./engine.cjs')

test('Lines and tape line up with the venue at 1672 × 941',()=>{
  for(const [z,left,right,y] of [[-11.885,595,1073,276],[-6.4,559,1110,337],[0,502,1169,434],
                                [6.4,430,1244,556],[11.885,322,1359,745]]){
    for(const [x,pixel] of [[-4.115,left],[4.115,right]]){
      const q=V.project([x,0,z])
      assert.ok(Math.abs(q[0]-pixel)<2.25&&Math.abs(q[1]-y)<1.2,JSON.stringify(q))
    }
  }
  assert.ok(Math.abs(V.project([0,Flight.netHeight(0),0])[1]-356)<1)
})

test('Projection is reversible on the floor, including the tramlines',()=>{
  for(let x=-5.48;x<=5.48;x+=.22)for(let z=-14;z<=14;z+=.57){
    const p=[x,0,z]
    assert.ok(V.mag(V.sub(p,V.unproject(...V.project(p))))<1e-8)
  }
})

test('Ball flight clears the net and lands where a clean drive is aimed',()=>{
  for(const end of [1,-1])for(const x of [-3.8,.4,3.8])for(const spin of [-1900,1000,3200]){
    const z=-end*9.82
    const f=Flight.shot([.27,1.06,12.4*end],{x,z,speed:spin<0?22:31,spin,curve:320})
    assert.equal(f.dead,null)
    assert.ok(f.net.p[1]>f.net.height+Flight.R)
    const landing=f.bounces[0]
    assert.ok(V.mag(V.sub(landing.p,[x,Flight.R,z]))<.04)
    assert.ok(landing.incoming[1]<0&&landing.out[1]>0)
    assert.ok(V.mag(landing.incoming)>V.mag(landing.out))
    assert.ok(f.sample(landing.t+.12)[1]>.11)
  }
})

test('Topspin dips and kicks higher, slice stays lower, sidespin bends the path',()=>{
  const ball=(spin,curve=0)=>Flight.shot([0,1,12],{x:0,z:-10,speed:26,spin,curve})
  const top=ball(3300),flat=ball(720),cut=ball(-2100)
  const after=f=>f.sample(f.bounces[0].t+.24)[1]
  assert.ok(top.net.p[1]>flat.net.p[1]&&flat.net.p[1]>cut.net.p[1])
  assert.ok(after(top)>after(flat)&&after(flat)>after(cut))
  assert.ok(ball(1500,2250).net.p[0]*ball(1500,-2250).net.p[0]<-.01)
})

test('Service box, line overlap and net-cord calls are independent of server end',()=>{
  for(const end of [-1,1]){
    assert.equal(Flight.inside([4.125,0,6.41*end],1,end),true)
    assert.equal(Flight.inside([4.2,0,6.41*end],1,end),false)
    assert.equal(Flight.inside([.1,0,6.38*end],-1,end),false)
    assert.equal(Flight.inside([-.016,0,6.39*end],1,end),true)
    assert.equal(Flight.inside([1,0,11.89*end],0,end),true)
    assert.equal(Flight.inside([1,0,-5*end],0,end),false)
    const tape=(y,serve)=>Flight.trace([.89*end,2.77,11.64*end],[-6*end,y,-38*end],[-92*end,-100,12*end],serve)
    assert.equal(tape(-5.4,-end).dead,'Net')
    assert.equal(tape(-3.68,-end).dead,'Let')
    assert.equal(tape(-3.68,end).dead,'Out')
    assert.equal(tape(-3.68,0).dead,null)
    assert.equal(tape(-2.8,-end).dead,null)
  }
})

test('No return of serve before the bounce, even when rushing the net',()=>{
  const f=Flight.shot([.94,2.787,11.733],{x:-2,z:-5.7,speed:43,spin:970,serve:-1})
  const body={index:1,id:1,end:-1,x:-1.9,z:-7.2,vx:0,vz:0,rush:true,load:0}
  const plan=Play.intercept(f,body,Play.profile(body,1,false))
  assert.ok(plan.time>f.bounces[0].t)
  assert.equal(plan.front,null)
})

test('Incoming pace and rotation change the same swing at the strings',()=>{
  for(const end of [1,-1])for(const id of [0,1]){
    const p={id,end,x:0,z:end*12,vx:0,vz:0,cycle:0}
    const point=[1.043*Rig.basis(p)[0],1,end*11.54]
    p.stroke={style:'top',clip:Rig.clipFor(id,1,'top',1),at:0,point,side:1}
    const pose=Rig.pose(p,0,point)
    const hit=(v,spin)=>Play.impact(p,pose,{v:[0,1,v*end],spin:[spin*end,0,0]})
    assert.ok(hit(24,250).exit>hit(14,250).exit)
    assert.ok(hit(18,-160).spin>hit(18,310).spin)
    const ball=Flight.shot([0,1,-end*11.3],{x:1,z:8*end,speed:29,spin:2700})
    const b=ball.bounces[0]
    assert.ok(ball.state(b.t-.008).v[1]<0&&ball.state(b.t+.008).v[1]>0)
    assert.ok(V.mag(V.sub(ball.state(b.t).spin,b.spin))<1e-6)
  }
})

test('Ball orientation is continuous through the bounce and a change of racket',()=>{
  const flight=Flight.shot([1.2,1.06,12],{x:-2,z:-9.6,speed:30,spin:3600,curve:-450})
  const a=Flight.rotation(2.7,flight)
  const at=2.7+flight.bounces[0].t
  const check=(u,v)=>u.axes.forEach((x,i)=>{
    assert.ok(Math.abs(V.mag(x)-1)<.00001)
    assert.ok(V.mag(V.sub(x,v.axes[i]))<.0001)
  })
  check(Flight.attitude(a,at-1e-8),Flight.attitude(a,at))
  const b=Flight.rotation(at+.213,flight,a)
  check(Flight.attitude(a,at+.213),Flight.attitude(b,at+.213))
  assert.ok(Flight.attitude(a,at).rate>1)
})
