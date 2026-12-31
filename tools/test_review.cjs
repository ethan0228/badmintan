const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8')
const context={}
vm.runInNewContext(read('analysis.js')+'\n'+read('history.js')+'\n'+read('review-data.js'),context)
const {toReviewData,reviewProfiles}=context
const validate=require('../analysis.js')
const third=validate(JSON.parse(read('IMG_0005/RallyLab.json')),Infinity,'IMG_0005')
const game=toReviewData(third,3,false)
const hits=game.rows.flatMap(r=>r.hits)
assert.equal(game.rows.length,42)
assert.equal(game.rows.at(-1).post.join('-'),'20-22')
assert.equal(game.rows.filter(r=>r.w<0).length,0)
for(const [k,count] of Object.entries({A:17,D:2,S:4,U:10,O:9,R:0})){
  const events=game.rows.filter(r=>r.k===k)
  assert.equal(events.length,count,k)
  for(const r of events){
    assert.ok(r.reason)
    if('UOR'.includes(k)||r.w<0)assert.ok(r.check||r.reviewed)
    if(k==='R'){
      assert.equal(r.p,'-')
      assert.equal(r.keyShot,null)
    }else if(r.keyShot==null)assert.ok(r.reviewed&&[2,36].includes(r.n))
    else assert.equal(r.hits[r.keyShot-1].p,r.p)
  }
}
assert.equal(hits.length,160)
assert.equal(hits.filter(h=>h.ms).length,11)
assert.equal(hits.filter(h=>h.review).length,31)
assert.equal(hits.filter(h=>h.k==='F').length,20)
assert.equal(Object.keys(reviewProfiles(game)).length,4)
assert.equal(game.rows.filter(r=>r.reviewed).length,25)
assert.equal(game.rows.filter(r=>r.check).length,1)
assert.equal(game.rows[0].post.join('-'),'1-0')
assert.equal(game.rows[5].post.join('-'),'3-3')
assert.equal(game.rows[6].score.join('-'),'4-2')
for(const [i,r] of third.rows.entries()){
  if(r.scoreCall)assert.equal(game.rows[i].score.join('-'),r.scoreCall.before.join('-'))
}
assert.equal(game.rows.slice(-5).map(r=>r.post.join('-')).join('/'),'19-19/19-20/20-20/20-21/20-22')
const csv=read('IMG_0005/Shots.csv').trim().split('\n').slice(1)
for(const h of hits){
  const r=game.rows[h.i]
  assert.equal(r.g,3)
  assert.equal(r.hi-r.lo,Math.round(r.b)-Math.round(r.a))
  const replay=(r.pos+Math.max(0,h.f-r.lo))/30
  assert.ok(Math.abs(replay-Number(csv[h.id].split(',')[7]))<.001)
}
const local=toReviewData(third,1,true)
for(const r of local.rows)assert.equal(r.pos,r.lo)
const next=validate(JSON.parse(read('RallyLab.json')),Infinity,'match-004')
next.rows[0].headline='<待確認>'
next.rows[0].reason='<說明>'
delete next.rows[0].tracks
delete next.rows[0].ball
delete next.rows[0].shots[0].speed
const fourth=toReviewData(next,4,false)
assert.equal(fourth.rows[0].g,4)
assert.equal(fourth.rows[0].title,'&lt;待確認&gt;')
assert.equal(fourth.rows[0].reason,'&lt;說明&gt;')
assert.equal(fourth.rows[0].hits[0].v,null)
assert.equal(fourth.rows[0].ball.length,0)
assert.equal(Object.keys(reviewProfiles(fourth)).length,4)
const old=JSON.parse(read('RallyLab.json'))
delete old.rows[0].keyShot
delete old.rows[0].reason
old.rows[0].kind='未分類'
const saved=toReviewData(validate(old,Infinity,'1'),1,true)
assert.equal(saved.cats[saved.rows[0].k],'未分類')
console.log('PASS · 第三場逐拍時間、現場報分與已複核事件、本機原片時間、模擬第四場與缺值處理')
