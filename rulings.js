// Public matches are immutable. Store only the viewer's decisions, keyed to the original cut.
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
  function loadPublic(game){
    for(const row of game.rows){
      try{
        const call=JSON.parse(localStorage.getItem(key(game,row)))
        if(!call||error(call,game.players,row.server))continue
        originals.set(row,pick(row))
        Object.assign(row,update(row,call))
      }catch{/* Browsing must still work with disabled storage. */}
    }
    return game
  }
  function storePublic(game,row,call){
    const id=key(game,row)
    if(call&&error(call,game.players,row.server))throw Error('Invalid ruling')
    if(call)localStorage.setItem(id,JSON.stringify(call))
    else localStorage.removeItem(id)
    const next=update(row,call)
    if(call)originals.set(row,original(row))
    else originals.delete(row)
    for(const k of fields)delete row[k]
    Object.assign(row,next)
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
  return {kinds,pending,error,edited,original,classic,loadPublic,storePublic,storeLocal,prefix}
})()
