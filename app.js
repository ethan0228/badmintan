const $ = id => document.getElementById(id)
const v = $('video'), statusLine = $('status')
const fields = ['start','end','winner','kind','note']
let db, match, selected, stopAt, scanning = false
const report = text => statusLine.textContent = text
const error = () => report('無法讀寫本機資料，請確認瀏覽器允許網站儲存且空間足夠。')
const matchId = new URLSearchParams(location.search).get('match')
const published = matchId === 'IMG_0005' || /^match-[0-9]{3,}$/.test(matchId)
const reviewURL=id=>'archive.html?match='+encodeURIComponent(id)
const hasAnalysis=data=>data.players?.length===4&&data.rows.length>0
function openLibrary(){
  function unavailable(){
    error()
    if(!matchId)showOverview([])
  }
  let openDB
  try{openDB=indexedDB.open('rally-library',1)}catch{return unavailable()}
  openDB.onsuccess = () => {db=openDB.result;loadLibrary()}
  openDB.onerror = unavailable
  openDB.onupgradeneeded = () => {
    for(const key of ['matches','videos']) openDB.result.createObjectStore(key)
  }
}
function read(store,id){
  return new Promise((resolve,reject)=>{
    const table = db.transaction(store).objectStore(store)
    const req = id ? table.get(id) : table.getAll()
    req.onsuccess = () => resolve(req.result)
    req.onerror = reject
  })
}
function save(data,file,erase=false){
  return new Promise((resolve,reject)=>{
    const tx = db.transaction(['matches','videos'],'readwrite')
    tx.oncomplete = resolve
    tx.onabort = reject
    const records = tx.objectStore('matches'), videos = tx.objectStore('videos')
    if(erase){
      records.delete(data.id)
      videos.delete(data.id)
    }else{
      records.put(data,data.id)
      if(file) videos.put(file,data.id)
    }
  })
}
function score(rows){
  return rallyScore(rows).join(' – ')
}
function rallyWins(rows){
  return ['A','B'].map(team=>rows.filter(r=>r.winner===team).length).join(' – ')
}
async function loadLibrary(){
  try{
    const id = matchId
    if(id){
      match = await read('matches',id)
      if(!match) return report('此瀏覽器找不到該場次。')
      if(hasAnalysis(match)&&!new URLSearchParams(location.search).has('edit'))
        return location.replace(reviewURL(id))
      return review(await read('videos',id))
    }
    const matches = await read('matches').catch(()=>{error();return []})
    showOverview(matches).catch(()=>report("總覽載入失敗，請重新整理。"))
    for(const m of matches.sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))){
      const link = document.createElement('a')
      link.className = 'card'
      link.href = hasAnalysis(m)?reviewURL(m.id):'?match='+m.id
      const parts = {small:m.date,h2:m.title,strong:score(m.rows),span:m.teamA+' vs '+m.teamB+' · '+m.rows.length+' 回合'}
      for(const [tag,text] of Object.entries(parts)){
        link.appendChild(document.createElement(tag)).textContent = text
      }
      $('matches').append(link)
    }
  }catch{error()}
}
$('add').onclick = () => $('upload').hidden = !$('upload').hidden
$('date').value = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
$('file').onchange = () => $('title').value = $('file').files[0]?.name.replace(/\.[^.]+$/,'') || ''
$('upload').onsubmit = async e => {
  e.preventDefault()
  $('submit').disabled = true
  report('正在檢查影片…')
  const file = $('file').files[0]
  const probe = document.createElement('video')
  probe.preload = 'metadata'
  probe.src = URL.createObjectURL(file)
  const valid = await new Promise(resolve=>{
    probe.onloadedmetadata = () => resolve(probe.videoWidth && isFinite(probe.duration) && probe.duration>0)
    probe.onerror = () => resolve(false)
  })
  const duration = probe.duration
  URL.revokeObjectURL(probe.src)
  if(!valid){
    $('submit').disabled = false
    return report('無法讀取影片，請試用 H.264 MP4。')
  }
  match = {id:String(Date.now()),rows:[],fps:30,version:2}
  for(const key of ['title','date','teamA','teamB']) match[key] = $(key).value
  try{
    if($('ai').files.length){
      try{match = await parseAI($('ai').files[0],duration,match.id)}
      catch(e){$('submit').disabled=false; return report('分析檔錯誤：'+e.message)}
    }
    report('正在儲存影片…')
    await save(match,file)
    if(hasAnalysis(match))return location.assign(reviewURL(match.id))
    history.replaceState(null,'','?match='+match.id)
    review(file,!$('ai').files.length)
  }catch{error(); $('submit').disabled = false}
}
function review(file,auto=false){
  $('dashboard').querySelector('video')?.pause()
  $('home').hidden = true
  $('review').hidden = false
  $('openReview').href=reviewURL(match.id)
  $('name').textContent = match.title
  $('teams').textContent = match.date+'　 A · '+match.teamA+'　 B · '+match.teamB
  v.onerror = () => report('影片無法播放，請確認格式。')
  v.onloadedmetadata = () => {
    report("")
    setup()
    edit(match.rows[0])
    if(auto) scan()
  }
  v.src = URL.createObjectURL(file)
}
function render(){
  $('openReview').hidden=!hasAnalysis(match)
  const rows = match.rows, done = rows.filter(r=>r.winner)
  $('score').textContent = (match.complete?'已確認　A ':'推估　A ')+score(rows)+' B'
  const avg = done.reduce((sum,r)=>sum+r.end-r.start,0)/(done.length||1)
  $('stats').textContent = rows.length+' 回合 · '+(rows.length-done.length)+' 待確認 · 已計分平均 '+avg.toFixed(1)+' 秒'
  $('list').replaceChildren()
  analytics()
  rows.forEach((r,i)=>{
    if(!visibleRow(r)) return
    const btn = document.createElement('button')
    btn.textContent = '▶ '+(i+1)+'　'+r.start.toFixed(1)+'–'+r.end.toFixed(1)+' 秒　'+(r.winner||'待確認')+' · '+r.kind
    btn.classList.toggle('active',selected===r)
    btn.onclick = () => playRow(r)
    $('list').append(btn)
  })
}
function edit(row){
  selected = row
  stopAt = null
  $('remove').hidden = !row
  const values = row || {start:+v.currentTime.toFixed(2),end:Math.min(v.duration,v.currentTime+5),winner:'',kind:'未分類',note:''}
  for(const key of fields) $(key).value = values[key]
  render()
}
v.ontimeupdate = () => {
  if(stopAt!=null && v.currentTime>=stopAt){v.pause();stopAt=null}
}
$('slow').onclick = () => {
  v.playbackRate = v.playbackRate===1 ? .5 : 1
  $('slow').textContent = v.playbackRate===1 ? '0.5 倍速' : '正常速度'
}
$('new').onclick = () => edit()
$('inPoint').onclick = () => $('start').value = v.currentTime.toFixed(2)
$('outPoint').onclick = () => $('end').value = v.currentTime
async function update(rows,row,message){
  const next = {...match,complete:!!match.complete && rows.length===match.rows.length && rows.every(r=>r.winner),rows:rows.sort((a,b)=>a.start-b.start)}
  try{
    await save(next)
    match = next
    edit(row)
    report(message)
  }catch{error()}
}
$('edit').onsubmit = e => {
  e.preventDefault()
  const row = {...selected,...Object.fromEntries(fields.map(key=>[key,$(key).value]))}
  row.start = Number(row.start)
  row.end = Number(row.end)
  if(selected&&(row.kind!==selected.kind||row.winner!==selected.winner)){
    delete row.reviewed
    delete row.rulingOriginal
    delete row.reason
    delete row.keyShot
    row.check=true
    if(['末拍待核','未分類'].includes(row.kind))row.player=''
  }
  if(row.end<=row.start || row.end>v.duration) return report('結束時間必須晚於開始，且位於影片內。')
  if(match.rows.some(r=>r!==selected && r.start<row.end && r.end>row.start)) return report('回合時間重疊')
  if(samplesOf(row).some(t=>t<row.start||t>row.end)) return report('回合需涵蓋擊球及座標時間')
  update([...match.rows.filter(r=>r!==selected),row],row,'已儲存回合')
}
$('remove').onclick = () => {
  if(selected && confirm('刪除此回合？')) update(match.rows.filter(r=>r!==selected),null,'已移除回合')
}
$('erase').onclick = async () => {
  if(confirm('永久移除此場影片與所有回合？')){
    try{await save(match,null,true);location.href='index.html'}catch{error()}
  }
}
$('export').onclick = () => {
  const rows = [['場次','日期','A 隊','B 隊','開始秒','結束秒','得分方','分類','筆記'],
    ...match.rows.map(r=>[match.title,match.date,match.teamA,match.teamB,...fields.map(k=>r[k])])]
  const quote = val => '"'+String(val).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff',rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv'}))
  a.download = match.title+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
