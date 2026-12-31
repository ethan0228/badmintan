let shotFilter="全部"
const colors=['#26ebd5','#bd95ff','#ffb644','#ff655b']
async function parseAI(file,duration,id){
  return validateAnalysis(JSON.parse(await file.text()),duration,id,[...$('kind').options].map(o=>o.value))
}
function download(blob,name){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('backup').onclick=()=>{
  const {id,previousAnalysis,...data}=match
  download(new Blob([JSON.stringify({...data,version:2,manual:!data.players})],{type:'application/json'}),'RallyLab.json')
}
$('replace').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file||scanning)return
  try{
    const next=await parseAI(file,v.duration,match.id)
    if(match.rows.length&&!confirm('更新此場分析？保留原片，並備份上一版分析與筆記。'))return
    const {previousAnalysis,id,...prior}=match
    if(match.rows.length)next.previousAnalysis={...prior,version:2,manual:!prior.players}
    await save(next)
    if(hasAnalysis(next))location.replace(reviewURL(next.id))
    else location.reload()
  }catch(err){report('未匯入：'+err.message)}
}
function element(parent,tag,text){
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  parent.append(el)
  return el
}
function table(parent,headers,rows){
  const box=element(parent,'div');box.className='scroll'
  const t=element(box,'table')
  for(const [i,row] of [headers,...rows].entries()){
    const tr=element(t,'tr')
    for(const value of row)element(tr,i?'td':'th',value??'—')
  }
}
const avg=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):'—'
function careers(matches,parent=$('career')){
  const people=new Map()
  for(const m of matches){
    const final=m.final||(m.complete&&m.rows.length&&m.rows.every(r=>r.winner)?score(m.rows).split(' – ').map(Number):null)
    const shots=m.rows.flatMap(r=>r.shots||[])
    for(const [i,p] of (m.players||[]).entries()){
      if(!people.has(p))people.set(p,{games:0,wins:0,done:0,serve:0,won:0,attack:0,def:0,fault:0,miss:0,activeError:0,speed:[],ms:[]})
      const a=people.get(p),team=i<2?0:1
      a.games++
      if(final&&final[0]!==final[1]){a.done++;a.wins+=Number(final[team]>final[1-team])}
      for(const r of m.rows){
        if(r.server===p&&r.winner){a.serve++;a.won+=Number(r.winner==='AB'[team])}
        if(r.player===p){
          const key=({有效進攻:'attack',防守反擊:'def',發球失誤:'fault',非受迫性失誤:'miss',主動失誤:'activeError'})[r.kind]
          if(key)a[key]++
        }
      }
      for(const h of shots.filter(h=>h.player===p)){
        if(h.type==='殺球'&&h.speed)a.speed.push(h.speed)
        if(h.ms)a.ms.push(h.ms)
      }
    }
  }
  const pct=(n,d)=>d?Math.round(n*100/d)+'%':'—'
  table(parent,['球員','場次','勝率','已判發球','發球得分率','進攻','反擊','發失','非受迫性失誤','主動失誤','平均殺球 km/h','平均接殺 ms'],[...people].map(([p,a])=>[p,a.games,pct(a.wins,a.done),a.serve,pct(a.won,a.serve),a.attack,a.def,a.fault,a.miss,a.activeError,avg(a.speed),avg(a.ms)]))
}
let mode='LAB', recording=false
const options=['比分','球速','球員追蹤','球路','戰術字幕','熱區','單球循環','只播及匯出回合']
const toggles=options.map((name,i)=>{
  const label=element($('toggles'),'label'),box=element(label,'input')
  box.type='checkbox';box.checked=i<5||i===7;label.append(name)
  box.onchange=()=>{cutInfo();paint()}
  return box
})
const on=i=>toggles[i].checked
const canvas=$('fx'),ctx=canvas.getContext('2d')
function cutInfo(){
  const seconds=match.rows.reduce((n,r)=>n+r.end-r.start,0)
  const cut=on(7)&&match.rows.length>0
  $('movie').textContent=cut?'匯出回合 MP4':'匯出全片 MP4'
  $('cutInfo').textContent=cut?
    '發球 → 落地／死球 · 保留 '+seconds.toFixed(1)+' 秒，略過 '+Math.max(0,v.duration-seconds).toFixed(1)+' 秒。時間軸沿用原片。取消勾選可查看空檔。':
    '完整原片 · '+v.duration.toFixed(1)+' 秒'
}
function setup(){
  canvas.width=960;canvas.height=Math.round(960*v.videoHeight/v.videoWidth)
  $('prior').hidden=!match.previousAnalysis
  $('prior').onclick=()=>download(new Blob([JSON.stringify(match.previousAnalysis)],{type:'application/json'}),'RallyLab-previous.json')
  $('timeline').max=v.duration
  $('calibration').hidden=!match.rows.some(r=>r.ball?.length)||match.rows.some(r=>r.shots?.some(h=>h.speedMethod==='drag-fit'))
  $('scale').value=match.speedCalibration?.pixelsPerMeterAt480||''
  $('estimate').onclick=async()=>{
    const data=structuredClone(match)
    try{
      const count=estimateSpeeds(data,Number($('scale').value),v.videoWidth/v.videoHeight)
      if(!count)return report('無足夠連續座標，未修改紀錄。')
      await save(data)
      const index=match.rows.indexOf(selected)
      match=data
      edit(match.rows[index])
      report('已儲存 '+count+' 拍側拍平面估速，未校正景深。')
    }catch(e){report(e.message)}
  }
  const first=match.rows[0]
  if(first&&on(7))v.currentTime=Math.min(first.start+.3,(first.start+first.end)/2)
  for(const p of ['所有球員',...match.players||[]])$('who').add(new Option(p))
  for(const k of ['全部分類',...Array.from($('kind').options,o=>o.value)])$('category').add(new Option(k))
  $('who').onchange=$('category').onchange=render
  $('complete').onchange=async()=>{
    const next={...match,complete:$('complete').checked}
    try{await save(next);match=next;render()}catch{error()}
  }
  $('teams').textContent+='　·　'+(match.players?'AI 分析資料':'動作分段／手動紀錄')
  $('edit').closest('details').open=!match.players
  $('timeline').oninput=()=>{stopAt=null;v.currentTime=Number($('timeline').value)}
  $('play').onclick=v.onclick=()=>{
    if(!v.paused)return v.pause()
    if(on(7)&&match.rows.length&&v.currentTime>=match.rows.at(-1).end){
      stopAt=null;edit(match.rows[0]);v.currentTime=match.rows[0].start
    }
    v.play()
  }
  v.onplay=()=>{$('play').textContent='Ⅱ 暫停';frame()}
  v.onpause=()=>{$('play').textContent='▶ 播放';paint()}
  v.onseeked=()=>paint()
  v.ontimeupdate=null
  for(const [id,n] of [['prev',-1],['next',1]])$(id).onclick=()=>{
    const row=match.rows[match.rows.indexOf(selected)+n]
    if(row)playRow(row)
  }
  for(const [id,n] of [['back',-1],['forward',1]])$(id).onclick=()=>{
    v.pause();stopAt=null;v.currentTime+=n/(match.fps||30)
  }
  $('full').onclick=()=>$('stage').requestFullscreen?.()
  $('modes').onclick=e=>{
    if(e.target.tagName!=='BUTTON')return
    mode=e.target.textContent
    for(const b of $('modes').children)b.classList.toggle('active',b===e.target)
    paint()
  }
  paint()
}
function playRow(r,time=r.start){
  edit(r);v.currentTime=time;stopAt=r.end;v.play().catch(()=>report('請點影片播放'))
}
function visibleRow(r){
  return (!$('who').selectedIndex||[r.player,r.server,...(r.shots||[]).map(h=>h.player)].includes($('who').value))&&(!$('category').selectedIndex||r.kind===$('category').value)
}
function frame(){
  if(v.paused)return
  const t=v.currentTime
  if(!recording&&!v.seeking){
    if(stopAt!=null&&t>=stopAt){
      if(on(6)&&selected)v.currentTime=selected.start
      else if(on(7)&&v.playbackRate===1&&stopAt===selected?.end&&match.rows[match.rows.indexOf(selected)+1])playRow(match.rows[match.rows.indexOf(selected)+1])
      else {v.pause();stopAt=null}
    }else if(on(7)&&match.rows.length&&!match.rows.some(r=>t>=r.start&&t<r.end)){
      const next=match.rows.find(r=>r.start>t)
      if(next){if(selected!==next)edit(next);v.currentTime=next.start}
      else v.pause()
    }
  }
  paint()
  if(!v.paused)requestAnimationFrame(frame)
}
function paint(){
  if(!match||!v.videoWidth)return
  const t=v.currentTime,H=canvas.height
  $('timeline').value=t
  $('clock').textContent=t.toFixed(2)+' / '+v.duration.toFixed(1)+' s'
  ctx.clearRect(0,0,960,H)
  if(mode==='ORIGINAL')return
  const rows=match.rows,r=rows.find(x=>x.start<=t&&t<x.end)
  rallyOverlay(ctx,match,r,t,mode,on,H)
}
function analytics(){
  cutInfo()
  $('complete').disabled=!match.rows.length||match.rows.some(r=>!r.winner)
  $('complete').checked=!!match.complete&&!$('complete').disabled
  const root=$('analysis'),shots=$('shots')
  const cachedLedger=root.querySelector('[data-ledger]')
  root.replaceChildren();shots.replaceChildren()
  const panel=title=>{const el=element(root,'article');element(el,'h2',title);return el}
  if(selected){
    element(shots,'p',selected.kind+(selected.check?'（待複核）':'')+' · '+(selected.note||'無筆記'))
    if(selected.reason)element(shots,'p',(selected.keyShot?'第 '+selected.keyShot+' 拍 · ':'')+selected.reason)
    if(selected.trackingReview)element(shots,'p','追蹤待複核 · '+selected.trackingReview)
    for(const h of selected.shots||[]){
      const b=element(shots,'button',h.time+'s '+h.player+' '+h.type+' '+(h.speed?h.speed+' km/h':'')+(h.ms?' '+h.ms+' ms':''))
      b.onclick=()=>{v.playbackRate=.5;$('slow').textContent='正常速度';playRow(selected,Math.max(selected.start,h.time-.5));stopAt=Math.min(selected.end,h.time+1)}
    }
  }
  if(selected?.shots?.some(h=>Array.isArray(h.samples))){
    const details=element(shots,'details')
    element(details,'summary','球心取樣 · 點擊影格定位原片')
    for(const h of selected.shots){
      if(!Array.isArray(h.samples))continue
      element(details,'p',h.player+' · '+h.type+' · '+(h.scale??'—')+' px/m · '+h.samples.length+' 格　'+(h.review||''))
      for(const [f,x,y] of h.samples){
        const btn=element(details,'button',f+' ('+x+', '+y+')')
        btn.onclick=()=>{v.pause();stopAt=null;v.currentTime=f/(match.fps||30)}
      }
    }
  }
  const trend=panel(match.complete?'逐球比分 · 已確認':'逐球比分 · 推估')
  const done=match.rows.filter(r=>r.winner||r.scoreCorrection)
  const graph=element(trend,'canvas')
  graph.width=900;graph.height=200
  const c=graph.getContext('2d')
  const max=Math.max(1,...score(done).split(' – ').map(Number))
  for(const [i,k] of ['A','B'].entries()){
    c.strokeStyle=colors[i*2];c.lineWidth=4;c.beginPath();c.moveTo(10,185)
    let n=0
    done.forEach((r,j)=>{n+=(i?-1:1)*(r.scoreCorrection||0);if(r.winner===k)n++;c.lineTo(10+880*(j+1)/done.length,185-170*n/max)})
    c.stroke()
  }
  graph.onclick=e=>{const row=done[Math.round((e.offsetX/graph.clientWidth*900-10)/880*done.length)-1];if(row)playRow(row)}
  element(trend,'p','青色 A 隊　橘色 B 隊　·　點圖回看　·　長回合 ≥ 6 秒　'+rallyWins(done.filter(r=>r.end-r.start>=6)))
  paint()
  if(!match.players)return
  const board=panel('四人表現')
  careers([match],board)
  for(const p of match.players)if(Object.hasOwn(match.profiles||{},p))element(board,'p',p+'　'+match.profiles[p])
  const rank=panel('球速排行 · 點選慢動作')
  if(match.method)element(rank,'p',match.method)
  if(match.review)element(rank,'p',match.review)
  if(match.speedCalibration)element(rank,'p','側拍估速採連續 4–5 格的平面平均速度，未校正景深，與離拍初速不同。')
  const hits=match.rows.flatMap(r=>(r.shots||[]).filter(h=>h.speed).map(h=>({r,h}))).sort((a,b)=>b.h.speed-a.h.speed)
  if(!hits.length)element(rank,'p','尚無球速。若有球路座標，可在播放器下方設定側拍估速。')
  const bins=[0,60,100,140,180]
  element(rank,'p',bins.map((n,i)=>n+(i===4?'+':'–'+(bins[i+1]-1))+' km/h　'+hits.filter(({h})=>h.speed>=n&&h.speed<(bins[i+1]||Infinity)).length+' 拍').join('　｜　'))
  for(const {h,r} of hits.slice(0,10)){
    const b=element(rank,'button',h.player+' · '+h.type+'　'+h.speed+' km/h')
    b.onclick=()=>{playRow(r);shots.querySelectorAll('button')[r.shots.indexOf(h)].click();v.scrollIntoView({block:'center'})}
  }
  const records=match.rows.flatMap((row,i)=>(row.shots||[]).map((h,j)=>({h,row,i,j})))
  if(cachedLedger && cachedLedger.source===match)root.append(cachedLedger)
  else if(records.length){
    const ledger=panel('逐拍回看 · '+records.length+' 拍')
    ledger.dataset.ledger='';ledger.source=match
    const filters=element(ledger,'div'),result=element(ledger,'div')
    result.className='scroll'
    result.style.maxHeight='440px'
    let current='全部'
    function list(kind){
      current=kind
      result.replaceChildren()
      const items=records.filter(({h})=>kind==='全部'||(kind==='待複核'?h.review:h.type===kind))
      for(const b of filters.children)b.classList.toggle('active',b.value===kind)
      table(result,['回合／拍','球員','球種','原片秒','估速 km/h','接殺 ms','回看'],items.map(({i,j,h})=>[i+1+' / '+(j+1),h.player,h.type,h.time,h.speed,h.ms]))
      const rows=result.querySelectorAll('tr')
      items.forEach(({row,h},i)=>{
        const button=element(rows[i+1].lastChild,'button',h.review?'▶ 待複核':'▶ 慢動作')
        button.onclick=()=>{
          v.playbackRate=.5;$('slow').textContent='正常速度'
          const before=h.ms?h.ms/1000+.24:.32
          playRow(row,Math.max(row.start,h.time-before))
          stopAt=Math.min(row.end,h.time+1.15)
          v.scrollIntoView({block:'center'})
        }
      })
    }
    for(const kind of ['全部','殺球','接殺','平抽','回球','發球','待複核']){
      const count=records.filter(({h})=>kind==='全部'||(kind==='待複核'?h.review:h.type===kind)).length
      if(!count)continue
      const b=element(filters,'button',kind+' '+count)
      b.value=kind;b.onclick=()=>list(kind)
    }
    list(shotFilter)
    filters.addEventListener('click',()=>{shotFilter=current})
  }
  if(selected&&(selected.ball?.length||selected.tracks)){
    const plot=panel('本球路徑 · 點時間軸逐格查看')
    const g=element(plot,'canvas');g.width=960;g.height=540
    const pen=g.getContext('2d')
    for(const [i,p] of [...match.players,null].entries()){
      const pts=p?selected.tracks?.[p]:selected.ball
      if(!Array.isArray(pts))continue
      pen.fillStyle=colors[i]||'#caff52'
      for(const [,x,y] of pts)pen.fillRect(x*960,y*540,9,9)
      const label=element(plot,'span',(p||'羽球')+'　')
      label.style.color=pen.fillStyle
    }
  }
}
// Composite the current display mode in real time. Use a separate stream for audio.
$('movie').onclick=async()=>{
  if(recording||scanning)return
  const mime=['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/mp4'].find(m=>window.MediaRecorder?.isTypeSupported(m))
  if(!mime||!v.captureStream)return report('請使用支援 MP4 錄製和影音擷取的桌面 Chrome。')
  const cut=on(7)&&match.rows.length>0
  const clips=cut?match.rows:[{start:0,end:v.duration}]
  const oldTime=v.currentTime,rate=v.playbackRate
  let stream,source,rec,animation
  try{
    recording=true
    $('review').inert=true
    v.pause();stopAt=null;v.playbackRate=1
    if(v.currentTime!==clips[0].start){v.currentTime=clips[0].start;await new Promise(resolve=>v.addEventListener("seeked",resolve,{once:true}))}
    report('正在匯出，請將分頁保持在前景。')
    const output=document.createElement('canvas')
    output.width=1280;output.height=Math.round(640*v.videoHeight/v.videoWidth)*2
    const pen=output.getContext('2d')
    function draw(){
      paint()
      for(const layer of [v,canvas])pen.drawImage(layer,0,0,output.width,output.height)
      animation=requestAnimationFrame(draw)
    }
    draw()
    stream=output.captureStream(30)
    source=v.captureStream()
    for(const track of source.getAudioTracks())stream.addTrack(track)
    rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:4500000})
    const chunks=[]
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    await new Promise((resolve,reject)=>{
      let index=0, moving=false
      rec.onerror=reject
      rec.onstop=resolve
      async function advance(){
        if(moving)return
        moving=true
        v.pause()
        if(++index>=clips.length){rec.stop();return}
        rec.pause()
        try{
          await new Promise((ok,fail)=>{
            const timer=setTimeout(fail,15000)
            v.addEventListener('seeked',()=>{clearTimeout(timer);ok()},{once:true})
            v.currentTime=clips[index].start
          })
          paint()
          for(const layer of [v,canvas])pen.drawImage(layer,0,0,output.width,output.height)
          rec.resume()
          moving=false
          playClip()
        }catch(err){reject(err)}
      }
      function checkEnd(){
        if(moving||rec.state!=='recording')return
        if(v.currentTime>=clips[index].end)advance()
        else requestAnimationFrame(checkEnd)
      }
      function playClip(){
        report('正在匯出 '+(index+1)+' / '+clips.length+'，請保持分頁在前景。')
        v.play().then(checkEnd,reject)
      }
      v.onended=advance
      rec.start(1000)
      playClip()
    })
    if(!chunks.length)throw Error()
    download(new Blob(chunks,{type:'video/mp4'}),match.title+'-'+mode+(cut?'-rallies':'')+'.mp4')
    report('已匯出 '+mode+' MP4'+(stream.getAudioTracks().length?'':'（無聲）'))
  }catch{report('無法完成 MP4 錄製，請確認瀏覽器支援及可用記憶體。')}
  finally{
    cancelAnimationFrame(animation)
    v.onended=null
    if(rec?.state==='recording')rec.stop()
    for(const s of [stream,source])s?.getTracks().forEach(t=>t.stop())
    v.pause();v.playbackRate=rate;v.currentTime=oldTime
    $('review').inert=false;recording=false
  }
}
