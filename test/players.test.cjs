const test=require('node:test')
const assert=require('node:assert/strict')
const {V,Rig,PlayerModel,Tennis,Flight}=require('./engine.cjs')
const distance=(a,b)=>V.mag(V.sub(a,b))
const close=(a,b,tolerance=1e-5)=>assert.ok(distance(a,b)<tolerance,JSON.stringify({a,b,tolerance}))

function athlete(id,end){
  return {id,end,index:end===1?0:1,x:1.1,z:end*12,vx:0,vz:0,cycle:0}
}

function checkGrip(p,r,time){
  const bones=PlayerModel.transforms(r,time)
  const at=i=>Array.from(bones.slice(16*i+12,16*i+15))
  close(at(22),r.grip)
  close(at(15),r.grip)
  close(at(14),r.off)
  close(V.mad(at(22),Array.from(bones.slice(22*16+4,22*16+7)),Rig.BED),r.tip)
  assert.ok(Math.abs(distance(r.j[10],r.grip)-.077)<.0001)
  assert.ok(distance(r.j[6],r.grip)<.684)
  assert.ok(distance(r.j[5],r.off)<.684)
  assert.ok(Math.abs(V.dot(r.axis,r.normal))<.001)
  assert.ok(bones.every(Number.isFinite))
}

test('Racket stays on the same physical hand at both ends, including reversals',()=>{
  for(const id of [0,1])for(const end of [1,-1]){
    const p=athlete(id,end),sign=id===0?-1:1
    const neutral=Rig.pose(p,0,null)
    assert.equal(Math.sign((neutral.world(neutral.j[6])[0]-p.x)*end),sign)
    for(let k=0;k<=240;k++){
      const t=k/120
      p.cycle=t*2.1;p.vx=6*Math.sin(5*t);p.vz=-1.3*end
      const r=Rig.pose(p,t,[0,.89,0])
      assert.equal(r.mirror[0],sign*end)
      checkGrip(p,r,t)
    }
  }
})

test('Nadal finishes his topspin forehand above the left shoulder, then recovers',()=>{
  for(const end of [-1,1])for(const height of [.78,1,1.35]){
    const p=athlete(0,end)
    const point=[p.x-1.043*end,height,p.z-.46*end]
    p.stroke={at:0,point,style:'top',side:1,clip:Rig.clipFor(0,1,'top',height)}
    let prev
    for(let k=-60;k<=90;k++){
      const t=k/120
      const r=Rig.pose(p,t,point)
      checkGrip(p,r,t)
      if(k===0)close(r.world(r.tip),point,.032)
      if(k>=21&&k<=33){
        assert.ok(r.grip[1]>r.head[1]+.09)
        assert.ok((r.world(r.grip)[0]-r.world(r.shoulder)[0])*end<0)
        assert.ok(distance(r.off,r.grip)>.26)
      }
      if(prev)assert.ok(distance(prev,r.grip)<.2,'hand teleported at '+t)
      prev=r.grip
    }
  }
})

test('Two hands for Nadal’s driving backhand, one for Federer’s',()=>{
  for(const id of [0,1]){
    const p=athlete(id,1),point=[p.x+(id?-.91:.84),1,11.54]
    p.stroke={at:0,point,style:'flat',side:-1,clip:Rig.clipFor(id,-1,'flat',1)}
    const r=Rig.pose(p,0,point)
    checkGrip(p,r,0)
    close(r.world(r.tip),point,.032)
    if(id===0)close(r.off,V.mad(r.grip,r.axis,.103),.04)
    else assert.ok(distance(r.off,r.grip)>.4)
  }
})

test('The running carry stays up and in front, then the free hand steadies the throat',()=>{
  for(const id of [0,1])for(const end of [-1,1])for(const vx of [-4.7,4.7]){
    const p={...athlete(id,end),vx,vz:-1.2*end,split:-.4}
    for(const side of [0,1,-1])for(let k=0;k<32;k++){
      p.cycle=k/32
      p.receive=side?{at:.473,side,front:null}:null
      const r=Rig.pose(p,0,[0,1,0])
      assert.ok(r.grip[1]>r.hip[1]+.12)
      assert.ok(V.dot(V.sub(r.grip,r.shoulder),r.chestFront)>.23)
      assert.ok(r.tip[1]>r.grip[1]+.13&&r.j[8][1]<r.j[6][1])
      if(side)close(r.off,V.mad(r.grip,r.axis,.162),.024)
    }
  }
})

