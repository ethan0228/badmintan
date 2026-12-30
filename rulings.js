// Apply confirmed public rulings to immutable cuts, then apply this viewer’s drafts.
const RallyCalls=(()=>{
  const prefix='rallylab:ruling:1:'
  const codes=[...'EBGT']
  const kinds=['有效進攻','防守反擊','發球失誤','非受迫性失誤','主動失誤','末拍待核']
  const pending=kinds[5]
  const fields=['kind','player','winner','check','keyShot','reason','reviewed']
  const pick=row=>Object.fromEntries(fields.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]))
  const originals=new WeakMap()
  const edited=row=>originals.has(row)||!!row.rulingOriginal
  const original=row=>originals.get(row)||pick(row.rulingOriginal||row)
  const key=(game,row)=>prefix+game.id+':'+row.start+':'+row.end
  function error(call,players,server){
    if(typeof call.check!=='boolean'||typeof call.player!=='string')return '回合資料不完整。'
    if(!kinds.includes(call.kind)||!['A','B',''].includes(call.winner))return '請選擇分類與得分方。'
    if(call.kind===pending)return call.player?'末拍待核不指定球員。':''
    if(!players.includes(call.player))return '請選擇關鍵球員。'
    if(call.kind==='發球失誤'&&server&&call.player!==server)return '發球失誤應記在發球者名下。'
    const team=players.indexOf(call.player)<2?'A':'B'
    const point=kinds.indexOf(call.kind)<2?team:(team==='A'?'B':'A')
    return call.winner&&call.winner!==point?'依此分類和球員，應由 '+point+' 隊得分。請核對得分方或球員。':''
  }
  function update(row,call){
    const base=original(row)
    const next={...row}
    for(const k of fields)delete next[k]
    delete next.rulingOriginal
    Object.assign(next,base)
    if(!call)return next
    const check=call.kind===pending||!call.winner||call.check===true
    const changed=call.kind!==base.kind||call.player!==base.player||call.winner!==base.winner
    Object.assign(next,{kind:call.kind,player:call.player,winner:call.winner,check,reviewed:true})
    if(changed){
      next.reason='依影片人工複核調整。'
      if(call.kind!==base.kind||call.player!==base.player)next.keyShot=null
    }
    return next
  }
  let shared={},available=false,loading
  const published=new WeakMap()
  const stale=new WeakSet()
  const stamp=value=>value?JSON.stringify([value.start,value.end,value.kind,value.player,value.winner]):''
  function parseFile(data){
    if(data?.version!==1||!data.calls||typeof data.calls!=='object'||Array.isArray(data.calls))
      throw Error('無法辨識公開複核檔。')
    for(const [name,c] of Object.entries(data.calls)){
      if(!/^(classic-[12]|IMG_0005|match-\d{3,}):[1-9]\d*$/.test(name)||
         !c||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||c.end<=c.start||
         !kinds.includes(c.kind)||c.kind===pending||![0,1,2,3].includes(c.player)||!['A','B'].includes(c.winner)||
         Object.keys(c).length!==5)throw Error('公開複核檔含無效回合。')
    }
    return data.calls
  }
  async function readFile(version=''){
    const res=await fetch('public-rulings.json'+version,{cache:'no-store',signal:AbortSignal.timeout(12000)})
    if(!res.ok)throw Error('無法載入公開複核檔。')
    return parseFile(await res.json())
  }
  function init(){
    if(!loading)loading=readFile().then(data=>{shared=data;available=true}).catch(()=>{
      const msg=document.createElement('p')
      msg.className='warn'
      msg.textContent='暫時無法載入公開複核，以下統計可能不是最新版。請重新整理後再發布。'
      document.querySelector('main').prepend(msg)
    })
    return loading
  }
  function encode(game,row,call){
    return {start:row.start,end:row.end,kind:call.kind,player:game.players.indexOf(call.player),winner:call.winner}
  }
  function loadPublic(game){
    for(const [i,row] of game.rows.entries()){
      const live=shared[game.id+':'+(i+1)]
      if(live){
        const call={kind:live.kind,player:game.players[live.player],winner:live.winner,check:false}
        if(live.start!==row.start||live.end!==row.end||error(call,game.players,row.server)){
          stale.add(row)
          continue
        }
        Object.assign(row,update(row,call))
        published.set(row,live)
      }
      try{
        const id=key(game,row)
        const call=JSON.parse(localStorage.getItem(id))
        if(!call||error(call,game.players,row.server))continue
        if(live&&!call.check&&stamp(live)===stamp(encode(game,row,call))){
          localStorage.removeItem(id)
          continue
        }
        if((call.base||'')!==stamp(live)){
          stale.add(row)
          continue
        }
        originals.set(row,pick(row))
        Object.assign(row,update(row,call))
      }catch{/* Browsing must still work with disabled storage. */}
    }
    return game
  }
  function storePublic(game,row,call){
    const id=key(game,row)
    const live=published.get(row)
    if(call&&error(call,game.players,row.server))throw Error('Invalid ruling')
    if(call&&live&&!call.check&&stamp(live)===stamp(encode(game,row,call)))call=null
    if(call)localStorage.setItem(id,JSON.stringify({...call,base:stamp(live)}))
    else localStorage.removeItem(id)
    stale.delete(row)
    const next=update(row,call)
    if(call)originals.set(row,original(row))
    else originals.delete(row)
    for(const k of fields)delete row[k]
    Object.assign(row,next)
  }
  function batch(game){
    const result=[]
    for(const [i,row] of game.rows.entries()){
      if(!originals.has(row)||row.check||!row.winner||row.kind===pending||error(row,game.players,row.server))continue
      result.push({id:game.id+':'+(i+1),base:stamp(published.get(row)),value:encode(game,row,row)})
    }
    return result
  }
  function fresh(game,changes){
    return changes.every(({id,value})=>{
      const row=game.rows[Number(id.split(':')[1])-1]
      try{
        const draft=JSON.parse(localStorage.getItem(key(game,row)))
        return draft&&!draft.check&&stamp(encode(game,row,draft))===stamp(value)
      }catch{return false}
    })
  }
  function merge(remote,changes){
    const calls={...remote}
    let changed=false
    for(const {id,base,value} of changes){
      if(stamp(remote[id])===stamp(value))continue
      if(stamp(remote[id])!==base)throw Error('第 '+id.split(':')[1]+' 球已有新版判讀。請重新整理，核對公開結果後再修改。')
      calls[id]=value
      changed=true
    }
    parseFile({version:1,calls})
    return changed?{version:1,calls}:null
  }
  // Retire only the exact draft acknowledged by Pages. An intervening edit stays local.
  function acknowledge(game,changes){
    for(const {id,value} of changes){
      const row=game.rows[Number(id.split(':')[1])-1]
      const storageKey=key(game,row)
      const confirmed={kind:value.kind,player:game.players[value.player],winner:value.winner,check:false}
      const changed=row.check||stamp(encode(game,row,row))!==stamp(value)
      try{
        const draft=JSON.parse(localStorage.getItem(storageKey))
        if(draft&&!draft.check&&stamp(encode(game,row,draft))===stamp(value))localStorage.removeItem(storageKey)
        else if(draft&&changed&&stamp(encode(game,row,draft))===stamp(encode(game,row,row))){
          localStorage.setItem(storageKey,JSON.stringify({...draft,base:stamp(value)}))
        }
      }catch{}
      if(changed)originals.set(row,pick(update(row,confirmed)))
      else originals.delete(row)
      published.set(row,value)
      shared[id]=value
    }
  }
  // Read and write a single local rally in the same transaction. Keep the original video untouched.
  async function storeLocal(game,index,call){
    const row=game.rows[index]
    if(call&&error(call,game.players,row.server))throw Error('Invalid ruling')
    const next=update(row,call)
    if(call)next.rulingOriginal=original(row)
    validateAnalysis({...game,rows:[next]},Infinity,game.id)
    await new Promise((resolve,reject)=>{
      const open=indexedDB.open('rally-library',1)
      open.onerror=()=>reject(open.error)
      open.onupgradeneeded=()=>open.transaction.abort()
      open.onsuccess=()=>{
        const db=open.result
        const tx=db.transaction('matches','readwrite')
        const table=tx.objectStore('matches'),req=table.get(game.id)
        tx.onabort=()=>{db.close();reject(tx.error||Error('conflict'))}
        tx.oncomplete=()=>{db.close();resolve()}
        req.onsuccess=()=>{
          const saved=req.result
          if(!saved||JSON.stringify(saved.players)!==JSON.stringify(game.players))return tx.abort()
          // Normalize optional defaults in older imports before checking for concurrent edits.
          try{validateAnalysis(saved,Infinity,game.id)}catch{return tx.abort()}
          if(JSON.stringify(saved.rows)!==JSON.stringify(game.rows))return tx.abort()
          saved.rows[index]=next
          table.put(saved,game.id)
        }
      }
    })
    game.rows[index]=next
    try{localStorage.setItem(prefix+'local',String(Date.now()))}catch{}
  }

  // Carry over the original score adjustments, including the called score in game two.
  function classic(data){
    const players=codes.map(k=>data.names[k])
    const games=[]
    for(const g of [1,2]){
      const list=data.rows.filter(r=>r.g===g)
      const rows=list.map((r,i)=>({
        start:r.a/30,end:r.b/30,server:data.names[r.s],player:r.p==='-'?'':data.names[r.p],
        winner:'AB'[r.w]||'',kind:data.cats[r.k],check:r.check,
        adjustment:r.score.map((v,j)=>v-(list[i-1]?.post[j]||0))
      }))
      const game=loadPublic({id:'classic-'+g,players,rows})
      game.sync=()=>{
        const score=[0,0]
        rows.forEach((row,i)=>{
          const r=list[i]
          row.adjustment.forEach((n,j)=>score[j]+=n)
          r.score=[...score]
          r.w='AB'.indexOf(row.winner||'?')
          if(r.w>=0)score[r.w]++
          r.post=[...score]
          r.k=Object.keys(data.cats).find(k=>data.cats[k]===row.kind)
          r.p=codes[players.indexOf(row.player)]||'-'
          r.check=row.check
          r.reviewed=row.reviewed
          r.reason=row.reason
        })
      }
      game.sync()
      games.push(game)
    }
    return games
  }
  return {kinds,pending,error,edited,original,classic,loadPublic,storePublic,storeLocal,prefix,
    init,parseFile,readFile,batch,fresh,merge,acknowledge,stamp,ready:()=>available,
    isPublished:row=>published.has(row),conflict:row=>stale.has(row)}
})()

if(typeof module!=='undefined')module.exports=RallyCalls