// Sample on a separate player so seeking during review cannot affect detection.
function seek(player,time){
  return new Promise((resolve,reject)=>{
    const timeout = setTimeout(reject,15000)
    player.onseeked = () => {clearTimeout(timeout); resolve()}
    player.onerror = () => {clearTimeout(timeout); reject()}
    player.currentTime = time
  })
}
function segments(samples,duration){
  const sorted = [...samples].sort((a,b)=>a-b)
  const threshold = Math.max(.004,sorted[Math.floor(sorted.length*.6)]*.85)
  const groups = []
  samples.forEach((level,i)=>{
    if(level<threshold) return
    const time = (i+1)*.5, last = groups.at(-1)
    if(last && time-last.end<=2) {
      last.end = time
      last.count++
    }else groups.push({start:time-.5,end:time,count:1})
  })
  return groups.filter(g=>g.count>=3).map(g=>({
    start:Math.max(0,g.start-.5),end:Math.min(duration,g.end+.5),
    winner:'',kind:'未分類',note:''
  }))
}
$('scan').onclick = () => {
  if(scanning){scanning=false;return}
  if(!match.rows.length || confirm('分析完成後將取代目前回合和筆記，繼續嗎？')) scan()
}
async function scan(){
  scanning = true
  $('scan').textContent = '停止分析'
  for(const id of ['edit','new','erase','list','replace','complete','movie']) $(id).inert = true
  const player = document.createElement('video')
  player.muted = true
  player.playsInline = true
  player.src = v.src
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 72
  const ctx = canvas.getContext('2d',{willReadFrequently:true})
  try{
    if(player.readyState < 2) await new Promise((resolve,reject)=>{
      player.onloadeddata = resolve
      player.onerror = reject
    })
    const samples = []
    let prev
    for(let t=0;t<v.duration;t+=.5){
      if(!scanning) return report('已停止分析，原有紀錄已保留。')
      report('正在分析畫面動作 '+Math.floor(100*t/v.duration)+'%')
      if(t>0) await seek(player,t)
      ctx.drawImage(player,0,0,128,72)
      const pixels = ctx.getImageData(0,0,128,72).data
      if(prev){
        let changed = 0
        for(let i=1;i<pixels.length;i+=4) if(Math.abs(pixels[i]-prev[i])>24) changed++
        samples.push(changed/(128*72))
      }
      prev = pixels
    }
    if(!scanning) return report('已停止分析')
    const rows = segments(samples,v.duration)
    if(rows.length) await update(rows,rows[0],'找到 '+rows.length+' 段可能的回合，請回看確認。')
    else report('未找到明顯動作片段，可手動新增回合。')
  }catch{report('影片取樣失敗，請重新分析或手動新增回合。')}
  finally{
    player.removeAttribute('src')
    player.load()
    scanning = false
    $('scan').textContent = '分析動作'
    for(const id of ['edit','new','erase','list','replace','complete','movie']) $(id).inert = false
  }
}
