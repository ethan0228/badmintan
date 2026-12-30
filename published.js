// Public replays contain their own graphics. Only the in-memory player timeline
// is translated to the cut. Downloads remain aligned with the uncut source.
async function publicData(id){
  const response=await fetch(id+'/RallyLab.json')
  if(!response.ok)throw Error('無法讀取公開分析')
  return validateAnalysis(await response.json(),Infinity,id)
}

function addPublicCard(game,index){
  const card=element($('publicGames'),'a')
  card.href='?match='+game.id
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
    games.push(copy ? {...copy,gameNumber:game.gameNumber} : game)
  }
  showDashboard([...games,...remaining])
}

function useCutTimeline(data){
  const fps=data.fps
  let expected=0
  for(const r of data.rows){
    const first=Math.round(r.start*fps), last=Math.round(r.end*fps)
    if(r.cutFrame!==expected||first>=last)throw Error('剪輯時間與分析不符')
    expected+=last-first
    r.frameOffset=r.cutFrame-first
    r.start=r.cutFrame/fps
    r.end=expected/fps
    const cut=t=>Math.max(r.start,Math.min(r.end,t+r.frameOffset/fps))
    for(const h of r.shots)h.time=+cut(h.time).toFixed(4)
    for(const pts of [r.ball||[],...Object.values(r.tracks||{})]){
      for(const point of pts)point[0]=cut(point[0])
    }
  }
  return data
}

async function openPublished(){
  try{
    match=useCutTimeline(await publicData(matchId))
    for(const link of $('publishedFiles').querySelectorAll('[data-file]'))link.href=matchId+'/'+link.dataset.file
    $('publishedFiles').hidden=false
    for(const el of [$('backup'),$('export'),$('modes').firstElementChild,
      $('replace').closest('label'),$('movie'),$('edit').closest('details'),
      $('complete').closest('label'),$('erase')])el.hidden=true
    toggles.forEach((box,i)=>{box.parentElement.hidden=i!==6})
    watchReplay(v)
    review()
  }catch(e){report('公開場次載入失敗，請重新整理。'+e.message)}
}

function switchPublished(next){
  const time=v.currentTime,rate=v.playbackRate,resume=!v.paused
  v.onloadedmetadata=()=>{
    v.currentTime=time
    v.playbackRate=rate
    if(resume)v.play().catch(()=>report('請點影片播放'))
  }
  v.src=matchId+'/'+next+'.mp4'
}

if(published)openPublished()
else openLibrary()
