"use strict";
// Indices are court ends throughout the broadcast. Keep the human on the near
// end even at changeovers so aiming and handedness stay consistent.
class MatchScore {
  constructor(format='breaker',first=0){
    this.format=format
    this.first=first
    this.games=[0,0]
    this.sets=[0,0]
    this.points=[0,0]
    this.completed=[]
    this.winner=null
    this.played=0
  }
  get breaker(){return this.format==='breaker'||this.games.every(n=>n===6)}
  get practice(){return this.format==='practice'}
  get sum(){return this.points[0]+this.points[1]}
  get server(){return this.breaker?(this.first+Math.floor((this.sum+1)/2))%2:this.first}
  get side(){return this.sum%2?-1:1}
  get need(){return this.format==='match'?2:1}
  get advantage(){return !this.breaker&&this.points.every(n=>n>=3)}
  value(i){
    const n=this.points[i],other=this.points[1-i]
    if(this.practice)return '–'
    if(this.breaker)return String(n)
    if(this.advantage)return n===other?'40':n>other?'AD':'–'
    return ['0','15','30','40'][Math.min(3,n)]
  }
  // Preview a game, set or match point without advancing the score.
  stakes(i){
    if(this.practice||this.winner!==null)return ''
    const n=this.points[i],m=this.points[1-i]
    if(n<(this.breaker?6:3)||n<=m)return ''
    if(this.format==='breaker')return 'Match point'
    if(this.breaker||this.games[i]>=5&&this.games[i]>this.games[1-i]){
      return this.sets[i]+1>=this.need?'Match point':'Set point'
    }
    return this.server===i?'Game point':'Break point'
  }
  get situation(){
    if(this.practice)return 'Practice'
    if(this.winner!==null)return 'Final'
    if(this.breaker&&this.format!=='breaker'&&!this.stakes(0)&&!this.stakes(1))return 'Tie-break'
    return this.stakes(0)||this.stakes(1)||(this.advantage?'Deuce':'')
  }
  award(i){
    if(this.winner!==null)throw Error('Match already completed')
    this.played++
    if(this.practice)return 'point'
    const j=1-i, breaker=this.breaker
    const n=++this.points[i]
    if(n<(breaker?7:4)||n-this.points[j]<2)return 'point'
    if(this.format==='breaker'){this.winner=i;return 'match'}
    this.first=1-this.first
    this.games[i]++
    if(this.games[i]<6||!breaker&&this.games[i]-this.games[j]<2){
      this.points=[0,0]
      return 'game'
    }
    this.completed.push({games:[...this.games],tie:breaker?[...this.points]:null})
    this.sets[i]++
    this.points=[0,0]
    if(this.sets[i]===this.need){this.winner=i;return 'match'}
    this.games=[0,0]
    return 'set'
  }
  line(i){
    if(this.format==='breaker')return this.points[i]+'–'+this.points[1-i]
    return this.completed.map(s=>s.games[i]+'–'+s.games[1-i]+(s.tie?' ('+Math.min(...s.tie)+')':'')).join('   ')
  }
  snapshot(){
    return {format:this.format,points:[...this.points],values:[this.value(0),this.value(1)],
      games:[...this.games],sets:[...this.sets],completed:this.completed.slice(),
      winner:this.winner,server:this.server,side:this.side,breaker:this.breaker,situation:this.situation}
  }
}
