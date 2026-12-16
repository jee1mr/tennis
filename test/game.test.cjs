const test=require('node:test')
const assert=require('node:assert/strict')
const {V,Rig,Flight,Play,Tennis,Replay}=require('./engine.cjs')
const dt=1/120

function until(game,condition,seconds=16){
  for(let i=0;i<seconds/dt;i++){
    if(condition(game))return
    game.step(dt)
  }
  assert.fail('Timeout during '+game.stage+' at '+game.clock+' after '+game.hits+' shots')
}
function returnComing(options={}){
  const g=new Tennis({seed:1,...options})
  g.press();g.release()
  until(g,g=>g.hits===2)
  assert.equal(g.hitter,1)
  assert.ok(g.plan&&!g.miss)
  return g
}
function checkHit(frame){
  const p=frame.players[frame.hit.i]
  const r=Rig.pose(p,frame.time,frame.ball)
  assert.ok(V.mag(V.sub(r.world(r.tip),frame.ball))<.032)
  assert.equal(r.mirror[0],(p.id===0?-1:1)*p.end)
}

test('The serve cue follows the top of each toss. A timed serve has more pace than a tap',()=>{
  for(const player of [0,1]){
    const g=new Tennis({seed:1,player})
    g.press()
    until(g,g=>g.clock>=g.releaseTime())
    const top=g.ball[1]
    g.release()
    assert.ok(g.servePower.quality>.98)
    until(g,g=>g.hits===1)
    assert.ok(Math.abs(top-Math.max(...g.record.frames.map(f=>f.ball[1])))<.002)
    const slow=new Tennis({seed:1,player})
    slow.press();slow.release()
    until(slow,g=>g.hits===1)
    assert.ok(g.lastHit.speed>slow.lastHit.speed+12)
    checkHit(g.snapshot())
  }
})

test('Flat, slice and kick serves have distinct tosses, racket paths and flight for both players',()=>{
  for(const player of [0,1]){
    const serves=['flat','slice','top'].map(style=>{
      const g=new Tennis({seed:25,player})
      g.style(style);g.press();g.release();g.style('flat')
      until(g,g=>g.hits===1)
      const p=g.players[0]
      checkHit(g.snapshot())
      return {...g.lastHit,toss:p.stroke.point,finish:Rig.pose(p,g.clock+.149,g.ball).tip}
    })
    const [flat,slice,kick]=serves
    assert.deepEqual(serves.map(v=>v.label),['Serve','Slice serve','Kick serve'])
    assert.ok(flat.speed>slice.speed&&slice.speed>kick.speed)
    assert.ok(flat.rpm<slice.rpm&&slice.rpm<kick.rpm)
    const dir=player===0?-1:1
    assert.ok(dir*(slice.toss[0]-flat.toss[0])>.10&&dir*(flat.toss[0]-kick.toss[0])>.10)
    assert.ok(slice.finish[0]<flat.finish[0]-.18&&kick.finish[0]>flat.finish[0]+.18)
    const g=new Tennis({seed:25,player})
    g.press()
    until(g,g=>g.clock>=g.releaseTime())
    g.style('slice');g.release()
    until(g,g=>g.hits===1)
    assert.deepEqual(g.flight.origin,flat.toss)
    assert.equal(g.lastHit.label,'Slice serve')
    checkHit(g.snapshot())
  }
})

test('Players brake and push off without freezing or losing momentum at a change of shot',()=>{
  const g=new Tennis({watch:true,seed:4})
  let moving=0,previous=null
  until(g,g=>{
    if(g.stage==='rally'){
      for(const p of g.players){
        const prev=previous?.[p.index]
        if(prev){
          assert.ok(Math.hypot(p.vx-prev.vx,p.vz-prev.vz)<=22*dt+1e-6)
          assert.ok(Math.abs(p.x-prev.x-p.vx*dt)<1e-6&&Math.abs(p.z-prev.z-p.vz*dt)<1e-6)
          if(Math.hypot(p.vx,p.vz)>1)moving++
        }
      }
      previous=g.players.map(p=>({...p}))
    }else previous=null
    return g.score.played>=3
  },160)
  assert.ok(moving>100)
})

