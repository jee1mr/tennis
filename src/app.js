"use strict";
const App=(()=>{
  const $=id=>document.getElementById(id)
  const scene=Scene.create($('game')), audio=new Stadium(),menu=$('menu')
  const keys=new Set(),portrait=matchMedia('(max-aspect-ratio: 1/1)')
  const names=['Nadal','Federer']
  let game,opts={},playing=false,prevTime=0,accum=0,dirty=true,previousScore=''
  let replay=null,manualPause=false,touch=matchMedia('(pointer:coarse)').matches
  let stroke='flat',activePointer=null,lastInteraction=0,loaded=false,unmute=.76
  const step=1/120
  const fmt={breaker:'Tie-break',practice:'Practice',set:'One set',match:'Best of 3'}
  const read=key=>{try{return JSON.parse(localStorage.getItem('palmCourt.'+key))}catch{return null}}
  const write=(key,value)=>{try{localStorage.setItem('palmCourt.'+key,JSON.stringify(value))}catch{}}
  const show=(id,on)=>{$(id).hidden=!on}
  const icon=(id,name,label)=>{
    $(id).querySelector('use').setAttribute('href','#i-'+name)
    $(id).setAttribute('aria-label',label);$(id).title=label
  }
  function setLevel(n){
    audio.setVolume(n)
    $('volume').value=n*100
    if(n>0)unmute=n
    write('volume',n)
    icon('sound',n?'sound':'mute',n?'Mute (M)':'Sound on (M)')
  }
  function reset(options){
    replay=null;previousScore='';playing=false;stroke='flat';activePointer=null
    opts={level:1,format:'breaker',player:0,watch:false,assist:true,drill:'mixed',...options}
    game=new Tennis(opts,e=>{
      audio.event(e)
      if(e.type==='ready')stroke='flat'
    })
    $('manual').checked=!!opts.manual
    show('manualKeys',game.manual)
    show('autoKeys',!game.manual)
    text('dropKey',null,game.manual?'X':'D')
    text('footworkHelp',null,game.manual?'Use WASD to position yourself before pressing Space to receive. Keep moving through the toss and rally. With hints on, the white ring marks your stance.':'Footwork is automatic. Enable WASD movement in New match.')
    $('choose').value=opts.watch?'watch':opts.player
    $('drill').value=opts.drill
    $('level').value=opts.level;$('format').value=opts.format;$('assist').checked=opts.assist
    $('routines').checked=game.options.routines
    write('settings',opts)
    keys.clear()
    dirty=true
    for(const p of game.players){
      const row=$('row'+p.index)
      row.querySelector('i').className=p.id===0?'esp':'sui'
      row.querySelector('span').textContent=names[p.id]
    }
    text('go','span',game.options.watch?'Watch match':'Serve')
    updateMode()
  }
  function text(id,selector,value){
    const el=selector?$(id).querySelector(selector):$(id)
    if(el.textContent!==value)el.textContent=value
  }
  function scoreboard(s){
    const score=s.score
    const practice=score.format==='practice'
    const final=score.winner!==null
    const signature=[score.format,...score.points,...score.games,...score.sets,score.winner,score.server,s.second,!!replay,practice?s.hits:0].join('/')
    if(previousScore===signature)return
    previousScore=signature
    for(let i=0;i<2;i++){
      const row=$('row'+i)
      row.classList.toggle('server',score.winner===null&&score.server===i)
      const values=score.completed.map(set=>set.games[i])
      if(!final&&['match','set'].includes(score.format))values.push(score.games[i])
      row.querySelectorAll('b').forEach((cell,index)=>{
        cell.hidden=index>=values.length
        cell.textContent=values[index]??''
        cell.classList.toggle('complete',index<score.completed.length)
        cell.classList.toggle('won',index<score.completed.length&&values[index]>score.completed[index].games[1-i])
      })
      const point=row.querySelector('strong')
      point.hidden=practice||final&&score.format!=='breaker'
      point.textContent=score.values[i]
      row.classList.toggle('winner',score.winner===i)
    }
    let info=score.situation||fmt[score.format]
    if(score.format==='breaker'&&!score.situation)info='Tie-break · 7'
    if(score.format==='match'&&!score.situation)info='Set '+(1+score.completed.length)
    if(practice){
      if(game.wing||game.netDrill)info={forehand:'Forehands',backhand:'Backhands',alternate:'Alternating',volley:'Volleys'}[opts.drill]
      if(s.hits)info+=' · '+s.hits+(s.hits===1?' shot':' shots')
    }
    $('scoreInfo').classList.toggle('key',!!score.situation&&score.situation!=='Practice')
    text('scoreInfo',null,(replay?'Replay  ·  ':'')+(s.second?'2nd serve  ·  ':'')+info)
  }
  function stats(){
    const g=game,[a,b]=g.stats
    const [u,v]=g.players.map(p=>names[p.id])
    const score=g.score
    const middle=score.winner!==null?score.line(0):score.practice?'Practice':
      [score.format==='match'?score.line(0):'',score.format==='breaker'?'':score.games.join('–'),
        score.value(0)+'–'+score.value(1)].filter(Boolean).join('   ')
    $('summary').innerHTML='<span>'+u+(!opts.watch?'<small>You</small>':'')+'</span><strong>'+middle+'</strong><span>'+v+'</span>'
    const pct=s=>s.attempts?Math.round(s.firstIn/s.attempts*100)+'%':'–'
    $('summary').classList.toggle('long',middle.length>12)
    const best=Math.max(g.hits,g.best)
    const last=g.hits||g.history?.frames.at(-1)?.hits||0
    text('rallies',null,score.practice?(g.stage==='rally'?'Current ':'Last ')+last+'   ·   Best '+best+' shots':
      best>=2?'Longest rally  ·  '+best+' shots':'')
    const net=s=>s.net?s.netWon+'/'+s.net:'–'
    const pace=s=>s.drives?Math.round(s.driveSpeed/s.drives)+' km/h':'–'
    const rpm=s=>s.bestSpin?s.bestSpin.toLocaleString('en-US')+' rpm':'–'
    const rows=score.practice?[
      ['Shots',a.shots,b.shots],['Forehands',a.forehands,b.forehands],['Backhands',a.backhands,b.backhands],
      ['Topspin',a.topspin,b.topspin],['Volleys & smashes',a.volleys,b.volleys],
      ['Avg. drive',pace(a),pace(b)],['Peak topspin',rpm(a),rpm(b)]
    ]:[['Points won',a.points,b.points],['First serve',pct(a),pct(b)],
      ['Aces',a.aces,b.aces],['Double faults',a.doubleFaults,b.doubleFaults],
      ['Winners',a.winners,b.winners],['Errors',a.errors,b.errors],
      ['Net points',net(a),net(b)],['Fastest serve',a.fastest?a.fastest+' km/h':'–',b.fastest?b.fastest+' km/h':'–']]
    const breaks=s=>s.opportunities?s.breaks+'/'+s.opportunities:'–'
    if(a.opportunities+b.opportunities)rows.push(['Break points',breaks(a),breaks(b)])
    $('numbers').innerHTML=rows.map(([k,x,y])=>'<div><b>'+x+'</b>'+k+'<b>'+y+'</b></div>').join('')
    show('last',!!g.replaySource)
    text('last','span',g.practice?'Review rally':'Watch last point')
  }
  function tab(name){
    for(const b of document.querySelectorAll('#tabs button')){
      b.classList.toggle('active',b.dataset.tab===name)
      $(b.dataset.tab).hidden=b.dataset.tab!==name
    }
    const won=game.score.winner
    const heading=won!==null?names[game.players[won].id]+' wins':(game.stage==='ready'&&!game.score.played?'Match settings':'Match paused')
    text('title',null,name==='controls'?'How to play':name==='settings'?'New match':heading)
    text('resume','span',won!==null?'Rematch':game.stage==='ready'?'Back to court':'Resume')
    stats()
    menu.scrollTop=0
  }
  function clearInput(){
    activePointer=null;keys.clear();game.keys.held=false
  }
  function pause(which='stats'){
    if(menu.open)return
    clearInput()
    manualPause=true;audio.pause(true);tab(which);menu.showModal()
  }
  function close(){
    if(menu.open)menu.close()
    manualPause=false;prevTime=performance.now();accum=0
    audio.pause(false)
    lastInteraction=performance.now();dirty=true
  }
  function updateMode(){
    const watch=$('choose').value==='watch',practice=$('format').value==='practice'
    $('manual').disabled=watch
    show('manualNote',!watch&&$('manual').checked)
    $('assist').disabled=watch||practice;$('level').disabled=practice
    show('feeder',practice&&!watch);show('opponent',!practice)
    show('routineLabel',!practice)
    text('new',null,practice?'Start practice':'Start new match')
    text('assistNote',null,watch?'Both players play automatically. Press R to replay a point.':
      practice&&!$('manual').checked&&$('drill').value==='volley'?'Serve to follow the ball to the net. Tap early to block, or release just before contact to punch the volley.':
      practice?'Choose a feed to practise a stroke. Wait for an automatic return or time the shot yourself.':
      $('assist').checked?'Hold through contact for a safe return. Release at the bounce for more pace.':
      'Release to hit. Holding the button through contact will miss the ball.')
  }
  function interaction(){
    lastInteraction=performance.now()
    dirty=true
    $('game').classList.remove('busy')
  }
  function shotChoice(){
    return keys.has(game.manual?'KeyX':'KeyD')?'drop':keys.has('KeyL')||keys.has('KeyQ')?'lob':
      keys.has('ArrowUp')?'top':keys.has('ArrowDown')?'slice':stroke
  }
  function begin(){
    audio.enable();playing=true
    if(game.stage==='over'){pause('stats');return}
    if(game.stage!=='ready')return
    game.begin()
  }
  function press(){
    if(manualPause||!loaded)return
    if(replay){toggleReplay();return}
    if(game.stage==='over'){pause('stats');return}
    audio.enable()
    playing=true
    if(game.stage==='ready'&&opts.watch)game.begin()
    else {game.style(shotChoice());game.press()}
  }
  function release(){
    if(!manualPause&&!replay){game.style(shotChoice());game.release()}
  }
  function stepLive(){
    if(game.manual){
      game.keys.dx=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
      game.keys.dz=Number(keys.has('KeyS'))-Number(keys.has('KeyW'))
    }
    const dir=Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'))
    if(dir)game.aim(game.keys.aim+dir*step*2.73)
    game.style(shotChoice())
    if(opts.assist&&game.stage==='rally'&&game.hitter===1&&!game.pending&&
       (keys.has('Space')||activePointer!==null)&&!game.keys.held)game.press()
    if(playing||!opts.watch)game.step(step)
  }
  function hints(now,s){
    const g=game,ready=s.stage==='ready',toss=s.stage==='toss',live=s.stage==='rally',over=s.stage==='over'
    const human=!opts.watch
    const first=ready&&(!playing||human)
    const canPlay=!replay&&!manualPause
    const prompt=$('hints').checked&&human&&!replay
    const incoming=live&&g.hitter===1&&g.plan&&!g.miss
    const action=ready||toss&&g.serving===0||incoming
    const assist=prompt&&action&&(!toss||s.time>=g.releaseTime()-1.43)
    const controls=touch&&human&&canPlay&&(live||toss)
    $('game').classList.toggle('touch',controls)
    $('game').classList.toggle('busy',!replay&&now-lastInteraction>1900&&(live||toss))
    show('serveBar',first&&!replay)
    show('again',over&&!replay)
    show('help',first&&!replay)
    show('skipServe',canPlay&&g.canSkip)
    show('touchStyle',controls)
    show('replay',!!g.replaySource&&!replay)
    show('tools',!replay);show('replayUI',!!replay)
    if(first){
      text('go','span',opts.watch?'Watch match':g.serving?'Receive':g.players[0].rush?'Serve & volley':s.second?'Second serve':'Serve')
    }
    const selected=toss?g.servePower:g.pending
    const aim=selected?.aim??g.keys.aim,style=selected?.style??shotChoice()
    if(touch||portrait.matches){
      $('pad').classList.toggle('inactive',!human||!!replay||over)
      $('pad').classList.toggle('down',g.keys.held)
      $('pad').style.setProperty('--aim',(aim*50+50)+'%')
      text('pad','span',ready?(g.serving?'Hold to receive':'Hold to serve · Drag to aim'):
        toss&&!g.serving?'Lift at the top of the toss':
        incoming&&g.plan.front==='volley'&&(opts.assist||g.practice)?'Tap to block · Drag to aim':
        incoming&&g.plan.front?'Drag to aim · Lift before contact':'Drag to aim · Lift at the bounce')
    }
    if(controls){
      const serving=toss&&g.serving===0
      for(const b of document.querySelectorAll('#touchStyle [data-stroke]')){
        const key=b.dataset.stroke
        const choice=serving?g.serveType():stroke
        b.classList.toggle('active',key===(choice==='kick'?'top':choice))
        b.hidden=serving&&['drop','lob'].includes(key)
        if(key==='top'&&b.textContent!==(serving?'Kick':'Topspin'))b.textContent=serving?'Kick':'Topspin'
      }
      show('touchNet',!toss&&!g.manual)
      $('touchNet').classList.toggle('active',g.players[0].rush)
      text('touchNet',null,g.players[0].rush?'Back':'Net')
    }
    const call=s.result&&(s.time-s.result.time<1.82||over)&&!replay
    show('call',!!call)
    if(call){
      const e=s.result
      const win=e.winner===null?'':names[s.players[e.winner].id]
      const big=e.stage==='match'||e.stage==='set'||e.stage==='game'
      text('call','span',big?e.stage[0].toUpperCase()+e.stage.slice(1)+' · '+win:e.reason)
      const detail=e.hits+(e.hits===1?' shot':' shots')
      text('call','b',over?g.score.line(e.winner):big?'':win?win+'  ·  '+(e.reason==='Winner'||e.reason==='Ace'?e.note||detail:detail):e.reason==='Let'?'Replay serve':'Second serve')
    }
    const nearest=replay?.paused?replay.nearest():null
    const offset=nearest?Math.round((s.time-nearest.time)*1000):Infinity
    const close=Math.abs(offset)<=160
    const info=close?nearest:replay?.focus&&Math.abs(replay.time-replay.focus.time)<.52?replay.focus:s.hit
    show('telemetry',!!info&&!ready&&(!toss||close)&&(!!replay||s.time-info.time<2.4))
    show('impact',close)
    if(close)text('impact',null,offset===0?'Contact':Math.abs(offset)+' ms '+(offset<0?'before':'after')+' contact')
    if(info){
      const spin=replay?'  ·  '+info.rpm.toLocaleString('en-US')+' rpm':''
      text('metric',null,info.speed+' km/h'+spin)
      const who=replay?names[s.players[info.i].id]+'  ·  ':''
      const feedback=!replay&&info.i===0&&s.feedback&&!opts.watch?' · '+s.feedback:''
      text('readout',null,who+info.label+feedback)
    }
    show('timing',!!(assist&&!ready))
    if(assist&&!ready){
      const tempo=g.releaseTime()
      const v=V.clamp(.745+(s.time-tempo)*(toss?.69:1.03))
      $('timing').querySelector('b').style.left=(100*v)+'%'
      const block=!toss&&g.plan.front==='volley'&&(opts.assist||g.practice)
      const type=toss?'Release at the toss':block?'Volley · Release or hold':g.plan.front?'Release before contact':'Release at the bounce'
      const prepare=block?(touch?'Tap to block':'Tap Space to block'):touch?'Hold to prepare':'Hold Space'
      text('timing','span',toss&&!g.keys.held?'':g.pending?block?'Volley set':'Shot set':!g.keys.held&&(block||s.time<tempo-.3)?prepare:type)
      if(toss&&!g.keys.held)show('timing',false)
    }
    if(!prompt||!action||over)return {}
    let target=null
    if((ready||toss)&&g.serving===0)target=Play.targetServe(g.players[0],g.box,aim,s.second)
    if(incoming)target=Play.target(g.players[0],g.touchVolley(g.plan)?'drop':g.plan.front||style,aim,g.pending?.pace??.61)
    const stance=incoming&&g.manual?[g.plan.x,0,g.plan.z]:null
    return {target,stance,accuracy:g.keys.held?V.clamp((g.clock-g.keys.since)*1.43):0}
  }
  function startReplay(){
    const data=game.replaySource
    if(!data||replay||!data.frames.length)return
    close();clearInput();audio.enable();audio.stop()
    replay=new Replay(data)
    show('replayUI',true)
    $('freeze').focus({preventScroll:true});stampReplay()
  }
  function endReplay(){
    replay=null;audio.stop();prevTime=performance.now();interaction()
  }
  function stampReplay(){
    if(!replay)return
    dirty=true
    icon('freeze',replay.paused?'play':'pause',replay.paused?'Play replay':'Pause replay')
    text('rate',null,replay.speed+'×')
    text('zoom',null,replay.zoom?'Wide':'Track')
  }
  function toggleReplay(){
    if(!replay)return
    replay.toggle()
    stampReplay()
  }
  function seekReplay(jump,dir){
    if(!replay)return
    if(jump)replay.contact(dir)
    else replay.frame(dir)
    stampReplay()
  }
  function replayFrame(delta){
    const paused=replay.paused
    replay.advance(delta,e=>audio.event(e,true))
    if(paused!==replay.paused)stampReplay()
    $('scrub').value=1000*replay.progress
    return replay.sample()
  }
  function frame(now){
    requestAnimationFrame(frame)
    if(!loaded||manualPause||document.hidden)return
    const idle=!replay&&game.stage==='ready'&&!opts.watch&&keys.size===0
    const stopped=replay?replay.paused:
      opts.watch&&!playing||game.stage==='over'&&game.clock-game.ended>2.1
    if(!dirty&&(stopped||idle&&now-prevTime<32))return
    const delta=V.clamp((now-prevTime)/1000,0,.079);prevTime=now
    let s
    if(replay)s=replayFrame(delta)
    else {
      accum+=delta
      while(accum>=step){
        stepLive();accum-=step
        if(game.lastHit?.time===game.clock)s=game.snapshot()
      }
      if(!s)s=game.snapshot()
    }
    scoreboard(s)
    const guides=hints(now,s)
    const impact=s.hit?.time===s.time
    scene.paint(s,replay?{...replay.view(s),shutter:replay.paused||impact?0:.0036*replay.speed}:
      impact?{...guides,shutter:0}:guides)
    dirty=false
  }
  function fullscreen(){
    if(document.fullscreenElement)document.exitFullscreen()
    else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{})
  }
  if(!document.documentElement.requestFullscreen)show('full',false)
  $('go').onclick=begin
  $('skipServe').onclick=()=>game.skipRoutine()
  $('pause').onclick=()=>pause()
  $('help').onclick=()=>pause('controls')
  $('setup').onclick=()=>pause('settings')
  $('again').onclick=()=>pause('stats')
  $('full').onclick=fullscreen
  $('sound').onclick=()=>{audio.enable();setLevel(audio.volume?0:unmute)}
  $('volume').oninput=()=>setLevel(Number($('volume').value)/100)
  $('hints').onchange=()=>write('hints',$('hints').checked)
  $('grunts').onchange=()=>{
    audio.voices=$('grunts').checked
    write('grunts',audio.voices)
  }
  $('new').onclick=()=>{
    const choose=$('choose').value
    audio.enable();audio.stop()
    reset({format:$('format').value,level:+$('level').value,player:choose==='1'?1:0,
      watch:choose==='watch',manual:$('manual').checked,assist:$('assist').checked,drill:$('drill').value,routines:$('routines').checked})
    close()
    if(opts.watch)begin()
  }
  for(const id of ['choose','format','assist','manual','drill'])$(id).onchange=updateMode
  $('resume').onclick=()=>{if(game.stage==='over')reset(opts);close()}
  $('close').onclick=close
  menu.oncancel=e=>{e.preventDefault();close()}
  for(const btn of document.querySelectorAll('#tabs button'))btn.onclick=()=>tab(btn.dataset.tab)
  $('replay').onclick=$('last').onclick=startReplay
  $('prevHit').onclick=()=>seekReplay(true,-1)
  $('nextHit').onclick=()=>seekReplay(true,1)
  $('freeze').onclick=toggleReplay
  $('rate').onclick=()=>{replay.speed=replay.speed===.5?1:replay.speed===1?.25:.5;stampReplay()}
  $('zoom').onclick=()=>{replay.zoom=!replay.zoom;stampReplay()}
  $('exitReplay').onclick=endReplay
  $('scrub').oninput=()=>{
    replay.scrub(V.mix(replay.start,replay.end,Number($('scrub').value)/1000))
    stampReplay()
  }
  document.addEventListener('keydown',e=>{
    if(menu.open||e.metaKey||e.ctrlKey||e.altKey)return
    if(!['Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyX','KeyD','KeyQ','KeyL','KeyW','KeyS','KeyR','KeyM','KeyF','KeyH','KeyG','Escape','KeyP'].includes(e.code))return
    e.preventDefault()
    if(e.repeat&&!(replay&&!e.shiftKey&&['ArrowLeft','ArrowRight'].includes(e.code)))return
    const k=e.code
    if(k==='KeyM'){$('sound').click();return}
    if(k==='KeyG'){$('grunts').click();return}
    if(k==='KeyF'){fullscreen();return}
    if(k==='KeyR'){if(replay)endReplay();else startReplay();return}
    if(k==='Escape'||k==='KeyP'){if(replay)endReplay();else pause();return}
    if(k==='KeyH'&&!replay){pause('controls');return}
    if(replay){
      if(k==='Space')toggleReplay()
      if(k==='ArrowLeft'||k==='ArrowRight'){
        seekReplay(e.shiftKey,k==='ArrowLeft'?-1:1)
      }
      return
    }
    keys.add(k)
    if(k==='Space'){
      if(game.canSkip)game.skipRoutine()
      press()
    }
    if(k==='KeyW'||k==='KeyS')game.rush(k==='KeyW')
  })
  document.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Space')release()})
  function pointer(e,el){
    const rect=el.getBoundingClientRect()
    const width=el===$('pad')?.45:.26
    game.aim((e.clientX-rect.left-rect.width/2)/(rect.width*width))
  }
  for(const el of [$('action'),$('pad')]){
    el.onpointerdown=e=>{
      if(menu.open||activePointer!==null||e.button!==0)return
      touch=e.pointerType!=='mouse'
      el.setPointerCapture(e.pointerId);activePointer=e.pointerId
      if(!replay&&(game.stage!=='ready'||el===$('pad')))pointer(e,el)
      press()
    }
    el.onpointermove=e=>{
      if(e.pointerId===activePointer&&!replay)pointer(e,el)
      if(!touch)interaction()
    }
    el.onpointerup=e=>{if(e.pointerId===activePointer){activePointer=null;release()}}
    el.onpointercancel=e=>{if(e.pointerId===activePointer)clearInput()}
    el.oncontextmenu=e=>e.preventDefault()
  }
  for(const b of document.querySelectorAll('[data-stroke]'))b.onpointerdown=e=>{e.preventDefault();stroke=b.dataset.stroke}
  $('touchNet').onclick=()=>game.rush(!game.players[0].rush)
  function loseFocus(){
    clearInput()
    if(replay){replay.paused=true;stampReplay()}
    else if(playing&&!menu.open&&game.stage!=='over')pause()
  }
  window.addEventListener('blur',loseFocus)
  window.addEventListener('resize',()=>{dirty=true})
  $('players').addEventListener('webglcontextrestored',()=>{dirty=true})
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)loseFocus()
    else{dirty=true;prevTime=performance.now()}
  })
  $('hints').checked=read('hints')??true
  audio.voices=$('grunts').checked=read('grunts')??true
  setLevel(read('volume')??.76)
  reset(read('settings')||{})
  scene.ready.then(()=>{
    loaded=true;prevTime=performance.now()
    scene.paint(game.snapshot());show('loading',false)
    requestAnimationFrame(frame)
  }).catch(e=>{console.error(e);text('loading',null,'Could not load the court. Reopen the local game folder.')})
  return {scene,audio,get game(){return game},get replay(){return replay}}
})()
