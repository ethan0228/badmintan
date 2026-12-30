// This companion has a single write target. GitHub credentials never enter the web app.
'use strict'
const http=require('node:http')
const crypto=require('node:crypto')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {execFile}=require('node:child_process')
const calls=require('../rulings.js')
const origin='https://ethan0228.github.io'
const port=38527
const repo='repos/ethan0228/badmintan/contents/'
const ledger=repo+'public-rulings.json'
const account='ethan0228'
const gh=path.join(os.homedir(),'.local/bin/gh')
const state=path.join(os.homedir(),'Library/Application Support/Rally Lab')
const paired=path.join(state,'browser-public-key')
function check(ok,message='無效的複核請求。'){
  if(!ok)throw Error(message)
}
function run(file,args,input,timeout=30000){
  return new Promise((resolve,reject)=>{
    const child=execFile(file,args,{timeout,maxBuffer:8000000,cwd:os.homedir(),
      env:{HOME:os.homedir(),PATH:'/usr/bin:/bin',GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1'}},
      (error,stdout)=>error?reject(Error('Mac 未能完成請求，請檢查 GitHub 登入、網路與最新版本。')):resolve(stdout))
    child.stdin.on('error',()=>{})
    child.stdin.end(input)
  })
}
async function github(endpoint,body){
  const args=['api','--hostname','github.com',endpoint]
  if(body)args.push('--method','PUT','--input','-')
  return JSON.parse(await run(gh,args,body?JSON.stringify(body):undefined))
}
async function identity(api){
  check((await api('user')).login===account,'Mac 的 GitHub CLI 帳號必須是 ethan0228。')
  check((await api('repos/ethan0228/badmintan')).permissions?.push,'此帳號沒有專案寫入權限。')
}
async function readFile(api,name){
  const file=await api(repo+name+'?ref=main')
  if(file.encoding==='none'&&file.sha&&name.endsWith('/RallyLab.json')){
    const blob=await api('repos/ethan0228/badmintan/git/blobs/'+file.sha)
    file.encoding=blob.encoding
    file.content=blob.content
  }
  check(file.encoding==='base64'&&file.content&&file.sha,'無法核對 GitHub 上的比賽資料。')
  return {text:Buffer.from(file.content,'base64').toString('utf8'),sha:file.sha}
}
async function source(api,id){
  if(/^classic-[12]$/.test(id)){
    const line=(await readFile(api,'history.js')).text.split('\n').find(s=>s.startsWith('const classicData='))
    check(line)
    const data=JSON.parse(line.slice('const classicData='.length))
    const players=Array.from('EBGT',k=>data.names[k])
    return {players,rows:data.rows.filter(r=>r.g===Number(id.slice(-1))).map(r=>({
      start:r.a/30,end:r.b/30,server:data.names[r.s]
    }))}
  }
  check(/^(IMG_0005|match-\d{3,})$/.test(id))
  const ids=JSON.parse((await readFile(api,'public-matches.json')).text)
  check(Array.isArray(ids)&&ids.includes(id),'此場次尚未公開。')
  const data=JSON.parse((await readFile(api,id+'/RallyLab.json')).text)
  check(data.players?.length===4&&Array.isArray(data.rows))
  return data
}
async function publish(api,changes){
  check(Array.isArray(changes)&&changes.length&&changes.length<=500)
  const match=changes[0]?.id?.split(':')[0]
  check(/^(classic-[12]|IMG_0005|match-\d{3,})$/.test(match))
  await identity(api)
  const game=await source(api,match)
  const seen=new Set()
  const updates=changes.map(({id,base,value})=>{
    const n=Number(id.split(':')[1]),r=game.rows[n-1]
    check(r&&id===match+':'+n&&!seen.has(n)&&typeof base==='string')
    seen.add(n)
    check(r.start===value.start&&r.end===value.end,'回合時間已變更，請重新整理核對。')
    const {player,kind,winner}=value
    check([0,1,2,3].includes(player)&&kind!==calls.pending&&['A','B'].includes(winner))
    const err=calls.error({kind,winner,player:game.players[player],check:false},game.players,r.server)
    check(!err,err)
    return {id,base,value:{start:r.start,end:r.end,kind,player,winner}}
  })
  const file=await readFile(api,'public-rulings.json')
  const merged=calls.merge(calls.parseFile(JSON.parse(file.text)),updates)
  if(!merged)return ''
  const content=Buffer.from(JSON.stringify(merged,null,2)+'\n')
  check(content.length<950000,'複核檔接近大小上限。')
  const result=await api(ledger,{message:'Publish '+updates.length+' reviewed rallies for '+match,
    branch:'main',sha:file.sha,content:content.toString('base64')})
  return result.commit.sha
}

async function approve(code){
  const prompt='RALLY LAB 配對碼 '+code+'。僅在你剛按下「配對這台 Mac」，且網站顯示相同號碼時允許。此瀏覽器將可發布 badmintan 的複核結果，並取代先前配對。'
  const result=await run('/usr/bin/osascript',['-e','display dialog "'+prompt+'" buttons {"取消", "允許配對"} default button 1 giving up after 75'],undefined,80000)
  return result.includes('允許配對')
}
const storage={
  get(){return fs.existsSync(paired)?fs.readFileSync(paired,'utf8'):''},
  set(key){
    fs.mkdirSync(state,{recursive:true,mode:0o700})
    fs.writeFileSync(paired,key,{mode:0o600})
  }
}
function companion({api=github,confirm=approve,keys=storage}={}){
  const nonces=new Map()
  let active=false,lastPrompt=0
  return http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    const reply=(status,data)=>{res.writeHead(status);res.end(JSON.stringify(data))}
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    if(req.headers.host!=='127.0.0.1:'+port||req.headers.origin!==origin||req.url!=='/rally/v1')return reply(403,{})
    res.setHeader('Access-Control-Allow-Origin',origin)
    res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Rally-Client')
    res.setHeader('Access-Control-Allow-Methods','POST')
    res.setHeader('Access-Control-Allow-Private-Network','true')
    if(req.method==='OPTIONS')return reply(204,{})
    if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers['x-rally-client']!=='badmintan')return reply(403,{})
    let locked=false
    try{
      let raw=''
      req.setEncoding('utf8')
      for await(const part of req){raw+=part;check(raw.length<120000)}
      const {action,key,payload,signature}=JSON.parse(raw)
      if(action==='challenge'){
        const now=Date.now()
        for(const [id,c] of nonces)if(c.expires<now)nonces.delete(id)
        check(nonces.size<100)
        const nonce=crypto.randomBytes(32).toString('hex')
        const code=String(crypto.randomInt(100000,1000000))
        nonces.set(nonce,{code,expires:now+60000})
        return reply(200,{nonce,code})
      }
      check(typeof payload==='string'&&typeof key==='string'&&key.length<=160)
      const {nonce,operation,changes}=JSON.parse(payload)
      const challenge=nonces.get(nonce)
      nonces.delete(nonce)
      check(challenge&&challenge.expires>=Date.now(),'連線已過期，請再試一次。')
      const pub=crypto.createPublicKey({key:Buffer.from(key,'base64'),type:'spki',format:'der'})
      check(pub.asymmetricKeyType==='ec'&&pub.asymmetricKeyDetails.namedCurve==='prime256v1')
      check(crypto.verify('sha256',Buffer.from(payload),{key:pub,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64')))
      check(!active,'另一個請求正在處理中。')
      active=locked=true
      if(operation==='pair'){
        check(Date.now()-lastPrompt>10000,'請稍候再配對。')
        lastPrompt=Date.now()
        check(await confirm(challenge.code),'未允許配對。')
        await identity(api)
        keys.set(key)
        return reply(200,{paired:true})
      }
      check(keys.get()===key,'此瀏覽器未配對，請重新配對。')
      if(operation==='unpair'){keys.set('');return reply(200,{paired:false})}
      check(operation==='publish')
      return reply(200,{sha:await publish(api,changes)})
    }catch(e){
      reply(400,{error:e.constructor===Error?e.message:'Mac 無法驗證此請求。'})
    }finally{if(locked)active=false}
  })
}
async function main(){
  if(process.argv[2]==='--check'){
    await identity(github)
    const classic=await source(github,'classic-1')
    const third=await source(github,'IMG_0005')
    calls.parseFile(JSON.parse((await readFile(github,'public-rulings.json')).text))
    console.log('ethan0228 · badmintan · push OK ·',classic.rows.length,third.rows.length)
    return
  }
  const open=process.argv[2]==='--open'
  const visit=()=>execFile('/usr/bin/open',['https://ethan0228.github.io/badmintan/archive.html?match=IMG_0005&pair=1'])
  const server=companion()
  server.on('error',e=>{
    if(e.code==='EADDRINUSE'){
      console.log('發布工具已在執行或連接埠已被占用。')
      if(open)visit()
    }else{
      console.error('無法啟動 RALLY LAB 發布工具。')
      process.exitCode=1
    }
  })
  server.listen(port,'127.0.0.1',()=>{
    console.log('RALLY LAB · Mac 發布工具已啟動。關閉此視窗或按 Control + C 可停止。')
    if(open)visit()
  })
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={publish,companion,port,origin}