test('A release locks the shot and direction through contact for either hand',()=>{
  for(const [player,seed,side] of [[0,1,1],[0,2,-1],[1,2,1],[1,1,-1]]){
    const g=returnComing({player,seed})
    assert.equal(g.plan.side,side)
    g.press();g.aim(.78);g.style('top')
    until(g,g=>g.clock>=g.releaseTime())
    g.release();g.style('slice');g.aim(-.81)
    until(g,g=>g.hits===3)
    assert.equal(g.feedback,'Clean')
    assert.ok(g.flight.bounces[0].p[0]>1.8)
    assert.equal(g.lastHit.label,side>0?'Topspin forehand':'Topspin backhand')
    assert.ok(g.lastHit.spin>2500)
    checkHit(g.snapshot())
  }
})

test('Drop, lob, flat and slice change flight and spin on the same feed',()=>{
  const shots={}
  for(const name of ['drop','lob','flat','slice']){
    const g=returnComing()
    g.style(name);g.press()
    until(g,g=>g.clock>=g.releaseTime())
    g.release()
    until(g,g=>g.hits===3)
    checkHit(g.snapshot())
    shots[name]=g.flight
  }
  const {drop,lob,flat,slice}=shots
  assert.ok(drop.spin<0&&slice.spin<0&&flat.spin>0&&lob.spin>0)
  assert.ok(drop.bounces[0].p[2]>-5.2)
  assert.ok(lob.bounces[0].t>flat.bounces[0].t+.65)
  assert.ok(lob.net.p[1]>4)
  assert.ok(flat.speed>slice.speed&&slice.speed>drop.speed)
})

test('Timing assist requires an actual press. Practice can keep feeding with the assist toggle off',()=>{
  for(const [assist,press,shouldHit] of [[true,true,true],[true,false,false],[false,true,false]]){
    const g=returnComing({assist})
    if(press)g.press()
    until(g,g=>g.hits>2||g.stage==='result')
    assert.equal(g.hits>2,shouldHit)
    if(shouldHit)assert.equal(g.feedback,'Assisted')
    else assert.equal(g.result.winner,1)
  }
  const g=returnComing({format:'practice',assist:false})
  until(g,g=>g.hits===3)
  assert.equal(g.feedback,'Assisted')
})

test('Early and late releases cannot award a phantom return',()=>{
  for(const late of [false,true]){
    const g=returnComing({assist:false})
    const hitTime=g.plan.at
    g.press()
    if(late)until(g,g=>g.clock>hitTime-.02)
    g.release()
    until(g,g=>g.stage==='result')
    assert.equal(g.hits,2)
    assert.equal(g.result.reason,late?'Late swing':'Early swing')
    assert.equal(g.score.played,1)
    until(g,g=>g.stage==='ready')
    assert.equal(g.serving,1)
    g.press()
    assert.ok(g.keys.held)
    assert.equal(g.stage,'toss')
  }
})

test('Practice feeds follow the selected hand and a live rally can be replayed between hits',()=>{
  for(const player of [0,1])for(const drill of ['forehand','backhand','alternate','mixed']){
    const g=new Tennis({player,format:'practice',drill,seed:1})
    g.press();g.release()
    const sides=new Set()
    for(let k=0;k<6;k++){
      until(g,g=>g.hits===2+2*k)
      g.style('top')
      until(g,g=>g.hits===3+2*k)
      const p=g.players[0],wing=drill==='alternate'?(k%2?-1:1):drill==='backhand'?-1:1
      sides.add(p.stroke.side)
      if(drill!=='mixed'){
        assert.equal(p.stroke.side,wing)
        assert.ok(wing*p.stroke.point[0]*Rig.basis(p)[0]>0)
      }
      const r=new Replay(g.replaySource)
      r.seek(r.end);r.contact(1);r.contact(-1)
      assert.equal(r.focus.time,g.lastHit.time)
      checkHit(r.sample())
    }
    if(drill==='mixed')assert.equal(sides.size,2)
    assert.equal(g.stats[0].forehands+g.stats[0].backhands,6)
    assert.equal(g.score.played,0)
  }
})

test('Retreating after an approach switches the recovery position back to the baseline',()=>{
  const g=new Tennis({seed:1})
  g.press();g.release()
  until(g,g=>g.hits===1)
  const p=g.players[0]
  g.rush(true)
  assert.ok(p.recovery[1]<4)
  until(g,g=>p.vz<-3)
  g.rush(false)
  assert.ok(p.recovery[1]>11.8)
  until(g,g=>p.vz>0)
  assert.equal(p.rush,false)
})

