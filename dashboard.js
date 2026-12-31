// Keep every source clock intact. Only seek operations translate to the replay clock.
function classicGames(){
  const {rows,names,cats,types}=classicData
  const codes=[...'EBGT'],players=codes.map(k=>names[k])
  const normalize=([f,x,y])=>[f/30,x/960,y/540]
  return [1,2].map(n=>{
    const rallies=rows.filter(r=>r.g===n).map(r=>({
      start:r.a/30,end:r.b/30,offset:(r.pos-r.lo)/30,post:r.post,before:r.score,
      classicId:r.id,winner:'AB'[r.w],server:names[r.s],player:r.p==='-'?'':names[r.p],reviewed:r.reviewed,reason:r.reason,
      kind:cats[r.k],headline:r.title,note:r.note,check:r.check,
      segments:r.ball.map(seg=>seg.map(normalize)),
      tracks:Object.fromEntries(codes.map(k=>[names[k],r.paths[k].flatMap((pt,i)=>
        pt?[normalize([r.a+i*5,...pt])]:[])])),
      shots:r.hits.map(h=>({player:names[h.p],type:types[h.k],speed:h.v,ms:h.ms,
        time:h.f/30,samples:h.xy,errorPx:h.err,scale:h.scale}))
    }))
    return {id:'classic-'+n,gameNumber:n,classic:true,players,rows:rallies,
      teamA:players.slice(0,2).join('＋'),teamB:players.slice(2).join('＋'),
      final:rallies.every(r=>r.winner)?rallies.at(-1).post:null,fps:30}
  })
}

function overviewData(input){
  return input.map((g,i)=>{
    const isPublic=g.id==='IMG_0005'||/^match-\d+$/.test(g.id)
    const game={...g,isPublic,players:g.players||[],key:String(i),
      label:g.gameNumber?'第 '+g.gameNumber+' 場':g.title,
      short:g.gameNumber?'G'+g.gameNumber:'本機 '+(i+1),
      link:g.classic?'archive.html#'+g.gameNumber:'?match='+encodeURIComponent(g.id)}
    const score=[0,0]
    game.rows=g.rows.map((r,j)=>{
      const before=r.before||advanceScore([...score],r,false)
      advanceScore(score,r)
      const row={...r,game,n:j+1,before,post:g.classic?r.post:[...score],duration:r.end-r.start,
        offset:g.classic?r.offset:isPublic?(r.cutFrame-Math.round(r.start*g.fps))/g.fps:0}
      row.shots=(r.shots||[]).map((h,index)=>({...h,row,index:index+1,
        initial:h.speedMethod==='projected-segment'?null:h.speed}))
      return row
    })
    game.final=(g.classic&&g.final)||(g.complete&&g.rows.length&&g.rows.every(r=>r.winner)?score:null)
    return game
  })
}

function replayTime(r,t){
  // Fractional serve times can precede the first retained frame by up to half a frame.
  return Math.max(r.game.isPublic?r.cutFrame/r.game.fps:0,t+r.offset)
}

