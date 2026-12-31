// Shared 960 × 540 design coordinates for the player and offline video export.
function rallyOverlay(c,data,r,time,mode,on,height=540){
  const lab=mode==='LAB',players=data.players||[],teams=[data.teamA,data.teamB]
  const ink='#071525',white='#f0f8ff',lime='#d3ff48'
  const palette=['#29efd2','#a490fd','#ffbb45','#ff6563']
  const tone=p=>palette[players.indexOf(p)]||white
  const side=p=>players.indexOf(p)<2?0:1
  function box(x,y,w,h,color=ink,radius=0){
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,radius);c.fill()
  }
  function label(s,x,y,size,color=white,width=940,bold=600,slant=false){
    c.font=(slant?'italic ':'')+bold+' '+size+'px Arial, RallyTC, "PingFang TC", sans-serif'
    c.fillStyle=color;c.fillText(s,x,y,width)
  }
  function circle(x,y,rx,ry,color,weight=2){
    c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2)
    c.lineWidth=weight;c.strokeStyle=color;c.stroke()
  }
  function line(points,color,weight){
    if(!points.length)return
    c.beginPath();c.moveTo(...points[0])
    for(const p of points.slice(1))c.lineTo(...p)
    c.strokeStyle=color;c.lineWidth=weight;c.stroke()
  }
  function mark(points,color,feet){
    if(!Array.isArray(points)||!points.length)return
    let end=points.findIndex(q=>q[0]>time)
    if(end<0)end=points.length
    const limit=feet?.37:.081,at=points[end-1],next=points[end]
    if(!at||time-at[0]>(feet?.23:.085))return
    const path=[]
    for(let i=end-1;i>=0&&time-points[i][0]<(feet?.85:.29);i--){
      if(i<end-1&&points[i+1][0]-points[i][0]>limit)break
      path.unshift([points[i][1]*960,points[i][2]*height+(feet?5:0)])
    }
    if(next&&next[0]-at[0]<=limit){
      const f=(time-at[0])/(next[0]-at[0])
      path.push([(at[1]+(next[1]-at[1])*f)*960,(at[2]+(next[2]-at[2])*f)*height+(feet?5:0)])
    }
    const [x,y]=path.at(-1)
    line(path,'#081422bb',feet?5:4);line(path,color,feet?3:2.5)
    circle(x,y,feet?16:6,6,'#05121cde',5)
    circle(x,y,feet?16:6,6,color,2.5)
  }
  c.save();c.lineCap='round';c.lineJoin='round'
  const index=data.rows.indexOf(r)
  box(800,19,138,27)
  label('///',808,41,21,lime,30,900,true)
  label('RALLY  /  '+mode,835,37,13,white,97,800,true)
  if(on(0)){
    const game=data.game||1
    box(22,18,190,81,ink,4)
    label('G'+game,31,33,12,lime,26,800,true)
    label('RALLY  '+String(index+1).padStart(2,'0'),60,33,10)
    const final=data.complete&&r&&index===data.rows.length-1&&time>=Math.max(r.end-.55,(r.shots?.at(-1)?.time??r.start)+.2)
    const advance=typeof module!=='undefined'?require('./analysis.js').advanceScore:advanceScore
    const points=[0,0]
    for(const row of data.rows){
      if(row.start>time)break
      advance(points,row,row.end<=time||final)
    }
    label(final?'終場':r?.scoreCorrection?'報分校準':data.complete?'比分':'推估比分',162,33,10,'#b2c3d8',46)
    for(const i of [0,1]){
      const y=39+i*30,col=palette[i*2]
      box(22,y,4,29,col);box(26,y,142,29,'#112237')
      label((teams[i]||'AB'[i]).replace('＋','  /  '),36,y+21,16,white,110)
      if(!final&&r?.server&&side(r.server)===i)circle(156,y+15,2,2,lime,4)
      c.save();c.translate(170,y);c.transform(1,0,-.19,1,0,0);box(0,0,42,29,col);c.restore()
      label(points[i],180,y+22,21,ink,26,900,true)
    }
  }
  if(!r){c.restore();return}
  const shots=r.shots||[],elapsed=time-r.start,progress=elapsed/(r.end-r.start)
  const active=shots.filter(h=>h.time<=time+.0001)
  const h=active.at(-1)
  if(lab){
    for(const p of players){
      const pts=r.tracks?.[p]
      if(!Array.isArray(pts))continue
      if(on(5)){
        c.fillStyle=tone(p)+'25'
        for(const [t,x,y] of pts)if(t<=time){c.beginPath();c.arc(x*960,y*height,23,0,7);c.fill()}
      }
      if(on(2))mark(pts,tone(p),true)
    }
    if(on(3))mark(r.ball,lime,false)
  }
  if(on(1)){
    for(const i of [0,1]){
      const shot=active.findLast(s=>side(s.player)===i&&time-s.time<1.75)
      if(!shot)continue
      const x=i?28:650,y=height-182,col=tone(shot.player)
      box(x,y,282,58,ink,7);box(x,y+3,4,52,col)
      label(shot.player,x+13,y+21,15,col,58)
      label(shot.type,x+75,y+21,13,white,44)
      label(shot.speedMethod==='projected-segment'?'平面估速':'推估初速',x+13,y+46,13,'#c6d3df')
      label(shot.speed??'—',x+118,y+42,37,shot.type==='殺球'?lime:white,74,900,true)
      label('km/h',x+196,y+23,14,white,70,800,true)
      if(shot.ms)label('回拍約 '+shot.ms+' ms',x+191,y+45,11,col,85)
      else for(let b=0;b<10;b++)box(x+198+b*7,y+35,4,8,b<Math.ceil((shot.speed||0)/24)?col:'#304159',1)
    }
  }
  if(lab){
    const y=height-110
    if(on(4)){
      box(28,y,623,75,ink,7);box(28,y+3,4,68,lime)
      label(r.headline||r.kind,43,y+27,17,white,132)
      label((r.player||'')+'  '+(r.kind==='未分類'?'':r.kind),185,y+25,13,tone(r.player),135)
      const pad=n=>String(Math.floor(n)).padStart(2,'0')
      label('原片  '+pad(r.start/60)+':'+pad(r.start%60),327,y+25,12,'#c5d2e1')
      if(r.keyShot)label('第 '+r.keyShot+' 拍',445,y+25,13,white,78)
      if(r.check)label('待複核',570,y+25,13,'#ffcb68',62)
      label(r.note,43,y+57,14,white,590,500)
    }
    if(on(2)&&players.length){
      box(665,y,268,75,ink,7)
      players.forEach((p,i)=>{
        const x=680+120*(i%2),yy=y+22+31*Math.floor(i/2)
        line([[x,yy],[x+23,yy]],tone(p),4);circle(x+23,yy,2,2,tone(p),5)
        label(p,x+36,yy+5,14,white,77)
      })
    }
    box(28,height-29,905,4,'#102436');box(28,height-29,905*Math.min(1,Math.max(0,progress)),4,lime)
  }else if(h&&on(1)&&time-h.time<.65&&['殺球','接殺'].includes(h.type)){
    const col=tone(h.player),save=h.type==='接殺',age=(time-h.time)/.65
    const foot=r.tracks?.[h.player]?.find(q=>Math.abs(q[0]-h.time)<.18)
    if(foot){
      const x=foot[1]*960,y=foot[2]*height-74
      c.save();c.globalAlpha=(1-age)*.8
      for(const rad of [24,41,57])circle(x,y,rad+age*65,rad+age*65,col)
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,r=75+age*65
        line([[x+r*Math.cos(a),y+r*Math.sin(a)],[x+(r+25)*Math.cos(a),y+(r+25)*Math.sin(a)]],col,2)
      }
      c.restore()
    }
    const x=side(h.player)?40:690
    c.save();c.translate(x,height-90);c.transform(1,0,-.38,1,0,0)
    box(0,0,219,38,ink);box(0,0,9,38,col);c.restore()
    label(save?'SAVE':'SMASH',x+17,height-65,20,col,106,900,true)
    label(h.player,x+131,height-65,16,white,70)
  }
  c.restore()
}
if(typeof module!=='undefined')module.exports=rallyOverlay
