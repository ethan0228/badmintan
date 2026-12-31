const assert=require('node:assert/strict')
const vm=require('node:vm')
const read=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'..',name),'utf8')
const store=new Map()
const context={localStorage:{
  getItem:k=>store.get(k)??null,
  setItem:(k,v)=>store.set(k,v),
  removeItem:k=>store.delete(k)
}}
vm.runInNewContext(['analysis.js','history.js','rulings.js','review-data.js','dashboard.js'].map(read).join('\n')+
  '\nthis.calls=RallyCalls;this.data=classicData',context)
const {calls,data,toReviewData,classicGames,overviewData}=context
const validate=require('../analysis.js')
const readGame=(id='IMG_0005')=>calls.loadPublic(validate(JSON.parse(read('IMG_0005/RallyLab.json')),Infinity,id))
const review=g=>toReviewData(g,3,false)
const score=g=>review(g).rows.at(-1).post.join('-')
const g=readGame(),r=g.rows[9],before=JSON.stringify(r.shots)
const call={kind:'主動失誤',player:'志弘',winner:'A',check:false}
assert.equal(score(g),'20-22')
for(const changes of [{kind:'有效進攻'},{player:'Ethan'},{kind:'末拍待核'},{kind:'發球失誤'},{winner:'B'}]){
  assert.throws(()=>calls.storePublic(g,r,{...call,...changes}))
}
assert.equal(store.size,0)
calls.storePublic(g,r,call)
assert.equal(review(g).rows.filter(r=>r.check).length,1)
assert.equal(score(g),'21-21')
assert.equal(r.keyShot,null)
assert.equal(JSON.stringify(r.shots),before)
assert.equal(score(readGame('match-004')),'20-22')
const saved=readGame()
assert.equal(score(saved),'21-21')
const dashboard=overviewData([saved])[0]
assert.equal(dashboard.rows.at(-1).post.join('-'),'21-21')
assert.equal(dashboard.rows.filter(r=>r.kind==='非受迫性失誤').length,9)
assert.equal(dashboard.rows.filter(r=>r.kind==='主動失誤').length,10)
calls.storePublic(saved,saved.rows[9],{...call,winner:''})
assert.equal(score(saved),'20-21')
assert.ok(saved.rows[9].check)
calls.storePublic(saved,saved.rows[9],null)
assert.equal(score(saved),'20-22')
assert.equal(saved.rows[9].keyShot,3)
assert.equal(saved.rows[9].player,'Ethan')
assert.equal(store.size,0)
const [one,two]=calls.classic(data)
const finals=()=>classicGames().map(g=>g.final?.join('-')).join('/')
assert.equal(finals(),'16-21/20-22')
calls.storePublic(two,two.rows[0],{...call,player:'柏潔',winner:'B'})
two.sync()
assert.equal(finals(),'16-21/19-23')
assert.equal(two.rows[21].adjustment.join(','),'1,0')
calls.storePublic(one,one.rows[0],{kind:'末拍待核',player:'',winner:'',check:false})
one.sync()
assert.equal(finals(),'/19-23')
assert.ok(one.rows[0].check)
for(const game of [one,two]){
  calls.storePublic(game,game.rows[0],null)
  game.sync()
}
assert.equal(finals(),'16-21/20-22')
console.log('PASS · 回合歸屬、得分校準、未計分、跨頁統計、逐拍保留與還原')