test('Timing assist accepts early blocks and held volleys without giving free points',()=>{
  for(const input of ['early','hold','late','none']){
    const g=new Tennis({player:0,seed:1})
    g.press();g.release()
    until(g,g=>g.hits===1);g.rush(true)
    until(g,g=>g.hits===2)
    assert.equal(g.plan.front,'volley')
    if(input!=='none')g.press()
    if(input==='early')g.release()
    if(input==='late'){
      until(g,g=>g.clock>=g.plan.at-.027)
      g.release()
    }
    until(g,g=>g.hits===3||g.stage==='result')
    if(input==='none'){
      assert.equal(g.result.winner,1)
      assert.equal(g.result.note,'No swing')
    }else{
      assert.match(g.lastHit.label,/^Volley/)
      checkHit(g.snapshot())
    }
  }
})

test('The volley practice feed brings both players in for a first volley',()=>{
  for(const player of [0,1]){
    const g=new Tennis({player,seed:1,format:'practice',drill:'volley'})
    g.press();g.release()
    until(g,g=>g.hits===9,24)
    assert.equal(g.score.played,0)
    assert.equal(g.stats[0].volleys,4)
    assert.ok(g.players[0].z<5)
    checkHit(g.snapshot())
  }
})

test('An approach during the toss carries into a firm volley or a soft drop volley',()=>{
  for(const player of [0,1]){
    const shots=['flat','drop'].map(style=>{
      const g=new Tennis({player,seed:1})
      g.press();g.rush(true);g.release()
      until(g,g=>g.hits===1)
      assert.ok(g.players[0].recovery[1]<4)
      until(g,g=>g.hits===2)
      assert.equal(g.plan.front,'volley')
      g.style(style);g.press();g.release();g.style('flat')
      until(g,g=>g.hits===3)
      assert.equal(g.stats[0].volleys,1)
      assert.equal(g.players[0].stroke.touch,style==='drop')
      checkHit(g.snapshot())
      assert.equal(g.flight.dead,null)
      return {name:g.lastHit.label,speed:g.flight.speed,spin:g.flight.spin,depth:-g.flight.bounces[0].p[2]}
    })
    const [block,drop]=shots
    assert.match(block.name,/^Volley/)
    assert.equal(drop.name,'Drop volley')
    assert.ok(block.depth>6&&drop.depth<4)
    assert.ok(drop.speed<block.speed*.84&&drop.spin<block.spin)
  }
})

test('The last part of an approach can buffer a block. With assist off the same tap expires',()=>{
  for(const assist of [true,false]){
    const g=new Tennis({seed:1,assist})
    g.rush(true);g.press();g.release()
    until(g,g=>g.hits===1&&g.plan.at-g.clock<.169)
    g.press();g.release()
    until(g,g=>g.hits===2)
    assert.equal(g.plan.front,'volley')
    assert.equal(!!g.pending,assist)
    until(g,g=>g.hits===3||g.stage==='result')
    if(assist)checkHit(g.snapshot())
    else assert.equal(g.result.note,'No swing')
  }
})

test('Lets repeat the current serve, two faults give a point and rotate the server',t=>{
  const g=new Tennis({seed:2})
  let drop
  t.mock.method(Play,'serve',()=>Object.assign(Flight.trace([.89,2.77,11.64],[-6,drop,-38],[-92,-100,12],-1),{spin:880}))
  for(const [y,reason,second] of [[-3.68,'Let',false],[-5.4,'Fault',true],[-3.68,'Let',true],[-5.4,'Double fault',false]]){
    drop=y
    g.press();g.release()
    until(g,g=>g.stage==='result')
    assert.equal(g.second,second)
    assert.equal(g.result.reason,reason)
    assert.equal(g.result.scored,reason==='Double fault')
    until(g,g=>g.stage==='ready')
  }
  assert.deepEqual(g.score.points,[0,1])
  assert.equal(g.serving,1)
  assert.equal(g.stats[0].attempts,1)
  assert.equal(g.stats[0].doubleFaults,1)
  assert.equal(g.stats[0].firstIn,0)
})

