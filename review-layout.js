function rallyCSV(lines){
  const quote=x=>'"'+String(x??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"'
  const text=lines.map(line=>line.map(quote).join(',')).join('\r\n')
  return URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}))
}

function mountMatch(D,refresh=false){
  const {source,number,rows,local}=D
  const $=id=>document.getElementById(id)
  const label=local?'本機場次':'第 '+number+' 場'
  const unknown=rows.filter(r=>r.w<0).length
  const points=rows.at(-1).post
  const title=source.complete&&!unknown?'終場比分':'推估比分'
  const teams=[source.teamA,source.teamB]
  document.title='Rally Lab ｜ '+label+' · '+source.title
  const hero=document.querySelector('.hero')
  hero.querySelector('h1').textContent=local?source.title:'雙打復盤 · '+label
  hero.querySelector('.kicker').textContent=source.date+'　 /　 MATCH REVIEW'
  hero.querySelector('p').innerHTML='<span class="a">'+escapeText(teams[0])+'</span>　對　<span class="b">'+
    escapeText(teams[1])+'</span>　·　'+rows.length+' 回合　·　'+title+(unknown?' · '+unknown+' 球待確認':'')
  if(!refresh)hero.querySelector('.scorecards').innerHTML='<button class="game" data-game="'+number+'">'+label+
    ' <b><span class="a">'+points[0]+'</span> – <span class="b">'+points[1]+'</span></b></button>'
  hero.querySelector('.scorecards .a').textContent=points[0]
  hero.querySelector('.scorecards .b').textContent=points[1]
  if(!refresh){
    $('scope').hidden=$('speedScope').hidden=true
    $('games').replaceChildren(new Option(label,number))
    $('games').hidden=true
    $('type').add(new Option('得分待確認','unknown'))
    $('speedSort').add(new Option('待複核拍次','review'))
  }
  const actions=document.querySelector('header .line:last-child')
  for(const link of [...actions.querySelectorAll('a'),$('telemetry').querySelector('a[download]')]){
    if(link?.href.startsWith('blob:'))URL.revokeObjectURL(link.href)
  }
  actions.replaceChildren()
  function link(parent,text,href,filename){
    const a=document.createElement('a')
    a.textContent=text;a.href=href;a.className='link'
    if(filename)a.download=filename
    parent.append(a)
    return a
  }
  const exportJSON={...source}
  for(const k of ['id','previousAnalysis'])delete exportJSON[k]
  if(unknown)exportJSON.complete=false
  const reviewStatus=rows.some(r=>r.reviewed)?'已套用人工複核。待計分 '+unknown+' 球。':''
  const raw=(local||rows.some(r=>r.reviewed))?URL.createObjectURL(new Blob([JSON.stringify(exportJSON)],{type:'application/json'})):source.id+'/RallyLab.json'
  link(actions,'分析 JSON ↓',raw,'RallyLab.json')
  if(local)link(actions,'編輯與匯出','index.html?match='+source.id+'&edit=1')
  else for(const mode of ['LIVE','LAB'])link(actions,mode+' ↓',publicAsset(source,mode+'.mp4'),mode+'.mp4')
  link(actions,'逐球 CSV ↓',rallyCSV([['回合','原片開始秒','原片結束秒','發球','得分方','回合後比分','關鍵球員','分類','觀察','關鍵拍序','判讀依據','待複核','發球前比分','報分原片秒','現場報分（A–B）','校準（A 增減）'],
    ...source.rows.map((r,i)=>[i+1,r.start,r.end,r.server,r.winner,rows[i].post.join('–'),r.player,r.kind,r.note,r.keyShot,r.reason,rows[i].check?'是':'否',rows[i].score.join('–'),r.scoreCall?.time??'',r.scoreCall?.before.join('–')??'',r.scoreCorrection??''])]),'Rallies.csv')
  $('telemetry').querySelector('a[download]').href=local?rallyCSV([
    ['回合','拍序','球員','球種','估速 km/h','接殺 ms','原片秒','取樣格數','備註'],
    ...source.rows.flatMap((r,i)=>(r.shots||[]).map((h,j)=>
      [i+1,j+1,h.player,h.type,h.speed,h.ms,h.time,h.samples?.length,h.review]))]):publicAsset(source,'Shots.csv')
  const calls=source.rows.filter(r=>r.scoreCall).length
  const mismatch=source.rows.findIndex((r,i)=>r.scoreCall&&r.scoreCall.before.some((v,j)=>v!==rows[i].score[j]))
  const audit=mismatch>=0?'第 '+(mismatch+1)+' 球前的累計與原片報分不符，請核對。':calls?'已核對 '+calls+' 處現場報分。':''
  const original=calls&&exportJSON.review?'製片時紀錄　'+exportJSON.review:exportJSON.review
  $('series').querySelector('p').textContent=[audit,original,reviewStatus,unknown?'陰影為待確認得分，不累加到任一隊。':''].filter(Boolean).join(' ')
  if(refresh)return
  const quick=$('quick')
  quick.querySelectorAll('button').forEach(b=>b.remove())
  const hits=rows.flatMap(r=>r.hits)
  const choices=[
    [rows.slice().sort((x,y)=>y.b-y.a-(x.b-x.a))[0].id,'最長回合'],
    [hits.filter(h=>h.v).sort((x,y)=>y.v-x.v)[0]?.i,'最快初速'],
    [hits.filter(h=>h.ms).sort((x,y)=>x.ms-y.ms)[0]?.i,'最快接殺']]
  const used=new Set()
  for(const [i,text] of choices){
    if(i==null||used.has(i))continue
    used.add(i)
    const b=document.createElement('button')
    b.dataset.i=i;b.textContent='▶ '+String(i+1).padStart(2,'0')+'　'+text
    quick.append(b)
  }
  const legend=$('series').querySelector('.legend')
  legend.querySelector('.a').textContent='● '+teams[0]
  legend.querySelector('.b').textContent='● '+teams[1]
  $('telemetry').querySelectorAll('details p')[1].textContent='沒有可靠初速的拍次保留在逐拍清單，不計入初速統計。排名包含待複核的估計。接殺間隔從對方殺球到回拍，含球的飛行時間。選擇逐拍紀錄會以 0.5 倍速播放，展開取樣點可逐格查看。'
  const hints=document.querySelectorAll('main>details p')
  hints[0].textContent='畫面與發球權供判讀得分。暫未確認的回合保留在索引，不納入發球得分率或長回合勝分。'
  hints[2].textContent='球員位置每秒以 6 個時間點取附近可用紀錄。前、中、後場按側拍畫面距離網柱的水平距離估計。遮擋時不連線，軌跡可用率不代表辨識準確率。'
  $('telemetry').querySelector('details p').textContent=source.method||'僅有可靠離拍估速的擊球列入初速排行。區段均速另外標記，缺少可用樣本時顯示橫線。'
  document.querySelector('.filters p').textContent='顯示回合後比分 · 可依發球、擊球者、關鍵事件及待確認得分篩選'
}