test('The ball stays in the cupped fingers through the lift, then leaves the opening hand',()=>{
  for(const player of [0,1])for(const server of [0,1]){
    const g=new Tennis({player,seed:1,routines:false})
    g.score.first=server
    g.prepare()
    const p=g.players[server],d=p.stroke.routine.arcs[0],release=Rig.releaseTime(p.id)
    assert.ok(Math.abs(d.out/d.force-.772)<.001&&d.out>9.81*(d.finish-d.at))
    g.begin()
    let held=0,freed=0,lowest=1,seat
    while(g.clock<p.stroke.at+release+.075){
      g.step(1/120)
      const r=Rig.pose(p,g.clock,g.ball)
      if(g.clock>=d.start&&g.clock<d.finish){
        lowest=Math.min(lowest,g.ball[1])
        continue
      }
      if(r.t<=release){
        close(r.world(r.toss.centre),g.ball)
        const gap=distance(r.world(r.off),g.ball)
        assert.ok(gap>.049&&gap<.066)
        if(g.clock>=d.finish){
          const {x,y,z}=r.toss
          const seam=Flight.attitude(g.spinTrack,g.clock).axes[0].map((v,i)=>v*r.mirror[i])
          const local=[x,y,z].map(v=>V.dot(v,seam))
          seat??=local
          close(local,seat)
        }
      }
      const bones=PlayerModel.transforms(r,g.clock)
      const axis=i=>V.unit(Array.from(bones.slice(i*16,i*16+3)))
      const curl=V.dot(axis(31),axis(39))
      if(r.t>release-.18&&r.t<release-.045){
        assert.ok(curl<.66)
        held++
      }else if(r.t>release+.05){
        assert.ok(!g.spinTrack[0].seat)
        assert.ok(curl>.96&&distance(r.world(r.off),g.ball)>.11)
        freed++
      }
    }
    assert.ok(lowest>=Flight.R&&lowest<Flight.R+.019)
    assert.ok(held>12&&freed>2)
  }
})

test('The receiver lands the split step on successive feet after the serve',()=>{
  for(const player of [0,1]){
    const g=new Tennis({player,seed:1,watch:true}),landings=[]
    for(let tick=0;tick<1520&&landings.length<2;tick++){
      g.step(1/120)
      if(g.hits!==1)continue
      const feet=g.players[1].feet
      for(const [i,f] of feet.entries())if(f.landed)landings.push({i,age:g.clock-g.sent})
    }
    const [first,second]=landings
    assert.notEqual(first.i,second.i)
    assert.ok(first.age>.115&&first.age<.149)
    assert.ok(second.age>.139&&second.age<.179)
  }
})

test('Both wings carve down on the slice and check the follow-through for a drop',()=>{
  for(const id of [0,1])for(const end of [1,-1])for(const side of [1,-1]){
    const p=athlete(id,end)
    const x=side>0?1.043:id===0?-.84:-.91
    const point=[p.x+x*Rig.basis(p)[0],.98,p.z-.46*end]
    const shots=['top','slice','drop','lob'].map(style=>{
      p.stroke={at:0,point,style,side,clip:Rig.clipFor(id,side,style,point[1])}
      const r=Rig.pose(p,0,point)
      close(r.world(r.tip),point,.032)
      const swing=V.sub(Rig.pose(p,.008,point).tip,Rig.pose(p,-.008,point).tip)
      const finish=Rig.pose(p,.175,point)
      checkGrip(p,finish,.175)
      return {swing,loft:r.normal[1],extent:distance(finish.tip,r.tip)}
    })
    const [top,slice,drop,lob]=shots
    assert.ok(top.swing[1]>0&&lob.swing[1]>0)
    assert.ok(slice.swing[1]<drop.swing[1]&&drop.swing[1]<0)
    assert.ok(drop.loft>slice.loft&&slice.loft>top.loft)
    assert.ok(slice.extent>drop.extent+.32)
  }
})

test('Every awarded shot in seeded matches meets the strings on the hit tick and in replay',()=>{
  const labels=new Set()
  let hits=0
  for(const seed of [1,2,3,4]){
    const match=new Tennis({watch:true,seed,player:seed%2})
    let last
    for(let i=0;i<95000&&match.stage!=='over';i++){
      match.step(1/120)
      if(!match.lastHit||last===match.lastHit)continue
      last=match.lastHit
      const frame=match.record.frames.at(-1)
      assert.equal(frame.time,last.time)
      const p=frame.players[last.i],r=Rig.pose(p,frame.time,frame.ball)
      close(r.world(r.tip),frame.ball,.032)
      checkGrip(p,r,frame.time)
      labels.add(last.label);hits++
    }
    assert.notEqual(match.score.winner,null)
  }
  assert.ok(hits>100)
  for(const name of ['Serve','Kick serve','Topspin forehand','Flat backhand','Slice backhand','Drop shot'])assert.ok(labels.has(name),name)
})
