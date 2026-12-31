// Run entirely against a temporary local listener, simulated Mac approval and fake GitHub responses.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {once}=require('node:events')
const http=require('node:http')
const {companion,port,origin,publish}=require('./mac-publisher.cjs')
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8')
const ledger='repos/ethan0228/badmintan/contents/public-rulings.json'
const change={id:'IMG_0005:10',base:'',value:{start:357.7333,end:361.4333,player:3,kind:'主動失誤',winner:'A'}}
let approved=false,browserKey='',writes=0,auth='ethan0228',state={version:1,calls:{}}
const api=async (url,body)=>{
  if(url==='user')return {login:auth}
  if(url==='repos/ethan0228/badmintan')return {permissions:{push:true}}
  if(body){
    assert.equal(url,ledger)
    assert.equal(body.branch,'main')
    assert.equal(body.sha,'old')
    state=JSON.parse(Buffer.from(body.content,'base64').toString())
    writes++
    return {commit:{sha:'new'}}
  }
  const name=url.split('/contents/')[1].split('?')[0]
  const content=name==='public-rulings.json'?JSON.stringify(state):read(name)
  return {sha:'old',encoding:'base64',content:Buffer.from(content).toString('base64')}
}
const server=companion({api,confirm:async()=>approved,keys:{get:()=>browserKey,set:key=>{browserKey=key}}})
;(async()=>{
  const crypto=globalThis.crypto
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const address='http://127.0.0.1:'+server.address().port+'/rally/v1'
  const headers={host:'127.0.0.1:'+port,origin,'X-Rally-Client':'badmintan','content-type':'application/json'}
  const send=(data,extra={})=>new Promise((resolve,reject)=>{
    const req=http.request(address,{method:'POST',headers:{...headers,...extra}},res=>{
      let text=''
      res.on('data',c=>text+=c)
      res.on('end',()=>resolve({status:res.statusCode,json:()=>JSON.parse(text)}))
    })
    req.on('error',reject)
    req.end(JSON.stringify(data))
  })
  const challenge={action:'challenge'}
  assert.equal((await send(challenge,{origin:'https://invalid.example'})).status,403)
  assert.equal((await send(challenge,{host:'test.invalid'})).status,403)
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
  const publicKey=Buffer.from(await crypto.subtle.exportKey('spki',pair.publicKey)).toString('base64')
  async function sign(operation,changes){
    const {nonce}=await (await send(challenge)).json()
    const payload=JSON.stringify({operation,changes,nonce})
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,Buffer.from(payload))
    return {key:publicKey,payload,signature:Buffer.from(signature).toString('base64')}
  }
  assert.equal((await send(await sign('publish',[change]))).status,400)
  approved=true
  assert.equal((await send(await sign('pair'))).status,200)
  const valid=await sign('publish',[change])
  assert.equal((await send(valid)).status,200)
  assert.equal((await send(valid)).status,400)
  assert.equal(writes,1)
  assert.deepEqual(state.calls[change.id],change.value)
  assert.equal((await send(await sign('unpair'))).status,200)
  assert.equal((await send(await sign('publish',[change]))).status,400)
  for(const patch of [{start:0},{winner:'B'},{kind:'末拍待核'},{player:0},{winner:''}]){
    await assert.rejects(publish(api,[{...change,value:{...change.value,...patch}}]))
  }
  await assert.rejects(publish(api,[{...change,id:'unpublished:1'}]))
  auth='other'
  await assert.rejects(publish(api,[change]))
  auth='ethan0228'
  const [first]=JSON.parse(read('history.js').split('\n')[1].slice('const classicData='.length)).rows
  await publish(api,[{id:'classic-1:1',base:'',value:{start:first.a/30,end:first.b/30,kind:'有效進攻',player:0,winner:'A'}}])
  assert.equal(writes,2)
  assert.equal(Object.keys(state.calls).length,2)
  console.log('PASS · Mac 配對與撤銷、來源、一次性驗證、帳號、回合與寫入範圍')
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