function mountLocalFX(D,v){
  const layer=document.createElement('canvas')
  layer.width=960
  v.after(layer)
  const ctx=layer.getContext('2d')
  const data=D.source
  function draw(mode){
    if(!v.videoWidth)return
    const height=Math.round(960*v.videoHeight/v.videoWidth)
    if(layer.height!==height)layer.height=height
    ctx.clearRect(0,0,960,height)
    const row=data.rows.find(r=>v.currentTime>=r.start&&v.currentTime<r.end)
    if(row)rallyOverlay(ctx,data,row,v.currentTime,mode,i=>i<5,height)
  }
  return draw
}

function refreshClassic(D){
  const {rows,names,cats}=D
  for(const n of [1,2]){
    const end=rows.findLast(r=>r.g===n)
    const card=document.querySelector('.game[data-game="'+n+'"]')
    card.querySelector('.a').textContent=end.post[0]
    card.querySelector('.b').textContent=end.post[1]
  }
  const link=document.querySelector('header a[download]')
  if(link.href.startsWith('blob:'))URL.revokeObjectURL(link.href)
  const seconds=f=>Math.round(f/30*100)/100
  const teams=['Ethan＋柏潔','強哥＋志弘']
  link.href=rows.some(r=>r.reviewed)?rallyCSV([
    ['場次','回合','原片發球秒','原片結束秒','成片起點秒','發球人','回合前E','回合前強','得分方','回合後E','回合後強','觀察對象','回合分類','需複核','可見球路段數','觀察','比分校準'],
    ...rows.map(r=>[r.g,r.n,seconds(r.a),seconds(r.b),seconds(r.pos),names[r.s],...r.score,teams[r.w],...r.post,
      r.p==='-'?'':names[r.p],cats[r.k],r.check?'是':'',r.ball.length,r.note,r.id===58?'A 隊加 1 分':''])
  ]):'Rallies.csv'
  link.download='Rallies.csv'
}
