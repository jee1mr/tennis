// Optional interactive smoke test. Requires playwright-core and Google Chrome.
// From this folder run node test/browser.cjs. Use SOFTWARE=1 to test without WebGL.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')

async function check(browser){
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const wait=fn=>page.waitForFunction(fn,null,{timeout:10000})
  const press=key=>page.keyboard.press(key)
  const seed=()=>page.evaluate(()=>{App.game.seed=1})
  const capture=async name=>{
    if(process.env.SHOTS)await page.screenshot({path:resolve(process.env.SHOTS,name+'.png')})
  }
  await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href)
  await page.waitForSelector('#loading',{state:'hidden'})
  await seed()
  await press('g')
  assert.equal(await page.evaluate(()=>App.audio.voices),false)
  await press('g')
  assert.equal(await page.evaluate(()=>App.audio.voices),true)
  await press('Space')
  await press('w')
  await wait(()=>App.game.record?.events.some(e=>e.type==='tap'))
  assert.equal(await page.locator('#skipServe').isVisible(),true)
  await press('Space')
  await wait(()=>!App.game.canSkip)
  await wait(()=>App.game.hits===2)
  assert.equal(await page.evaluate(()=>App.game.plan.front),'volley')
  await capture('approach')
  await page.keyboard.down('d')
  await press('Space')
  await page.keyboard.up('d')
  await wait(()=>App.game.hits===3)
  const drop=await page.evaluate(()=>{
    const g=App.game
    return [g.lastHit.label,g.players[0].stroke.touch,g.stats[0].volleys,g.flight.spin,g.flight.bounces[0].p[2]]
  })
  assert.deepEqual(drop.slice(0,3),['Drop volley',true,1])
  assert.ok(drop[3]<0&&drop[4]<0&&drop[4]>-4)
  await capture('dropVolley')
  await press('Escape')
  await page.click('[data-tab="settings"]')
  await page.selectOption('#format','practice')
  await page.selectOption('#drill','volley')
  await page.selectOption('#choose','1')
  await page.click('#new')
  await seed()
  await page.keyboard.down('Space')
  await wait(()=>App.game.hits>=5)
  await page.keyboard.up('Space')
  assert.equal(await page.evaluate(()=>App.game.stats[0].volleys),2)
  await press('r')
  await wait(()=>!!App.replay)
  const clock=await page.evaluate(()=>App.game.clock)
  await press('Shift+ArrowLeft')
  await wait(()=>App.replay.paused&&App.replay.time===App.replay.focus?.time)
  await wait(()=>document.querySelector('#impact').textContent==='Contact')
  await capture('volleyReplay')
  const result=await page.evaluate(()=>{
    const r=App.replay,s=r.sample(),p=s.players[s.hit.i]
    const pose=Rig.pose(p,s.time,s.ball)
    return [s.time,s.hit.label,V.mag(V.sub(s.ball,pose.world(pose.tip)))]
  })
  assert.ok(result[2]<.032)
  await press('ArrowLeft')
  await wait(()=>document.querySelector('#impact').textContent==='8 ms before contact')
  assert.ok((await page.evaluate(()=>App.replay.time))<result[0])
  await press('ArrowRight')
  await wait(()=>document.querySelector('#impact').textContent==='Contact')
  assert.ok(Math.abs((await page.evaluate(()=>App.replay.time))-result[0])<.000001)
  assert.equal(await page.evaluate(()=>App.game.clock),clock)
  await press('Escape')
  await wait(()=>!App.replay)
  await press('h')
  await page.waitForSelector('#controls',{state:'visible'})
  await capture('volleyControls')
  assert.equal(await page.evaluate(()=>App.scene.gl?.gl.getError()??0),0)
  assert.deepEqual(errors,[])
  console.log('Volley timing, drop volley, keyboard controls, audio toggle and replay passed')
}

;(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:process.env.SOFTWARE?['--disable-webgl']:[]})
  try{await check(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