function showDashboard(input){
  const all=overviewData(input)
  const palette=['#26ebd5','#b09aff','#ffbb45','#ff766e','#7fcbff','#eb94dc']
  const unique=a=>[...new Set(a)]
  const roster=unique(all.flatMap(g=>g.players))
  const color=p=>palette[roster.indexOf(p)%palette.length]||'#fff'
  const fmt=n=>Number.isFinite(n)?n:'—'
  const pct=(n,d)=>d?Math.round(n*100/d)+'%':'—'
  const average=a=>a.length?Math.round(a.reduce((a,b)=>a+b,0)/a.length):'—'
  const bySpeed=(a,b)=>(b.initial||0)-(a.initial||0)
  const loc=r=>r.game.short+' / '+String(r.n).padStart(2,'0')
  const long=r=>r.duration>=5.9999
  const needsReview=r=>r.check||(!r.reviewed&&r.trackingReview)||!r.winner
  const eventNames=['有效進攻','防守反擊','發球失誤','非受迫性失誤','主動失誤']
  const bins=['< 60','60–99','100–139','140–179','180+']
  const bin=h=>[60,100,140,180,Infinity].findIndex(t=>h.initial<t)
  function el(parent,tag,text,cls){
    const x=element(parent,tag,text)
    if(cls)x.className=cls
    return x
  }
  const box=(parent,cls)=>el(parent,'div',null,cls)
  function button(parent,text,fn,cls){
    const b=el(parent,'button',text,cls)
    b.type='button';b.onclick=fn
    return b
  }
  function select(parent,title,values){
    const s=el(parent,'select')
    s.setAttribute('aria-label',title)
    for(const item of values)s.add(new Option(...(Array.isArray(item)?item:[item,item])))
    return s
  }
  function grid(parent,head,cls=''){
    const t=el(box(parent,'scroll '+cls),'table')
    const tr=el(el(t,'thead'),'tr')
    for(const key of head)el(tr,'th',key)
    const body=el(t,'tbody')
    return values=>{
      const row=el(body,'tr')
      for(const value of values){
        const td=el(row,'td')
        if(typeof value==='function')value(td)
        else td.textContent=value??'—'
      }
    }
  }
  const name=p=>td=>{el(td,'b',p).style.color=color(p)}
  const jump=id=>$(id).scrollIntoView({block:'start'})
  function csv(filename,rows){
    const quote=x=>'"'+String(x??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"'
    download(new Blob(['\ufeff',rows.map(line=>line.map(quote).join(',')).join('\r\n')],
      {type:'text/csv;charset=utf-8'}),filename+'.csv')
  }
  let scope,rows,hits,people,selectRally,filterRallies,releasePlayer
  const target=$('gameSelect')
  const choices=[['全部場次','all'],...all.map(g=>[g.label,g.key])]
  for(const [label,key] of choices){
    target.add(new Option(label,key))
    button($('gameScope'),label,()=>change(key))
  }
  target.onchange=()=>change(target.value)
  function change(key){
    releasePlayer?.()
    target.value=key
    Array.from($('gameScope').children).forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(key===choices[i][1]))
    })
    scope=key==='all'?all:all.filter(g=>g.key===key)
    rows=scope.flatMap(g=>g.rows)
    people=unique(scope.flatMap(g=>g.players))
    hits=rows.flatMap(r=>r.shots)
    $('rangeInfo').textContent=scope.length+' 場 · '+people.length+' 位球員'
    $('scopeTitle').textContent=(key==='all'?'全部場次':scope[0].label)+' · 比賽分析'
    for(const id of ['totals','leaders','distribution','log','rallyReview','trends','performance','profiles'])$(id).replaceChildren()
    const timed=hits.filter(h=>h.initial)
    for(const [label,value,suffix] of [
      ['總回合',rows.length,'球'],['逐拍紀錄',hits.length,'拍'],
      ['最快推估初速',fmt(timed.sort(bySpeed)[0]?.initial),'km/h'],
      ['殺球',hits.filter(h=>h.type==='殺球').length,'拍'],
      ['接殺配對',hits.filter(h=>h.ms).length,'次'],
      ['得分待確認',rows.filter(r=>!r.winner).length,'球']]){
      const stat=box($('totals'),'statCell')
      el(stat,'span',label);el(stat,'strong',value);el(stat,'small',suffix)
      if(label==='最快推估初速'&&timed[0]?.review)el(stat,'span','待複核','flag')
    }
    makeReview()
    speeds(timed)
    trends()
    performance()
    profiles()
  }
  function speeds(timed){
    const top=box($('leaders'),'row')
    el(top,'h2','最高初速排行')
    el(top,'span','推估離拍初速 · '+timed.length+' 拍有初速 · 點選看 0.5 倍速')
    const cards=box($('leaders'),'four')
    const rank=people.map(p=>({p,group:hits.filter(h=>h.player===p).sort(bySpeed)}))
      .sort((a,b)=>(b.group[0]?.initial||0)-(a.group[0]?.initial||0))
    for(const [i,{p,group}] of rank.entries()){
      const best=group.find(h=>h.initial)
      const card=button(cards,'',()=>playHit(best),'leader')
      card.disabled=!best
      card.style.setProperty('--player',color(p))
      const bar=box(card,'row')
      el(bar,'b',String(i+1).padStart(2,'0')+'　'+p);el(bar,'span',group.length+' 拍')
      el(card,'strong',fmt(best?.initial));el(card,'small',' km/h')
      const smashes=group.filter(h=>h.type==='殺球'&&h.initial)
      const returns=group.filter(h=>h.ms)
      for(const [title,value] of [
        ['平均殺球',average(smashes.map(h=>h.initial))+' · '+smashes.length+' 拍'],
        ['最快平抽',fmt(group.find(h=>h.type==='平抽')?.initial)],
        ['平均接殺',average(returns.map(h=>h.ms))+' ms · '+returns.length+' 次']]){
        const line=box(card,'row')
        el(line,'span',title);el(line,'span',value)
      }
      el(card,'div',best?'▶ '+best.type+'　'+loc(best.row)+(best.review?' · 待複核':''):'尚無估速','where')
    }
    const panel=$('distribution'),ledger=$('log')
    const head=box(panel,'row')
    el(head,'h2','速度分布')
    const types=[['全部球種',''],...unique(hits.map(h=>h.type))]
    const kind=select(head,'分布球種',types)
    el(panel,'p','單位 km/h · 格內為拍數，點擊即可篩選逐拍紀錄。')
    const matrix=box(panel)
    function distribution(){
      matrix.replaceChildren()
      const add=grid(matrix,['球員',...bins,'合計'],'binned')
      for(const {p,group} of rank){
        const data=group.filter(h=>h.initial&&(!kind.value||h.type===kind.value))
        add([name(p),...bins.map((_,i)=>td=>{
          const n=data.filter(h=>bin(h)===i).length
          const cell=button(td,n,()=>{
            player.value=p;shot.value=kind.value;band.value=String(i);order.value='fast'
            list();jump('log')
          })
          cell.style.setProperty('--bar',color(p)+'55')
          cell.style.setProperty('--share',pct(n,data.length||1))
          cell.disabled=!n
        }),data.length])
      }
    }
    const title=box(ledger,'row')
    const count=el(title,'h2')
    let shown=[]
    button(title,'逐拍 CSV ↓',()=>csv('RallyLab-Shots',[
      ['場次','回合','拍序','球員','球種','推估離拍初速(km/h)','接殺間隔(ms)','原片秒','取樣格數','備註'],
      ...shown.map(h=>[h.row.game.label,h.row.n,h.index,h.player,h.type,h.initial,h.ms,h.time.toFixed(4),h.samples?.length,h.review])]))
    const filters=box(ledger,'toolbar')
    const player=select(filters,'逐拍球員',[['全部球員',''],...people])
    const shot=select(filters,'逐拍球種',types)
    const band=select(filters,'初速區間',[['全部初速',''],...bins.map((b,i)=>[b+' km/h',String(i)])])
    const order=select(filters,'逐拍排序',[['初速由快到慢','fast'],['比賽順序','time'],['接殺間隔由短到長','ms'],['待複核拍次','review']])
    const body=box(ledger)
    function list(){
      shown=hits.filter(h=>(!player.value||h.player===player.value)&&(!shot.value||shot.value===h.type)
        &&(!band.value||h.initial&&bin(h)===+band.value)&&(order.value!=='ms'||h.ms)
        &&(order.value!=='review'||h.review))
      if(order.value==='fast')shown.sort(bySpeed)
      if(order.value==='ms')shown.sort((a,b)=>a.ms-b.ms)
      count.textContent='逐拍慢動作 · '+shown.length+' / '+hits.length+' 拍'
      body.replaceChildren()
      const add=grid(body,['場次 / 回合','拍序','球員','球種','初速 km/h','接殺 ms','原片秒','取樣格數','回看'],'ledger')
      for(const h of shown)add([loc(h.row),h.index,name(h.player),h.type,h.initial,h.ms,h.time.toFixed(2),h.samples?.length,
        td=>button(td,h.review?'▶ 待複核':'▶ 0.5×',()=>playHit(h))])
      if(!shown.length)el(body,'p','沒有符合條件的拍次。')
    }
    for(const s of [player,shot,band,order])s.onchange=list
    kind.onchange=()=>{shot.value=kind.value;band.value='';order.value='fast';distribution();list()}
    button(filters,'重設',()=>{for(const s of [player,shot,band,order,kind])s.selectedIndex=0;distribution();list()})
    distribution();list()
  }
  function playHit(h){selectRally(h.row,h);jump('rallyReview')}

  // Draw charts at double resolution and keep hit testing in chart coordinates.
  function graph(parent,label,draw,pick){
    const g=el(parent,'canvas')
    g.width=1200;g.height=480;g.setAttribute('aria-label',label)
    const c=g.getContext('2d')
    c.scale(2,2);c.lineJoin='round';c.lineCap='round';c.font='16px system-ui'
    const line=(coords,col='#334256',width=1)=>{
      c.beginPath();c.strokeStyle=col;c.lineWidth=width
      for(const [x,y] of coords)c.lineTo(x,y)
      c.stroke()
    }
    const text=(x,y,value,align='left')=>{
      c.textAlign=align;c.fillStyle='#aebdd2';c.fillText(value,x,y)
    }
    const dot=(x,y,col,r=3)=>{
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill()
    }
    draw(line,text,dot,c)
    g.onclick=e=>pick(e.offsetX/g.clientWidth*600,e.offsetY/g.clientHeight*240)
    return g
  }
  function makeReview(){
    const section=$('rallyReview')
    const head=box(section,'row')
    el(head,'h2','逐球回放與路徑')
    button(head,'回合 CSV ↓',()=>csv('RallyLab-Rallies',[
      ['場次','回合','原片開始秒','原片結束秒','發球者','得分隊','回合後比分','關鍵球員','分類','觀察','關鍵拍序','判讀依據','待複核','發球前比分','報分原片秒','現場報分（A–B）','校準（A 增減）'],
      ...rows.map(r=>[r.game.label,r.n,r.start,r.end,r.server,r.winner,r.post.join('–'),r.player,r.kind,r.note,r.keyShot,r.reason,needsReview(r)?'是':'否',r.before.join('–'),r.scoreCall?.time??'',r.scoreCall?.before.join('–')??'',r.scoreCorrection??''])]))
    if(!rows.length){
      el(section,'p','尚無回合。');filterRallies=()=>{};return
    }
    const layout=box(section,'playGrid')
    const main=el(layout,'article'),side=el(layout,'article')
    const toolbar=box(main,'row')
    const current=el(toolbar,'h3')
    const link=el(toolbar,'a','完整復盤 ↗')
    const frame=box(main,'screen')
    const movie=el(frame,'video')
    movie.playsInline=true;movie.controls=true
    watchReplay(movie)
    const overlay=el(frame,'canvas')
    overlay.width=960;overlay.height=540
    const controls=box(main,'toolbar')
    const mode=select(controls,'回看版本',[['LAB','LAB'],['LIVE','LIVE']])
    const caption=box(main,'caption'),tags=box(main,'toolbar'),details=box(main)
    const picker=box(side,'toolbar')
    const who=select(picker,'回合球員',[['全部球員',''],...people])
    const by=select(picker,'回合分類',[['全部分類',''],'發球','得分待確認','待複核','已複核','長回合',...unique(rows.map(r=>r.kind).filter(Boolean))])
    const found=el(side,'p')
    const index=box(side,'rallyIndex')
    const legend=box(section,'toolbar')
    const plots=box(section,'charts')
    let row,filtered=rows,asset='',blob,stop=null,token=0,hidden=new Set(),raf,highlight
    let looping=false,clipStart=0
    function pause(){
      movie.pause();cancelAnimationFrame(raf)
    }
    releasePlayer=()=>{
      token++;pause();movie.removeAttribute('src');movie.load()
      if(blob)URL.revokeObjectURL(blob)
    }
    const localOverlay=overlay.getContext('2d')
    function update(){
      if(!row||!movie.videoWidth)return
      const t=movie.currentTime-row.offset
      if(!movie.paused&&!movie.seeking&&stop!=null&&t>=stop){
        if(looping)movie.currentTime=replayTime(row,clipStart)
        else {pause();stop=null}
      }
      if(!row.game.isPublic&&!row.game.classic){
        localOverlay.clearRect(0,0,960,overlay.height)
        rallyOverlay(localOverlay,row.game,row,t,mode.value,i=>i<5,overlay.height)
      }
      highlight?.(t)
    }
    function follow(){
      cancelAnimationFrame(raf);update()
      if(!movie.paused)raf=requestAnimationFrame(follow)
    }
    movie.onplay=follow;movie.onseeked=update
    movie.addEventListener('seeked',()=>{
      if(!row||!asset||movie.seeking)return
      const t=movie.currentTime
      if(t>=row.start+row.offset-.35 && t<=row.end+row.offset+.05)return
      const next=rows.find(r=>(row.game.classic?r.game.classic:r.game===row.game)&&
        t>=r.start+r.offset&&t<r.end+r.offset)
      if(next&&next!==row){row=next;clipStart=row.start;stop=row.end;showSelection(row);update()}
    })
    movie.onerror=()=>{if(movie.hasAttribute('src'))report('影片載入失敗，請從完整復盤重新開啟。')}
    async function seek(t,rate=1,start=true){
      const request=++token,g=row.game
      pause()
      const url=g.classic?(mode.value==='LIVE'?'01_Rally_Live.mp4':'02_Rally_Lab.mp4'):
        g.isPublic?publicAsset(g,mode.value+'.mp4'):'local:'+g.id
      const time=replayTime(row,t)
      const ready=()=>{
        if(token!==request)return
        movie.onloadedmetadata=null
        overlay.height=Math.round(960*movie.videoHeight/movie.videoWidth)
        movie.currentTime=time
        movie.playbackRate=rate
        if(start)movie.play().catch(()=>{})
      }
      if(asset!==url){
        let src=url
        if(url.startsWith('local:')){
          const file=await read('videos',g.id).catch(()=>null)
          if(token!==request)return
          if(!file)return report('找不到此場的本機影片。')
          src=URL.createObjectURL(file)
        }
        if(blob)URL.revokeObjectURL(blob)
        blob=url.startsWith('local:')?src:null
        overlay.hidden=g.isPublic||!!g.classic
        asset=url
        movie.onloadedmetadata=ready
        movie.src=src
      }else if(movie.readyState>=1)ready()
      else movie.onloadedmetadata=ready
    }
    mode.onchange=()=>seek(asset?movie.currentTime-row.offset:row.start,movie.playbackRate,!movie.paused)
    button(controls,'▶ 播放回合',()=>selectRally(row),'primary')
    const loop=button(controls,'單球循環',()=>{
      looping=!looping;loop.classList.toggle('active',looping)
      loop.setAttribute('aria-pressed',String(looping))
      if(looping&&(!asset||stop==null))selectRally(row)
    })
    movie.onended=()=>{if(looping)seek(clipStart,movie.playbackRate)}
    const rate=select(controls,'回放速度',[['1×','1'],['0.5×','0.5'],['0.25×','0.25'],['1.5×','1.5']])
    rate.onchange=()=>{movie.playbackRate=Number(rate.value)}
    movie.onratechange=()=>{rate.value=String(movie.playbackRate)}
    for(const [step,label] of [[-1,'上一球'],[1,'下一球']])button(controls,label,()=>{
      const i=filtered.indexOf(row)
      const next=filtered[i<0?0:i+step]
      if(next)selectRally(next)
    })
    for(const [step,label] of [[-1,'−1 格'],[1,'+1 格']])button(controls,label,()=>{
      const t=asset?movie.currentTime-row.offset:row.start
      seek(Math.max(row.start,Math.min(t+step/(row.game.fps||30),row.end-.001)),1,false)
    })
    function showSelection(r,h){
      current.textContent=loc(r)+'　'+(r.headline||r.kind||'回合')+' · '+r.post.join(' – ')
      const reviewable=r.game.players.length===4
      link.textContent=reviewable?'複核這一球 ↗':'完整復盤 ↗'
      link.href=!reviewable?r.game.link:r.game.classic?'archive.html?rally='+r.n+'#'+r.game.gameNumber:
        'archive.html?match='+encodeURIComponent(r.game.id)+'&rally='+r.n
      caption.textContent=(r.server?r.server+' 發球 · ':'')+(r.winner?r.winner+' 隊得分':'得分待確認')+' · '+r.duration.toFixed(2)+' 秒　'+(r.reviewed?'原觀察 · ':'')+(r.note||'')
      if(r.kind)caption.textContent+='　'+[r.player,r.kind,r.keyShot?'第 '+r.keyShot+' 拍':'',needsReview(r)?'待複核':r.reviewed?'已複核':''].filter(Boolean).join(' · ')
      if(r.reason)caption.textContent+='　'+r.reason
      tags.replaceChildren();details.replaceChildren()
      for(const hit of r.shots){
        const b=button(tags,hit.player+' '+hit.type+' '+fmt(hit.initial)+(hit.ms?' · '+hit.ms+' ms':''),()=>selectRally(r,hit))
        b.classList.toggle('active',hit===h)
      }
      if(h){
        el(details,'p','原片 '+h.time.toFixed(2)+' 秒 · '+(h.initial?h.initial+' km/h':'初速未測')+
          (h.ms?' · 接殺 '+h.ms+' ms':'')+(h.review?' · '+h.review:''))
        if(h.samples?.length){
          const samples=el(details,'details')
          el(samples,'summary','球心取樣 '+h.samples.length+' 格 · '+fmt(h.scale)+' px/m · 誤差 '+fmt(h.errorPx)+' px')
          for(const [f,x,y] of h.samples)button(samples,f+' ('+x+', '+y+')',()=>seek(f/(r.game.fps||30),1,false))
        }
      }
      for(const b of index.children){
        b.classList.toggle('active',b.record===r)
        if(b.record===r){
          const top=b.getBoundingClientRect().top-index.getBoundingClientRect().top
          if(top<0||top+b.offsetHeight>index.clientHeight)index.scrollTop+=top-index.clientHeight/2
        }
      }
      drawPaths()
    }
    selectRally=(r,h)=>{
      if(!filtered.includes(r)){who.value='';by.value='';filterRallies()}
      row=r
      showSelection(r,h)
      const t=h?Math.max(Math.min(r.start,h.time),h.time-(h.ms?h.ms/1000+.4:.62)):r.start
      clipStart=t
      stop=h?Math.min(Math.max(h.time+.1,r.end),h.time+1.12):r.end
      seek(t,h ? .5 : 1)
    }
    filterRallies=(person,kind)=>{
      if(person!==undefined){who.value=person;by.value=kind}
      const p=who.value,k=by.value
      filtered=rows.filter(r=>{
        if(k==='發球')return r.server&&(!p||r.server===p)
        if(eventNames.includes(k))return r.kind===k&&(!p||p===r.player)
        if(p&&![r.server,r.player,...r.shots.map(h=>h.player)].includes(p))return false
        return !k||(k==='長回合'?long(r):k==='待複核'?needsReview(r):k==='已複核'?r.reviewed&&!needsReview(r):k==='得分待確認'?!r.winner:r.kind===k)
      })
      index.replaceChildren()
      found.textContent=filtered.length+' / '+rows.length+' 回合'
      for(const r of filtered){
        const b=button(index,'',()=>selectRally(r))
        b.record=r;b.classList.toggle('active',r===row)
        el(b,'b',loc(r)+'　'+(r.headline||r.kind||'回合'))
        el(b,'span',r.post.join(' – ')+(r.winner?'':' · 待確認'))
        el(b,'div',(r.server||'發球者待核')+' · '+r.duration.toFixed(1)+' 秒 · '+r.shots.length+' 拍')
      }
      if(person&&filtered.length){selectRally(filtered[0]);jump('rallyReview')}
    }
    who.onchange=by.onchange=()=>filterRallies()
    function drawPaths(){
      plots.replaceChildren();legend.replaceChildren()
      const r=row
      el(legend,'h3','本球路徑')
      for(const p of r.game.players)button(legend,p,()=>{
        hidden.has(p)?hidden.delete(p):hidden.add(p);drawPaths()
      }).style.color=hidden.has(p)?'#79859b':color(p)
      const left=el(plots,'article'),right=el(plots,'article')
      el(left,'h3','羽球飛行軌跡');el(right,'h3','前後場移動')
      const segments=r.segments||[]
      if(!r.segments)for(const pt of r.ball||[]){
        const prev=segments.at(-1)?.at(-1)
        if(!prev||pt[0]-prev[0]>.081||r.shots.some(s=>s.time>prev[0]&&s.time<=pt[0]))segments.push([])
        segments.at(-1).push(pt)
      }
      const points=segments.flat()
      const x=u=>10+580*u,y=v=>10+220*v
      const bird=graph(left,'羽球飛行軌跡',(line,text,dot)=>{
        line([[10,218],[590,218]]);line([[300,125],[300,218]],'#a9bbcd',2)
        for(const seg of segments){
          if(!seg.length)continue
          const pts=seg.map(([,u,v])=>[x(u),y(v)])
          const col=pts[0][0]<pts.at(-1)[0]?'#61d5ff':'#ffb750'
          line(pts,col,2.4);dot(...pts[0],col)
        }
        if(!points.length)text(300,96,'缺少可辨識球路','center')
      },(u,v)=>{
        const nearest=points.reduce((best,q)=>{
          const dist=(x(q[1])-u)**2+(y(q[2])-v)**2
          return dist<best.dist?{dist,t:q[0]}:best
        },{dist:Infinity})
        if(nearest.t!=null)seek(nearest.t,1,false)
      })
      el(left,'p','藍色往右、橘色往左 · 點擊軌跡定位影格')
      const X=t=>54+526*Math.max(0,Math.min(1,(t-r.start)/r.duration))
      const movement=graph(right,'球員前後場位置',(line,text)=>{
        for(const [i,label] of ['前場','中場','後場'].entries()){
          text(4,28+85*i,label);line([[54,22+85*i],[580,22+85*i]])
        }
        for(let i=0;i<=4;i++)text(54+526*i/4,225,(r.duration*i/4).toFixed(1)+'s','center')
        for(const p of r.game.players){
          if(hidden.has(p))continue
          let part=[],prev
          for(const [t,u] of r.tracks?.[p]||[]){
            const h=22+170*Math.abs(2*u-1)
            if(prev!=null&&(t-prev>.35||Math.abs(h-part.at(-1)[1])>50)){line(part,color(p),3);part=[]}
            part.push([X(t),h]);prev=t
          }
          line(part,color(p),3)
        }
      },u=>seek(r.start+r.duration*Math.max(0,Math.min(.999,(u-54)/526)),1,false))
      el(right,'p','點人名切換線條，點時間軸定位。斷線表示資料不足。')
      const bg=[bird,movement].map(g=>g.getContext('2d').getImageData(0,0,g.width,g.height))
      highlight=t=>{
        const c=movement.getContext('2d'),b=bird.getContext('2d')
        c.putImageData(bg[1],0,0);b.putImageData(bg[0],0,0)
        c.fillStyle='#caff52';c.fillRect(X(t),10,2,190)
        const pt=points.find(q=>Math.abs(q[0]-t)<.0334)
        if(pt){b.beginPath();b.arc(x(pt[1]),y(pt[2]),6,0,Math.PI*2);b.fillStyle='#caff52';b.fill()}
      }
    }
    row=rows[0]
    filterRallies()
    showSelection(row)
    // Wait for a user gesture before requesting a video on the overview.
    movie.poster='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" fill="#0a1320"/><path d="M70 40H570V220H70ZM70 56H570M70 204H570M100 40V220M540 40V220M240 40V220M400 40V220M320 40V220M70 130H240M400 130H570" fill="none" stroke="#265365" stroke-width="2"/><circle cx="320" cy="130" r="32" fill="#caff52"/><path d="M312 116L334 130L312 144Z" fill="#091827"/></svg>')
    movie.onclick=()=>{if(!asset)selectRally(row)}
  }

  function trends(){
    const section=$('trends')
    el(section,'h2','比賽走勢')
    const summary=box(section,'four')
    const longs=rows.filter(long)
    for(const [label,value] of [
      ['實際回合',rows.length],['平均對打時間',rows.length?(rows.reduce((n,r)=>n+r.duration,0)/rows.length).toFixed(1)+' 秒':'—'],
      ['長回合 ≥ 6 秒',longs.length],['長回合勝分 · A / B',rallyWins(longs)]]){
      const stat=el(summary,'article')
      el(stat,'span',label);el(stat,'strong',value)
    }
    const charts=box(section,'charts')
    for(const game of scope){
      const a=game.rows
      const card=el(charts,'article')
      el(card,'h3',game.label+'　'+(game.final?'':'推估 ')+(game.final||a.at(-1)?.post||[0,0]).join(' – '))
      for(const [i,team] of [game.teamA,game.teamB].entries())
        el(card,'span','● '+team+'　').style.color=palette[i*2]
      if(!a.length){el(card,'p','尚無比分紀錄');continue}
      const max=Math.max(5,Math.ceil(Math.max(...a.at(-1).post)/5)*5)
      const X=i=>40+540*i/a.length,Y=y=>195-166*y/max
      graph(card,game.label+'逐球比分',(line,text,dot,c)=>{
        for(let i=0;i<=max;i+=5){line([[40,Y(i)],[580,Y(i)]]);text(30,Y(i)+6,i,'right')}
        for(let i=5;i<=a.length;i+=5)text(X(i),222,i,'center')
        for(const j of [0,1]){
          const col=palette[j*2]
          let last=0
          a.forEach((r,i)=>{
            if(j===0&&!r.winner){
              c.fillStyle='#ffb75022';c.fillRect(X(i),25,X(i+1)-X(i),170)
            }
            if(r.before&&r.before[j]!==last){
              line([[X(i),22],[X(i),195]],'#aab4cd')
              text(X(i),17,'比分校準','center');last=r.before[j]
            }
            const next=r.post[j]
            line([[X(i),Y(last)],[X(i+1),Y(last)],[X(i+1),Y(next)]],col,2.6)
            if(next>last)dot(X(i+1),Y(next),col,3.5)
            last=next
          })
        }
      },x=>{selectRally(a[Math.max(0,Math.min(a.length-1,Math.round((x-40)*a.length/540)-1))]);jump('rallyReview')})
      el(card,'p',game.id==='classic-2'?'第 21 球後保留現場報分校準，A 隊加 1 分，不計入球員事件。':
        a.some(r=>r.scoreCorrection)?'圖中依現場報分校準比分，個人事件和發球得分率按逐球判讀統計。':
        a.some(r=>!r.winner)?'陰影為得分待確認的回合，暫不累加。':'點擊走勢回看該球。')
    }
  }
  function performance(){
    const panel=$('performance')
    el(panel,'h2','球員表現')
    el(panel,'p','點擊發球或事件次數，篩選相符的回合。括號內為待複核次數。')
    const add=grid(panel,['球員','場次','勝率','發球','發球方得分率',...eventNames,'軌跡可用率','平均殺球 km/h','平均接殺 ms'])
    for(const p of people){
      const games=scope.filter(g=>g.players.includes(p))
      const team=g=>g.players.indexOf(p)<2?0:1
      const done=games.filter(g=>g.final&&g.final[0]!==g.final[1])
      const wins=done.filter(g=>g.final[team(g)]>g.final[1-team(g)]).length
      const serves=rows.filter(r=>r.server===p)
      const counted=serves.filter(r=>r.winner)
      const won=counted.filter(r=>r.winner==='AB'[team(r.game)]).length
      const shots=hits.filter(h=>h.player===p)
      let total=0,covered=0
      for(const g of games)for(const r of g.rows){
        const pts=r.tracks?.[p]||[]
        for(let i=0;i<Math.ceil(r.duration*6-1e-6);i++){
          total++
          if(pts.some(([t])=>Math.abs(t-(r.start+i/6))<.084))covered++
        }
      }
      const drill=(kind,set)=>td=>{
        const n=kind==='發球'?0:set.filter(needsReview).length
        if(!set.length)td.textContent='0'
        else button(td,set.length+(n?' ('+n+')':''),()=>filterRallies(p,kind))
      }
      add([name(p),games.length,pct(wins,done.length),drill('發球',serves),
        pct(won,counted.length)+' · '+won+'/'+counted.length,
        ...eventNames.map(k=>drill(k,rows.filter(r=>r.kind===k&&r.player===p))),
        pct(covered,total),average(shots.filter(h=>h.type==='殺球'&&h.initial).map(h=>h.initial)),
        average(shots.filter(h=>h.ms).map(h=>h.ms))])
    }
    el(panel,'p','發球方得分率僅含已判分回合。未歸類或末拍待核共 '+rows.filter(r=>!eventNames.includes(r.kind)).length+' 球。')
  }
  function profiles(){
    const panel=$('profiles')
    el(panel,'h2','個人復盤')
    const list=box(panel,'charts')
    for(const p of people){
      const card=el(list,'article'),zones=[0,0,0]
      for(const r of rows)for(const [,x] of r.tracks?.[p]||[])zones[Math.min(2,Math.floor(Math.abs(x-.5)*6))]++
      const total=zones.reduce((a,b)=>a+b,0)
      const head=box(card,'row')
      el(head,'h3',p).style.color=color(p)
      el(head,'span','前、中、後場站位分布')
      const bands=box(card,'bands')
      zones.forEach((n,i)=>{
        const part=box(bands)
        part.style.width=total?n/total*100+'%':'0%'
        part.style.background=color(p);part.style.opacity=1-.28*i
      })
      el(card,'p',zones.map((n,i)=>['前場','中場','後場'][i]+' '+pct(n,total)).join('　'))
      if(rows.some(r=>r.reviewed))el(card,'p','目前統計 · '+eventNames.map(k=>k+' '+rows.filter(r=>r.player===p&&r.kind===k).length).join(' ／ ')+'。以下為原分析建議。')
      const code=Object.keys(classicData.names).find(k=>classicData.names[k]===p)
      if(scope.some(g=>g.classic)&&classicNotes[code]){
        const [title,a,b,c,ids]=classicNotes[code]
        el(card,'b','前兩場合看 · '+title)
        for(const [i,note] of [a,b,c].entries()){
          const line=el(card,'p')
          el(line,'b',['優勢　','調整　','練習　'][i])
          el(line,'span',note)
        }
        const examples=box(card,'toolbar')
        for(const id of ids){
          const r=rows.find(r=>r.classicId===id)
          if(r)button(examples,'▶ '+loc(r),()=>{selectRally(r);jump('rallyReview')})
        }
      }
      for(const g of scope.filter(g=>!g.classic&&g.players.includes(p))){
        el(card,'h3',g.label+' · '+g.title)
        const notes=g.profiles?.[p]
        const shots=g.rows.flatMap(r=>r.shots.filter(h=>h.player===p))
        const best=shots.filter(h=>h.initial).sort(bySpeed)[0]
        el(card,'p',notes||'本場記錄 '+shots.length+' 拍，殺球 '+shots.filter(h=>h.type==='殺球').length+' 次，接殺配對 '+shots.filter(h=>h.ms).length+' 次。')
        const refs=unique([...String(notes||'').matchAll(/第\s*([\d、 ]+)\s*回合/g)].flatMap(m=>m[1].split('、').map(Number)))
        const examples=box(card,'toolbar')
        for(const n of refs){
          const r=g.rows[n-1]
          if(r)button(examples,'▶ '+loc(r),()=>{selectRally(r);jump('rallyReview')})
        }
        if(best)button(examples,'▶ 最快 '+best.initial+' km/h',()=>playHit(best))
      }
    }
  }
  $('overviewHeader').hidden=$('dashboard').hidden=false
  change('all')
}
