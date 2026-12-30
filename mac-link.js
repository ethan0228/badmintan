// Only a non-exportable, browser-specific signing key is kept here. GitHub stays on the Mac.
const MacLink=(()=>{
  const endpoint='http://127.0.0.1:38527/rally/v1'
  const b64=data=>btoa(String.fromCharCode(...new Uint8Array(data)))
  function stored(value){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('badmintan-mac-publisher',1)
      open.onupgradeneeded=()=>open.result.createObjectStore('device')
      open.onerror=()=>reject(Error('無法儲存配對，請允許此網站使用瀏覽器儲存空間。'))
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('device',value===undefined?'readonly':'readwrite')
        const table=tx.objectStore('device')
        const request=value===undefined?table.get('key'):value===null?table.delete('key'):table.put(value,'key')
        tx.oncomplete=()=>{db.close();resolve(request.result)}
        tx.onabort=()=>{db.close();reject(Error('無法儲存瀏覽器配對。'))}
      }
    })
  }
  async function post(data,timeout=90000){
    let response
    try{
      response=await fetch(endpoint,{method:'POST',cache:'no-store',redirect:'error',credentials:'omit',
        headers:{'Content-Type':'application/json','X-Rally-Client':'badmintan'},referrerPolicy:'no-referrer',
        body:JSON.stringify(data),signal:AbortSignal.timeout(timeout)})
    }catch{throw Error('無法連線到這台 Mac。請確認發布工具已啟動，並允許瀏覽器存取本機網路。')}
    const result=await response.json()
    if(!response.ok)throw Error(result.error||'Mac 無法驗證配對，請重新連線。')
    return result
  }
  async function signed(pair,operation,changes,showCode,unchanged){
    const {nonce,code}=await post({action:'challenge'},30000)
    if(!/^[a-f0-9]{64}$/.test(nonce)||!/^\d{6}$/.test(code))throw Error('Mac 驗證失敗。')
    if(showCode)showCode(code)
    const key=b64(await crypto.subtle.exportKey('spki',pair.publicKey))
    const payload=JSON.stringify({nonce,operation,changes})
    const signature=b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,new TextEncoder().encode(payload)))
    if(unchanged&&!unchanged())throw Error('待發布清單已變動，請再次核對。')
    return post({key,payload,signature},150000)
  }
  async function pair(showCode){
    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
    const result=await signed(keys,'pair',undefined,showCode)
    if(!result.paired)throw Error('配對未完成。')
    await stored(keys)
  }
  async function send(changes,unchanged){
    const keys=await stored()
    if(!keys)throw Error('請先配對此瀏覽器。')
    const result=await signed(keys,'publish',changes,null,unchanged)
    if(typeof result.sha!=='string')throw Error('未收到 GitHub 的提交結果。')
    return result.sha
  }
  async function unpair(){
    const keys=await stored()
    try{if(keys)await signed(keys,'unpair')}
    finally{await stored(null)}
  }
  return {pair,send,unpair,paired:async()=>!!(await stored())}
})()
