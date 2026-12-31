// Offline model and API tests. Never contact GitHub or read credentials.
const assert=require('node:assert/strict')
const vm=require('node:vm')
const read=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'..',name),'utf8')
const drafts=new Map()
const empty=()=>({version:1,calls:{}})
let pages=empty(),remote=empty(),writes=0,owner='ethan0228',responseCode=200
const context={
  localStorage:{getItem:k=>drafts.get(k)??null,setItem:(k,v)=>drafts.set(k,v),removeItem:k=>drafts.delete(k)},
  TextDecoder,TextEncoder,atob,btoa,AbortSignal,
  async fetch(url,options){
    if(url==='public-rulings.json')return {ok:true,json:()=>JSON.parse(JSON.stringify(pages))}
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    if(url==='https://api.github.com/user')return {ok:true,json:()=>({login:owner})}
    const file='https://api.github.com/repos/ethan0228/badmintan/contents/public-rulings.json'
    if(options.method==='GET'){
      assert.equal(url,file+'?ref=main')
      return {ok:true,json:()=>({sha:'original',encoding:'base64',content:Buffer.from(JSON.stringify(remote)).toString('base64')})}
    }
    assert.equal(url,file)
    assert.equal(options.method,'PUT')
    const body=JSON.parse(options.body)
    assert.equal(body.sha,'original')
    assert.equal(body.branch,'main')
    if(responseCode!==200)return {ok:false,status:responseCode}
    remote=JSON.parse(Buffer.from(body.content,'base64').toString())
    writes++
    return {ok:true,json:()=>({commit:{sha:'updated'}})}
  }
}
const start=async()=>{
  const scope={...context}
  vm.runInNewContext(['history.js','rulings.js','review-publish.js'].map(read).join('\n')+
    '\nthis.calls=RallyCalls;this.publisher=RallyPublisher;this.data=classicData',scope)
  await scope.calls.init()
  return scope
}
function match(calls){
  const game=JSON.parse(read('IMG_0005/RallyLab.json'))
  return calls.loadPublic({...game,id:'IMG_0005'})
}
;(async()=>{
  const {calls,publisher,data}=await start()
  assert.ok(calls.ready())
  assert.throws(()=>calls.parseFile({version:1,calls:{unexpected:{}}}))
  const game=match(calls)
  const call={kind:'主動失誤',player:'志弘',winner:'A',check:false}
  calls.storePublic(game,game.rows[9],call)
  calls.storePublic(game,game.rows[12],{...call,check:true})
  calls.storePublic(game,game.rows[14],{...call,winner:''})
  const batch=calls.batch(game)
  assert.equal(batch.length,1)
  assert.equal(batch[0].id,'IMG_0005:10')
  assert.ok(calls.fresh(game,batch))
  const [first]=calls.classic(data)
  calls.storePublic(first,first.rows[6],call)
  remote=calls.merge({},calls.batch(first))
  const mock='github_pat_'+'offline'
  owner='visitor'
  await assert.rejects(publisher.connect(mock),/擁有者/)
  owner='ethan0228'
  const send=await publisher.connect(mock)
  await assert.rejects(send(batch,()=>false),/已變動/)
  responseCode=409
  await assert.rejects(send(batch,()=>true),/衝突/)
  assert.equal(writes,0)
  assert.ok(calls.fresh(game,batch))
  responseCode=200
  assert.equal(await send(batch,()=>true),'updated')
  assert.equal(await send(batch,()=>true),'')
  assert.equal(writes,1)
  assert.deepEqual(Object.keys(remote.calls),['classic-1:7','IMG_0005:10'])
  assert.deepEqual(Object.keys(remote.calls['IMG_0005:10']).sort(),['end','kind','player','start','winner'])
  assert(!JSON.stringify(remote).includes(mock))
  assert(!JSON.stringify([...drafts]).includes(mock))
  pages=remote
  calls.acknowledge(game,batch)
  assert.equal(calls.batch(game).length,0)
  assert.equal(drafts.size,3)
  drafts.clear()
  const viewer=await start()
  const updated=match(viewer.calls)
  viewer.calls.classic(viewer.data)
  assert.equal(viewer.data.rows[36].post.join('-'),'17-20')
  assert.equal(updated.rows[9].player,'志弘')
  assert.equal(updated.rows[9].check,false)
  assert.equal(updated.rows[9].reviewed,true)
  assert.equal(viewer.calls.batch(updated).length,0)
  viewer.calls.storePublic(updated,updated.rows[9],{...call,kind:'有效進攻',player:'Ethan'})
  const replacement=viewer.calls.batch(updated)
  remote.calls['IMG_0005:10'].kind='非受迫性失誤'
  await assert.rejects(send(replacement,()=>true),/新版判讀/)
  assert.equal(writes,1)
  const latest=await start()
  const row=match(latest.calls).rows[9]
  assert.equal(row.kind,'非受迫性失誤')
  assert.ok(latest.calls.conflict(row))
  console.log('PASS · 權限、公開複核、排除待核、衝突保護與跨場次合併')
})().catch(e=>{console.error(e);process.exitCode=1})
