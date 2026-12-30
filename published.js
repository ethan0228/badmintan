async function publicData(id){
  const response=await fetch(id+'/RallyLab.json',{cache:'no-cache'})
  if(!response.ok)throw Error('無法讀取公開分析')
  return validateAnalysis(await response.json(),Infinity,id)
}

function addPublicCard(game,index){
  const card=element($('publicGames'),'a')
  card.href=reviewURL(game.id)
  card.className='card'
  const pending=game.rows.filter(row=>!row.winner).length
  const num=index+3
  element(card,'small',String(num).padStart(2,'0')+'　'+game.date+(game.complete?'':' · 推估'))
  element(card,'strong',score(game.rows))
  element(card,'div','第 '+num+' 場 · '+game.rows.length+' 回合'+(pending?' · '+pending+' 球待確認':'')+' ↗')
  element(card,'span',game.teamA+' vs '+game.teamB)
}

const publicGames=matchId ? null : (async()=>{
  try{
    const response=await fetch('public-matches.json',{cache:'no-cache'})
    if(!response.ok)throw Error()
    const ids=await response.json()
    if(!Array.isArray(ids)||new Set(ids).size!==ids.length ||
       ids.some((id,i)=>id!==(i===0?'IMG_0005':'match-'+String(i+3).padStart(3,'0'))))throw Error()
    const results=await Promise.allSettled(ids.map(publicData))
    const games=[]
    results.forEach((result,index)=>{
      if(result.status==='fulfilled'){
        result.value.gameNumber=index+3
        addPublicCard(result.value,index)
        games.push(result.value)
      }else report('部分公開場次尚未載入，請稍後重新整理。')
    })
    return games
  }catch{
    report('公開場次清單暫時無法讀取。')
    return []
  }
})()

async function showOverview(local){
  const games=classicGames()
  const remaining=new Set(local)
  for(const game of await publicGames){
    const copy=local.find(m=>m.date===game.date && m.title===game.title &&
      m.rows[0]?.start===game.rows[0].start)
    if(copy)remaining.delete(copy)
    // A saved import may predate the published rally rulings. Leave it intact in the library.
    const older=copy&&game.rows.every(r=>r.reason)&&!copy.rows.some(r=>r.reason)
    games.push(copy&&!older ? {...copy,gameNumber:game.gameNumber} : game)
  }
  showDashboard([...games,...remaining])
}

// Keep old shared links working.
if(published)location.replace(reviewURL(matchId))
else openLibrary()
