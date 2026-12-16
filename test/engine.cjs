// Load the same scripts as file://index.html, without a DOM or npm install.
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const sources=['assets/motion','src/math','src/service','src/rig','src/model','src/physics','src/play','src/score','src/game','src/replay']
const code=sources.map(key=>fs.readFileSync(path.join(__dirname,'..',key+'.js'),'utf8')).join('\n')
module.exports=vm.runInThisContext(`(() => { ${code}
  return {V,Service,Rig,PlayerModel,Flight,Play,MatchScore,Tennis,Replay}
})()`)
