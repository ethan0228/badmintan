async function publicData(id){
  await RallyCalls.init()
  const response=await fetch(id+'/RallyLab.json',{cache:'no-cache'})
  if(!response.ok)throw Error('無法讀取公開分析')
  return RallyCalls.loadPublic(validateAnalysis(await response.json(),Infinity,id))
}

function addPublicCard(game,index){
  const card=element($('publicGames'),'a')
  card.href=reviewURL(game.id)
  card.className='card'
  const pending=game.rows.filter(row=>!row.winner).length
  const num=index+3
  const reviewed=game.rows.filter(r=>r.reviewed).length
  element(card,'small',String(num).padStart(2,'0')+'　'+game.date+(game.complete?'':' · 推估'))
  element(card,'strong',score(game.rows))
  element(card,'div','第 '+num+' 場 · '+game.rows.length+' 回合'+(pending?' · '+pending+' 球待確認':'')+' ↗')
  element(card,'span',game.teamA+' vs '+game.teamB)
  if(reviewed)element(card,'div','複核紀錄 '+reviewed+' 球')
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
  await RallyCalls.init()
  RallyCalls.classic(classicData)
  const games=classicGames()
  games.forEach((g,i)=>{
    const card=$('publicGames').children[i]
    card.querySelector('strong').textContent=g.rows.at(-1).post.join(' – ')
    if(g.rows.some(r=>r.reviewed))element(card,'div','含複核紀錄')
  })
  const remaining=new Set(local)
  for(const game of await publicGames){
    // A corrected release can add an opening rally. Match old imports by their cut times.
    const cuts=new Set(game.rows.map(r=>r.start+':'+r.end))
    const copies=local.filter(m=>m.date===game.date && m.title===game.title && m.rows.length &&
      (m.rows[0].start===game.rows[0].start ||
       (m.rows.length===game.rows.length-1&&m.rows.every(r=>cuts.has(r.start+':'+r.end)))))
    for(const item of copies)remaining.delete(item)
    const copy=copies.find(m=>m.rows[0].start===game.rows[0].start)
    // A saved import may predate the published rally rulings. Leave it intact in the library.
    const older=copy&&game.rows.every(r=>r.reason)&&!copy.rows.some(r=>r.reason)
    games.push(copy&&!older&&!game.rows.some(r=>r.reviewed) ? {...copy,gameNumber:game.gameNumber} : game)
  }
  showDashboard([...games,...remaining])
  try{
    const scope=sessionStorage.getItem('rallylab:scope')
    sessionStorage.removeItem('rallylab:scope')
    const menu=$('gameSelect')
    if(scope&&scope!=='all'&&Array.from(menu.options).some(o=>o.value===scope)){
      menu.value=scope
      menu.onchange()
    }
  }catch{}
}

// Reload stale overview data when navigating back or reviewing in another tab.
if(!matchId){
  const refresh=()=>{
    if(!$('upload').hidden)return
    try{sessionStorage.setItem('rallylab:scope',$('gameSelect').value)}catch{}
    location.reload()
  }
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()})
  window.addEventListener('storage',e=>{if(e.key?.startsWith(RallyCalls.prefix))refresh()})
}

// Keep old shared links working.
if(published)location.replace(reviewURL(matchId))
else openLibrary()
