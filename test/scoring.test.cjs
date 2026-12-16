const test=require('node:test')
const assert=require('node:assert/strict')
const {MatchScore}=require('./engine.cjs')
function winGame(s,i){for(let n=0;n<4;n++)s.award(i)}

test('Tie-break service rotates one, then two. Seven requires a two-point lead',()=>{
  const s=new MatchScore()
  const order=[]
  for(let n=0;n<12;n++){order.push(s.server);assert.equal(s.side,n%2?-1:1);s.award(n%2)}
  assert.equal(order.join(''),'011001100110')
  assert.equal(s.winner,null)
  s.award(1);assert.equal(s.situation,'Match point');assert.equal(s.winner,null)
  s.award(0);s.award(0);s.award(0)
  assert.equal(s.winner,0);assert.equal(s.line(0),'9–7')
  assert.throws(()=>s.award(1))
})

test('Deuce can cycle through both advantages and a break',()=>{
  const s=new MatchScore('set')
  for(const i of [0,1,1,0,0,1])s.award(i)
  assert.equal(s.situation,'Deuce')
  s.award(0);assert.equal(s.value(0),'AD');assert.equal(s.situation,'Game point')
  s.award(1);assert.equal(s.situation,'Deuce')
  s.award(1);assert.equal(s.situation,'Break point')
  assert.equal(s.award(1),'game')
  assert.deepEqual(s.games,[0,1]);assert.equal(s.server,1)
  assert.equal(s.value(1),'0');assert.equal(s.side,1)
})

test('A set can finish 7–5 and a tie-break set rotates the opening server',()=>{
  const s=new MatchScore('match')
  for(let i=0;i<10;i++)winGame(s,i%2)
  winGame(s,0);s.award(0);s.award(0);s.award(0)
  assert.equal(s.situation,'Set point')
  assert.equal(s.award(0),'set')
  for(let i=0;i<12;i++)winGame(s,i%2)
  assert.equal(s.situation,'Tie-break')
  const opening=s.server
  for(let i=0;i<6;i++)s.award(1)
  assert.equal(s.situation,'Set point')
  assert.equal(s.award(1),'set')
  assert.equal(s.server,1-opening)
  for(let i=0;i<6;i++)winGame(s,1)
  assert.equal(s.winner,1)
  assert.equal(s.line(1),'5–7   7–6 (0)   6–0')
})
