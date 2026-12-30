// Public replays contain their own graphics. Only the in-memory player timeline
// is translated to the cut. Downloads remain aligned with the uncut source.
async function publicData(){
  const response=await fetch('IMG_0005/RallyLab.json')
  if(!response.ok)throw Error('無法讀取第三場分析')
  return validateAnalysis(await response.json(),Infinity,'IMG_0005')
}

async function showCareers(local){
  const games=[...classics,...local]
  try{
    const third=await publicData()
    // An imported copy can have corrections. Prefer it over the public version.
    const copy=local.some(m=>m.date===third.date&&m.title===third.title&&
      m.rows[0]?.start===third.rows[0].start)
    if(!copy)games.push(third)
  }catch{
    report('第三場公開資料暫時無法讀取，球員統計尚未納入該場。')
  }
  careers(games)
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
    for(const pts of [r.ball,...Object.values(r.tracks)]){
      for(const point of pts)point[0]=cut(point[0])
    }
  }
  return data
}

async function openPublished(){
  try{
    match=useCutTimeline(await publicData())
    $('publishedFiles').hidden=false
    for(const el of [$('backup'),$('export'),$('modes').firstElementChild,
      $('replace').closest('label'),$('movie'),$('edit').closest('details'),
      $('complete').closest('label'),$('erase')])el.hidden=true
    toggles.forEach((box,i)=>{box.parentElement.hidden=i!==6})
    watchReplay(v)
    review()
  }catch(e){report('第三場載入失敗，請重新整理。'+e.message)}
}

function switchPublished(next){
  const time=v.currentTime,rate=v.playbackRate,resume=!v.paused
  v.onloadedmetadata=()=>{
    v.currentTime=time
    v.playbackRate=rate
    if(resume)v.play().catch(()=>report('請點影片播放'))
  }
  v.src='IMG_0005/'+next+'.mp4'
}

if(published)openPublished()
else openLibrary()
