// Offline checks on the data shared by the overview and the two replay pages.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')
const root=path.join(__dirname,'..')
const source=file=>fs.readFileSync(path.join(root,file),'utf8')
const context={
  third:{...JSON.parse(source('IMG_0005/RallyLab.json')),id:'IMG_0005',gameNumber:3}
}
vm.runInNewContext(source('analysis.js')+'\n'+source('history.js')+'\n'+source('dashboard.js')+
  '\nthis.games=overviewData([...classicGames(),third])',context)
const games=Array.from(context.games)
const rows=games.flatMap(g=>g.rows)
const shots=rows.flatMap(r=>r.shots)
assert.deepEqual(games.map(g=>g.rows.length),[37,41,42])
assert.deepEqual(games.map(g=>g.rows.flatMap(r=>r.shots).length),[125,146,160])
assert.deepEqual(games.map(g=>g.rows.at(-1).post.join('-')),['16-21','20-22','20-22'])
assert.deepEqual(games.map(g=>g.final?.join('-')),['16-21','20-22','20-22'])
assert.equal(rows.filter(r=>!r.winner).length,0)
assert.equal(shots.filter(h=>h.type==='殺球').length,44)
assert.equal(shots.filter(h=>h.ms).length,20)
assert.equal(shots.filter(h=>h.initial).length,431)
const fastest=shots.sort((a,b)=>b.initial-a.initial)[0]
assert.equal(fastest.initial,228)
assert.ok(fastest.review)
for(const [file,group] of [['Shots.csv',games.slice(0,2)],['IMG_0005/Shots.csv',games.slice(2)]]){
  const csv=source(file).trim().split('\n').slice(1).map(r=>r.split(','))
  const hits=group.flatMap(g=>g.rows.flatMap(r=>r.shots))
  assert.equal(hits.length,csv.length)
  for(const h of hits){
    const cut=context.replayTime(h.row,h.time)
    const entry=csv.find(r=>r[2]===h.player&&r[3]===h.type&&Number(r[4])===h.initial&&Math.abs(Number(r[7])-cut)<.002)
    assert.ok(entry,'未對應到成片時間 '+cut+' '+h.player)
  }
}
console.log('三場比分、431 拍、殺球與接殺統計及成片時間皆通過檢查。')