test('Replay jumps to exact contact frames, wraps, and leaves the point unchanged',()=>{
  const g=new Tennis({watch:true,seed:1})
  until(g,g=>g.stage==='ready'&&g.history&&g.history.events.filter(e=>e.type==='hit').length>=3,120)
  const time=g.clock,score=g.score.snapshot()
  const r=new Replay(g.history)
  r.seek(r.start)
  const events=[]
  for(const event of r.contacts){
    r.contact(1)
    assert.equal(r.time,event.time)
    assert.equal(r.focus,event)
    assert.equal(r.sample().hit.time,event.time)
    checkHit(r.sample())
    r.advance(.1,e=>events.push(e))
    assert.equal(r.time,event.time)
    for(const dir of [-1,1]){
      r.frame(dir)
      assert.ok(Math.abs(r.time-event.time-dt*dir)<1e-6)
      r.frame(-dir)
      assert.equal(r.time,event.time)
      r.scrub(event.time+dir*.003)
      assert.equal(r.sample().time,event.time)
    }
    r.seek(r.time+dt/2)
    const frame=r.sample(),player=frame.players[event.i]
    assert.equal(player.joints.time,frame.time)
    assert.ok(Rig.pose(player,frame.time,frame.ball).tip.every(Number.isFinite))
  }
  assert.equal(events.length,0)
  r.contact(1);assert.equal(r.time,r.contacts[0].time)
  r.contact(-1);assert.equal(r.time,r.contacts.at(-1).time)
  r.seek(r.end)
  r.toggle()
  assert.equal(r.time,r.start)
  r.speed=1
  const shown=[]
  while(!r.paused){
    r.advance(1/37,()=>{})
    const frame=r.sample()
    if(frame.time===frame.hit?.time)shown.push(frame.time)
  }
  assert.deepEqual(shown,r.contacts.map(e=>e.time))
  r.toggle()
  r.advance(400,e=>events.push(e))
  assert.equal(events.filter(e=>e.type==='hit').length,r.contacts.length)
  assert.ok(r.paused)
  assert.equal(g.clock,time)
  assert.deepEqual(g.score.snapshot(),score)
})

test('Manual footwork requires getting into range even with timing assist',()=>{
  const stationary=returnComing({manual:true})
  const p=stationary.players[0]
  const start=[p.x,p.z]
  stationary.press()
  until(stationary,g=>g.miss||g.hits===3)
  assert.deepEqual([p.x,p.z],start)
  assert.equal(stationary.feedback,'Out of reach')

  const g=returnComing({manual:true})
  g.press()
  const player=g.players[0]
  until(g,()=>{
    if(g.hits===3||g.miss)return true
    const dx=g.plan.x-player.x,dz=g.plan.z-player.z
    g.keys.dx=Math.abs(dx)>.45?Math.sign(dx):0
    g.keys.dz=Math.abs(dz)>.45?Math.sign(dz):0
    return false
  })
  assert.equal(g.hits,3)
  checkHit(g.snapshot())
})

test('Manual movement stays on court and watch mode retains automatic footwork',()=>{
  const g=new Tennis({manual:true})
  const p=g.players[0]
  for(const dir of [1,-1]){
    g.keys.dx=g.keys.dz=dir
    for(let i=0;i<480;i++)g.steer(p,dt)
    assert.equal(p.x,dir*5.74)
    assert.equal(p.z,dir===1?Play.courtLimit:1.32)
    assert.equal(p.rush,dir===-1)
  }
  assert.equal(new Tennis({manual:true,watch:true}).manual,false)
})

test('The receiver can position before Space and move through the toss without resetting at contact',()=>{
  for(const manual of [true,false]){
    const g=new Tennis({manual,seed:1,routines:false})
    g.score.award(0)
    g.prepare()
    assert.equal(g.serving,1)
    const p=g.players[0],x=p.x,z=p.z
    g.keys.dx=1
    for(let i=0;i<48;i++)g.step(dt)
    g.keys.dx=0
    for(let i=0;i<60;i++)g.step(dt)
    assert.equal(g.stage,'ready')
    if(manual)assert.ok(p.x>x+1)
    else assert.equal(p.x,x)
    const chosen=p.x
    g.press()
    assert.equal(g.record.frames[0].players[0].x,chosen)
    g.keys.dz=-1
    for(let i=0;i<36;i++)g.step(dt)
    assert.equal(g.stage,'toss')
    g.keys.dz=0
    until(g,g=>g.hits===1)
    assert.equal(p.x,chosen)
    if(manual)assert.ok(p.z<z-1)
    else assert.equal(p.z,z)
  }
})
