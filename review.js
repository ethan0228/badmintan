function startReview(D){
const extra=!!D.source
if(extra)mountMatch(D)
else refreshClassic(D)
const {rows:R,names:N,colors:C,cats:K}=D,$=id=>document.getElementById(id),v=$('v'),players=[...'EBGT'],team=p=>'EB'.includes(p)?0:1,tn=extra?[D.source.teamA,D.source.teamB].map(escapeText):['Ethan／柏潔','強哥／志弘'],clk=x=>[Math.floor(x/60),Math.floor(x%60)].map(n=>String(n).padStart(2,'0')).join(':'),len=r=>(r.b-r.a)/30,at=r=>r.pos/30,finish=r=>(r.pos+r.hi-r.lo)/30,score=r=>r.post.join(' – '),sum=(rows,f)=>rows.reduce((s,r)=>s+ +f(r),0),pct=(a,b)=>b?Math.round(a*100/b)+'%':'—',num=n=>String(n).padStart(2,'0'),dot=p=>'<span style="color:'+C[p]+'"><i class="dot"></i>'+N[p]+'</span>';
const drawFX=D.local?mountLocalFX(D,v):null
const media=mode=>!extra?(mode?'02_Rally_Lab.mp4':'01_Rally_Live.mp4'):D.local?D.video:publicAsset(D.source,(mode?'LAB':'LIVE')+'.mp4')
const label=g=>D.local?'本機':'G'+g
const fullLabel=g=>D.local?'本機場次':'第 '+g+' 場'
const speedText=s=>s.v??(s.average?s.average+' 均速':'—')
const speedSort=(a,b)=>(b.v||0)-(a.v||0)
let cur=-1,loop=false,lab=true,scope='',filtered=R,hidden=new Set(),seeking=false;
$('type').add(new Option('已複核','reviewed'))
if(!extra)$('type').add(new Option('得分待確認','unknown'))
for(const p of players)$('who').add(new Option(extra?D.source.players[players.indexOf(p)]:N[p],p));for(const k in K)$('type').add(new Option(K[k],k));
const hits=R.flatMap(r=>r.hits), shotClock=s=>(R[s.i].pos+s.f-R[s.i].lo)/30;
const kinds=D.types, mean=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):'—';
let clip=null,bin=-1;
const bins=[0,60,100,140,180,Infinity],binNames=['<60','60–99','100–139','140–179','180+'];
const binOf=s=>bins.findIndex(x=>x>s.v)-1;
function resetClip(){
 if(!clip)return;
 v.playbackRate=clip.rate;$('rate').value=clip.rate+'×';clip=null;$('clipNote').textContent=''
}
function playShot(n){
 const s=hits.find(x=>x.id===n);if(!s)return;
 resetClip();
 if(loop)$('loop').onclick();
 const r=R[s.i],t=shotClock(s),start=Math.max(at(r)+.002,t-(s.ms?s.ms/1000+.44:.66));
 clip={start,end:Math.min(finish(r)-.05,t+1.12),rate:v.playbackRate||1};
 $('rate').value='0.5×';v.playbackRate=.5;v.currentTime=start;focusRow(s.i);
 $('clipNote').textContent='慢動作回看中 · 0.5×';
 const detail=$('clipInfo');detail.hidden=false;
 detail.innerHTML='<div class="between"><b style="color:'+C[s.p]+'">'+N[s.p]+' · '+kinds[s.k]+'　推估 '+speedText(s)+' km/h</b><button id="repeatShot">↻ 再看一次</button></div><div class="small">'+fullLabel(r.g)+'第 '+r.n+' 回合　原片 '+clk(s.f/30)+'.'+String(Math.floor(s.f/30%1*100)).padStart(2,'0')+'　取樣 '+s.m+' 格'+(s.ms?'　接殺間隔約 '+s.ms+' ms':'')+(s.review?'　'+s.review:'')+'</div><details><summary>查看初速推估取樣點</summary><p>960 × '+(Number(D.source?.sampleHeight)||540)+' 座標系 · 每公尺約 '+s.scale+' 像素 · 擊球時刻為 0 ms</p><div class="samples">'+s.xy.map(([f,x,y])=>'<button data-sample="'+f+'">'+Math.round((f-s.f)*1000/30)+' ms<br><small>('+x+', '+y+')</small></button>').join('')+'</div><p>點選座標可暫停在該格。離拍時間和取樣點均為影像判讀，取樣格數不代表精確度。</p></details>';
 $('repeatShot').onclick=()=>playShot(n);
 detail.onclick=e=>{let b=e.target.closest('[data-sample]');if(b)jump(+b.dataset.sample)};
 $('top').scrollIntoView({block:'start',behavior:'instant'});v.play().catch(()=>{})
}
function watchClip(t){
 if(!clip||v.seeking)return;
 if(t<clip.start-.1||t>clip.end+.3){resetClip();return}
 if(t>=clip.end){v.pause();resetClip()}
}
function hitButtons(r){
 $('perShot').innerHTML='<span class="small">本回合推估初速 · km/h</span>'+r.hits.map(s=>'<button id="hit'+s.id+'" data-hit="'+s.id+'"><span style="color:'+C[s.p]+'">'+N[s.p]+'</span> '+kinds[s.k]+' '+speedText(s)+(s.ms?' · 約'+s.ms+' ms':'')+'</button>').join('')
}
function mountSpeeds(){
 players.forEach(p=>$('speedPlayer').add(new Option(extra?D.source.players[players.indexOf(p)]:N[p],p)));
 for(const k of Object.keys(kinds)){
   const decoded=document.createElement('textarea')
   decoded.innerHTML=kinds[k]
   $('speedKind').add(new Option(decoded.value,k))
   if(k.startsWith('X'))$('histKind').add(new Option(decoded.value,k))
 }
 $('speedScope').onclick=e=>{let b=e.target.closest('button');if(b)setScope(b.dataset.s)};
 $('histKind').onchange=()=>{bin=-1;$('speedKind').value=$('histKind').value;$('speedSort').value='';speedBoard()};
 $('perShot').onclick=$('telemetry').onclick=e=>{
  let b=e.target.closest('[data-hit]');if(b){playShot(+b.dataset.hit);return}
  let cell=e.target.closest('[data-bin]');if(cell){
   bin=+cell.dataset.bin;$('speedPlayer').value=cell.dataset.player;$('speedKind').value=$('histKind').value;$('speedSort').value='';hitLog();$('hitCount').scrollIntoView({block:'center'})
  }
 };
 for(let id of ['speedPlayer','speedKind','speedSort'])$(id).onchange=()=>{
  bin=-1;if(id==='speedSort'&&$(id).value==='react')$('speedKind').value='S';
  if(id==='speedKind'&&$('speedSort').value==='react')$('speedSort').value='';hitLog()
 };
 $('resetHits').onclick=()=>{bin=-1;for(let id of ['speedPlayer','speedKind','speedSort','histKind'])$(id).value='';speedBoard()}
}
function selectedHits(){return hits.filter(s=>!scope||R[s.i].g==scope)}
function speedBoard(){
 let a=selectedHits(),h=$('histKind').value;
 $('shotSummary').textContent=a.length+' 拍 · '+a.filter(s=>s.k==='F').length+' 次殺球 · '+a.filter(s=>s.ms).length+' 次接殺配對';
 let rank=players.map(p=>{
   const group=a.filter(s=>s.p===p).sort(speedSort)
   return {p,group,top:group.find(s=>s.v)}
 }).sort((a,b)=>(b.top?.v||0)-(a.top?.v||0))
 $('podium').innerHTML=rank.map(({p,group,top},j)=>{
  if(!top)return '<button class="leader" disabled style="--pl:'+C[p]+'"><b>'+N[p]+'</b><p>尚無可用初速</p><small>'+group.length+' 拍</small></button>'
  let r=R[top.i],smash=group.filter(s=>s.k==='F'&&s.v),drv=group.find(s=>s.k==='D'&&s.v),back=group.filter(s=>s.ms);
  const row=(a,b)=>'<div class="between"><span>'+a+'</span><span>'+b+'</span></div>';
  return '<button class="leader" data-hit="'+top.id+'" style="--pl:'+C[p]+'"><div class="between"><b>'+num(j+1)+'　'+N[p]+'</b><small>'+group.length+' 拍</small></div><strong>'+top.v+'</strong><small>推估 km/h</small><div class="metrics">'+row('平均殺球',smash.length?mean(smash.map(s=>s.v))+' · '+smash.length+' 拍':'—')+row('最快平抽',drv?drv.v:'—')+row('平均接殺間隔',back.length?mean(back.map(s=>s.ms))+' ms · '+back.length+' 拍':'—')+'</div><small>▶ 最快'+kinds[top.k]+'　'+label(r.g)+' / '+num(r.n)+(top.review?' · 待複核':'')+'</small></button>'
 }).join('');
 $('histogram').innerHTML='<table><thead><tr><th>推估 km/h</th>'+binNames.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rank.map(({p,group})=>{
  const sub=group.filter(s=>s.v&&(!h||s.k===h));
  return '<tr><td>'+dot(p)+'</td>'+binNames.map((_,i)=>{
   let n=sub.filter(s=>binOf(s)===i).length;
   return '<td><button '+(!n?'disabled ':'')+'data-player="'+p+'" data-bin="'+i+'" style="--pl:'+C[p]+'55;--frac:'+pct(n,sub.length||1)+'">'+n+'</button></td>'
  }).join('')+'</tr>'
 }).join('')+'</tbody></table>';
 hitLog()
}
function hitLog(){
 let p=$('speedPlayer').value,k=$('speedKind').value,o=$('speedSort').value;
 let subset=selectedHits().filter(s=>(!p||s.p===p)&&(!k||s.k===k)&&(bin<0||s.v&&binOf(s)===bin)&&(o!=='review'||s.review)&&(o!=='react'||s.ms));
 subset.sort((a,b)=>o==='time'?a.f-b.f:o==='react'?a.ms-b.ms:speedSort(a,b));
 $('hitCount').textContent=(bin>=0?binNames[bin]+' km/h · ':'')+subset.length+' 拍';
 $('hitLog').innerHTML=!subset.length?'<p class="hint" style="padding:16px">此篩選下沒有可用樣本。</p>':'<table><thead><tr><th>場次 / 回合</th><th>球員</th><th>球種</th><th>推估初速</th><th>推估接殺間隔</th><th>原片時間</th><th>取樣格數</th><th>慢動作</th></tr></thead><tbody>'+subset.map(s=>{
  let r=R[s.i];return '<tr data-hit="'+s.id+'"><td>'+label(r.g)+' / '+num(r.n)+'</td><td>'+dot(s.p)+'</td><td>'+kinds[s.k]+'</td><td><b>'+speedText(s)+'</b> km/h</td><td>'+(s.ms?s.ms+' ms':'—')+'</td><td>'+clk(s.f/30)+'.'+Math.floor((s.f/30%1)*10)+'</td><td>'+s.m+'</td><td><button data-hit="'+s.id+'">▶ 0.5×'+(s.review?' · 待複核':'')+'</button></td></tr>'
 }).join('')+'</tbody></table>';
 $('hitLog').scrollTop=0
}

function go(i,play=true,scroll=false){resetClip();$('clipInfo').hidden=true;if(i==null||!R[i])return;v.currentTime=at(R[i])+.003;focusRow(i);if(play)v.play().catch(()=>{});if(scroll)$('top').scrollIntoView({block:'start'})}
function filter(){let g=$('games').value,p=$('who').value,k=$('type').value;
filtered=R.filter(r=>{
  const fx=extra?r.fx:r.fx.map(e=>e[3][0])
  const player=!p||(k==='serve'?p===r.s:k==='fx'?fx.includes(p):K[k]?r.p===p:
    r.s===p||r.p===p||fx.includes(p)||r.hits.some(h=>h.p===p))
  const category=!k||k==='serve'||k===r.k||k==='check'&&r.check||k==='reviewed'&&r.reviewed&&!r.check||k==='fx'&&fx.length||
    k==='long'&&len(r)>=5.9999||k==='unknown'&&r.w<0
  return (!g||r.g==g)&&player&&category
})
$('count').textContent=filtered.length+' / '+R.length;
$('list').innerHTML=filtered.map(r=>'<button class="entry" id="e'+r.id+'" data-id="'+r.id+'"><div class="id">'+num(r.n)+'<small>'+label(r.g)+'</small></div><div><b>'+r.title+'</b>'+(r.check?'<em>待核</em>':r.reviewed?'<em>已複核</em>':'')+'<small>'+N[r.s]+' 發球 · '+len(r).toFixed(1)+' 秒</small></div><div class="sc '+(r.w<0?'warn':r.w?'b':'a')+'">'+(r.w<0?'待確認':score(r))+'<small>'+clk(r.a/30)+'</small></div></button>').join('')||'<div class="pad small">沒有符合條件的回合，請調整篩選。</div>';mark()}
function mark(){document.querySelector('.entry.sel')?.classList.remove('sel');let el=$('e'+cur);if(el){el.classList.add('sel');let l=$('list'),y=el.getBoundingClientRect().top-l.getBoundingClientRect().top;if(y<0||y+el.offsetHeight>l.clientHeight)l.scrollTop+=y-l.clientHeight/2+32}
$('next').disabled=!filtered.some(r=>r.id>cur);$('prev').disabled=!filtered.some(r=>r.id<cur)}
function choose(g='',p='',k=''){$('games').value=g;$('who').value=p;$('type').value=k;filter()}
$('list').onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const reviewing=['check','reviewed','unknown'].includes($('type').value)
 if(reviewing)editor.open()
 go(+b.dataset.id,true,reviewing&&window.innerWidth<=1000)
};
for(let id of ['games','who','type'])$(id).onchange=filter;
$('clear').onclick=()=>choose();$('next').onclick=()=>go(filtered.find(r=>r.id>cur)?.id);$('prev').onclick=()=>go(filtered.findLast(r=>r.id<cur)?.id);$('replay').onclick=()=>go(cur);
$('loop').onclick=()=>{resetClip();loop=!loop;$('loop').classList.toggle('active',loop)};
$('rate').onchange=()=>{let r=parseFloat($('rate').value);resetClip();v.playbackRate=r;$('rate').value=r+'×'};
function step(d){resetClip();v.pause();v.currentTime=Math.max(0,Math.min(v.duration||Infinity,v.currentTime+d/(D.source?.fps||30)))}
$('minus').onclick=()=>step(-1);$('plus').onclick=()=>step(1);
document.onkeydown=e=>{if(['SELECT','VIDEO','INPUT'].includes(e.target.tagName))return;if(e.key==','||e.key=='.')step(e.key==','?-1:1);if(e.code=='Space'&&e.target.tagName!='BUTTON'){e.preventDefault();v.paused?v.play():v.pause()}};
v.onerror=()=>$('alert').hidden=false;v.onloadedmetadata=()=>$('alert').hidden=true;
$('switch').onclick=()=>{resetClip();let t=v.currentTime,p=!v.paused;lab=!lab;$('switch').textContent=lab?'切換轉播版':'切換分析版';if(drawFX){drawFX(lab?'LAB':'LIVE');return}
seeking=true;v.src=media(lab);v.addEventListener('loadedmetadata',()=>{v.currentTime=t;v.playbackRate=parseFloat($('rate').value);seeking=false;if(p)v.play()},{once:true})};
document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>{choose(b.dataset.game);setScope(b.dataset.game);go(filtered[0].id,true,true)});

function path(xy,color,w=2.7,opacity=1){return '<path d="'+xy+'" fill="none" stroke="'+color+'" stroke-width="'+w+'" stroke-linejoin="round" stroke-linecap="round" opacity="'+opacity+'"/>'}
function text(x,y,t,anchor='start'){return '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'">'+t+'</text>'}
function circle(x,y,r,col){return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+col+'"/>'}
function xy(x,y){return [15+x*.59,20+y*(extra?190/540:.6)]}
function plot(){
const r=R[cur];let grid='<rect x="15" y="20" width="566" height="190" rx="6" fill="#0c141f"/>'+path('M15 210H581 M298 131V210','#8498ac',2)+path('M290 131H306','#eef6ff',3)+text(298,231,'網柱','middle')+text(15,231,extra?(tn[r.left]||''):tn[r.g==1?1:0])+text(581,231,extra?(r.left==null?'':tn[1-r.left]):tn[r.g==1?0:1],'end')
r.ball.forEach((f,j)=>{let c=f[0][1]<f.at(-1)[1]?'#5ed9ff':'#ffba52';grid+=path('M'+f.map(([i,x,y])=>xy(x,y)).join('L'),c,2.3,.85)+circle(...xy(f[0][1],f[0][2]),3,c)})
$('bird').innerHTML=grid+'<g id="spot"></g>'+(r.ball.length?'':text(298,117,'此球沒有足夠的連續偵測點','middle'))
$('bc').textContent=r.ball.length+' 段可見軌跡';
$('ballhint').innerHTML='<span style="color:#5ed9ff">往右 →</span>　<span style="color:#ffba52">← 往左</span>　側面投影，圓點為可見段起點。點擊路徑可定位到影片。斷線可能來自遮擋或飛出鏡頭，段數不能當作拍數。'
let m='';
for(let i=0;i<3;i++)m+=text(2,27+90*i,['前場','中場','後場'][i])+path('M45 '+(22+i*90)+'h534','#354558',1)
for(let i=0;i<=4;i++)m+=text(45+534*i/4,230,(len(r)*i/4).toFixed(1)+'s','middle')
for(const p of players){if(hidden.has(p))continue;let d='',on=false,last=0;for(let [j,pt] of r.paths[p].entries()){if(!pt){on=false;continue}let x=45+534*j*5/(r.b-r.a),y=22+180*Math.abs(480-pt[0])/480;d+=(on&&Math.abs(y-last)<48?'L':'M')+x+','+y;on=true;last=y}if(d)m+=path(d,C[p],3)}
$('move').innerHTML=m+'<line id="pin" y1="14" y2="208" stroke="#caff52" stroke-width="2"/>'
$('legend').innerHTML=players.map(p=>'<button class="plain '+(hidden.has(p)?'faint':'')+'" data-p="'+p+'">'+dot(p)+'</button>').join('')
}
$('legend').onclick=e=>{let p=e.target.closest('button')?.dataset.p;if(p){if(hidden.has(p))hidden.delete(p);else hidden.add(p);plot();pointer()}}
function jump(u){resetClip();v.pause();v.currentTime=Math.max(at(R[cur]),Math.min(finish(R[cur])-.001,(R[cur].pos+u-R[cur].lo)/30))}
function mouse(e){let s=e.currentTarget;return new DOMPoint(e.clientX,e.clientY).matrixTransform(s.getScreenCTM().inverse())}
$('move').onclick=e=>{let r=R[cur];jump(r.a+(r.b-r.a)*Math.max(0,Math.min(1,(mouse(e).x-45)/534)))};
$('bird').onclick=e=>{let {x,y}=mouse(e),best=1e6,t;for(let [i,u,h] of R[cur].ball.flat()){let [a,b]=xy(u,h),d=(x-a)**2+(y-b)**2;if(d<best){best=d;t=i}}if(t!=null)jump(t)};
function pointer(){let r=R[cur],f=v.currentTime*30-r.pos+r.lo,x=45+534*Math.min(1,Math.max(0,(f-r.a)/(r.b-r.a)));$('pin').setAttribute('x1',x);$('pin').setAttribute('x2',x);
for(const s of r.hits)$('hit'+s.id).classList.toggle('now',f>=s.f&&f<s.f+22);
let pt=r.ball.flat().find(t=>Math.abs(t[0]-f)<.6);$('spot').innerHTML=pt?circle(...xy(pt[1],pt[2]),6,'#caff52'):''}
const editor=mountRulingEditor(D,()=>{
  if(extra)mountMatch(D,true)
  else refreshClassic(D)
  const id=cur
  cur=-1
  filter()
  setScope(scope)
  renderProfiles()
  focusRow(id)
  drawFX?.(lab?'LAB':'LIVE')
},id=>go(id,false))
function focusRow(i){if(i==cur)return;cur=i;let r=R[i];editor.show(r);$('clipInfo').hidden=true;hitButtons(r);mark();$('tag').textContent=' ／ '+fullLabel(r.g)+' · '+num(r.n);
$('cue').innerHTML='<div class="between"><h3>'+label(r.g)+'　'+num(r.n)+'　'+r.title+'</h3><div class="tags"><span class="pill">'+(r.p==='-'?'':N[r.p]+' · ')+K[r.k]+'</span>'+(r.check?'<span class="warn small">待複核</span>':'')+'</div></div><p>'+(r.reviewed?'原觀察 · ':'')+r.note+'</p>'+
(r.reason?'<p class="small"><b>判讀依據'+(r.keyShot?' · 第 '+r.keyShot+' 拍':'')+'</b>　'+r.reason+'</p>':'')+
'<div class="hint">原片 '+clk(r.a/30)+'　·　'+len(r).toFixed(1)+' 秒　·　'+N[r.s]+' 發球　·　<span class="'+(r.w<0?'warn':r.w?'b':'a')+'">'+ (r.w<0?'得分待確認':tn[r.w]+' 得分')+'</span>　'+r.score.join('–')+' → '+score(r)+(r.calibrated?'　·　發球前依現場報分校準':!extra&&r.id===58?'　·　暫停後依報分校準':'')+'</div>';plot();pointer()}
function sync(){if(!seeking&&cur>=0){let t=v.currentTime;watchClip(t);if(editor.active()&&!loop&&!v.paused&&t>=finish(R[cur])-.025&&t<finish(R[cur])+.25){
  v.pause();v.currentTime=Math.max(at(R[cur]),finish(R[cur])-.034);return
}
if(loop&&!v.paused&&!v.seeking&&t>=finish(R[cur])-.025&&t<finish(R[cur])+.25){v.currentTime=at(R[cur]);return}
if(drawFX){
  if(!v.paused&&!v.seeking&&!R.some(r=>t>=at(r)&&t<finish(r))){
    const next=R.find(r=>at(r)>t)
    if(next)v.currentTime=at(next)
    else v.pause()
    return
  }
  drawFX(lab?'LAB':'LIVE')
}
let i=R.findLastIndex(r=>t>=at(r)-.0001);if(i>=0)focusRow(i);pointer()}}
function tick(){if(!v.paused)sync();requestAnimationFrame(tick)}v.onseeked=sync;v.onended=()=>{if(loop)go(cur)};
function setScope(s){
if(extra)s=String(D.number);scope=s;bin=-1;speedBoard();document.querySelectorAll('[data-s]').forEach(b=>b.classList.toggle('active',b.dataset.s===s))
let rows=R.filter(r=>!s||r.g==s),long=rows.filter(r=>len(r)>=5.9999),al=sum(long,r=>r.w===0),bl=sum(long,r=>r.w===1),avg=sum(rows,len)/rows.length;
$('stat').innerHTML=[['實際剪入回合',rows.length],['平均對打時間',avg.toFixed(1)+' 秒'],['長回合 · 至少 6 秒',long.length],['長回合勝分'+(long.length>al+bl?' · '+(long.length-al-bl)+' 球待確認':' · 兩隊'),'<span class="a">'+al+'</span> / <span class="b">'+bl+'</span>']].map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')
$('flows').innerHTML='<div class="zone" style="'+(s?'display:block;max-width:860px;margin:auto':'')+'">'+(extra?[D.number]:[1,2]).filter(g=>!s||s==g).map(g=>{
let a=R.filter(r=>r.g==g),z='',X=i=>30+i*546/a.length,limit=Math.max(22,Math.max(...a.at(-1).post)+1),Y=y=>198-y*160/limit
for(let n=0;n<=limit;n+=5)z+=path('M30 '+Y(n)+'H576','#2a394e',1)+text(21,Y(n)+5,n,'end')
for(let n=5;n<=a.length;n+=5)z+=text(X(n),222,n,'middle')
for(const [i,r] of a.entries())if(r.w<0)z+='<rect x="'+X(i)+'" y="39" width="'+(X(i+1)-X(i))+'" height="159" fill="#ffb64420"/>'
for(let j of [0,1]){
let d='M30 198',color=j?'#ffb644':'#26ebd5';for(let [i,r] of a.entries()){if(r.calibrated||(!extra&&r.id===58))d+='M'+X(i)+' '+Y(r.score[j]);d+='H'+X(i+1)+'V'+Y(r.post[j]);if(r.w===j)z+=circle(X(i+1),Y(r.post[j]),3.1,color)}
z+=path(d,color,2.5)}
for(const [i,r] of a.entries())if(r.calibrated)z+=path('M'+X(i)+' 40V198','#a2aebf',1.4)+text(X(i),33,'報分校準','middle')
if(!extra&&g==2)z+=path('M'+X(21)+' 40V198','#a2aebf',1.4)+text(X(21)-6,33,'報分校準','end')
return '<div><h3 style="margin-top:12px">'+fullLabel(g)+'　<span class="secondary">'+a.length+' 回合　'+score(a.at(-1))+'</span></h3><svg data-graph="'+g+'" class="plot" viewBox="0 0 600 235">'+z+'</svg></div>'}).join('')+'</div>';
document.querySelectorAll('[data-graph]').forEach(el=>el.onclick=e=>{let g=el.dataset.graph,a=R.filter(r=>r.g==g);choose(g);go(a[Math.max(0,Math.min(a.length-1,Math.round((mouse(e).x-30)*a.length/546)-1))].id,true,true)})
$('scopeLabel').textContent=s?fullLabel(s):'兩場合計';
$('stats').innerHTML=players.map(p=>{
let ser=rows.filter(r=>r.s==p),known=ser.filter(r=>r.w>=0),ok=sum(known,r=>r.w==team(p)),pts=rows.flatMap(r=>r.paths[p]);
let button=(k,a)=>a.length?'<button data-k="'+k+'" data-p="'+p+'">'+a.length+(k!='serve'&&sum(a,r=>r.check)?' <small class="warn">('+sum(a,r=>r.check)+')</small>':'')+'</button>':'0';
return '<tr><td>'+dot(p)+'</td><td>'+button('serve',ser)+'</td><td>'+pct(ok,known.length)+' <small>'+ok+'/'+known.length+'</small></td>'+[...'ADS UO'.replace(' ','')].map(k=>'<td>'+button(k,rows.filter(r=>r.k==k&&r.p==p))+'</td>').join('')+'<td>'+pct(pts.filter(Boolean).length,pts.length)+'</td></tr>'}).join('');
$('statnote').textContent='發球方得分率是該球員發球時，全隊拿下此分的比例，分母不含得分待確認的回合。每球只標一項關鍵事件，括號內為其中待複核的球數。另有 '+rows.filter(r=>r.k=='R'||r.k=='X').length+' 球未分類或末拍待核。點表格中的數字，可回看相符回合。'}
$('stats').onclick=e=>{let b=e.target.closest('button');if(b){choose(scope,b.dataset.p,b.dataset.k);go(filtered[0]?.id,true,true)}}
$('scope').onclick=e=>{let b=e.target.closest('button');if(b)setScope(b.dataset.s)}
function renderProfiles(){
const notes=extra?reviewProfiles(D):classicNotes
$('profiles').innerHTML=players.map(p=>{let [title,a,b,c,ids]=notes[p],pts=R.flatMap(r=>r.paths[p]).filter(Boolean),zones=[0,0,0];for(let pt of pts)zones[Math.min(2,Math.floor(Math.abs(pt[0]-480)/160))]++;
const totals=R.some(r=>r.reviewed)?'<p>'+(extra?'本場':'前兩場合計')+' · '+['A','D','S','U','O'].map(k=>K[k]+' '+R.filter(r=>r.p===p&&r.k===k).length).join(' ／ ')+'</p><small>以下為原分析與練習建議</small>':''
return '<article class="profile panel pad"><div class="line"><h3>'+dot(p)+'</h3><b>'+title+'</b></div>'+totals+'<div class="bands">'+zones.map((n,i)=>'<span style="width:'+pct(n,pts.length)+';background:'+C[p]+';opacity:'+(1-i*.27)+'"></span>').join('')+'</div><small>畫面位置估計　'+zones.map((n,i)=>['前','中','後'][i]+' '+pct(n,pts.length)).join('　')+'</small><p><label>'+(extra?'表現':'優勢')+'</label>'+a+'</p><p><label>'+(extra?'復盤':'留意')+'</label>'+b+'</p><p><label>練習</label>'+c+'</p>'+ids.map(i=>'<button data-i="'+i+'">▶ '+label(R[i].g)+' · '+num(R[i].n)+'　'+R[i].title+'</button>').join('')+'</article>'}).join('')
}
renderProfiles()
$('profiles').onclick=e=>{let b=e.target.closest('button');if(b){choose();go(+b.dataset.i,true,true)}}
$('quick').onclick=$('profiles').onclick;
watchReplay(v);
if(!extra)v.poster=v.dataset.poster
v.src=media(true)
if(extra)v.addEventListener('loadedmetadata',()=>{
  if(v.paused&&!clip&&cur===0)v.currentTime=at(R[0])+Math.min(.13,len(R[0])/2)
},{once:true})
$('loading').hidden=true
const initialGame = !extra && ['#1','#2'].includes(location.hash) ? location.hash.slice(1) : '';
mountSpeeds();choose(initialGame);focusRow(filtered[0].id);setScope(initialGame);tick();
const requested=Number(new URLSearchParams(location.search).get('rally'))
const target=filtered.find(r=>r.n===requested)
if(target||initialGame==='2'){
  const start=()=>{
    go((target||filtered[0]).id,false,true)
    if(target)editor.open()
  }
  if(v.readyState)start()
  else v.addEventListener('loadedmetadata',start,{once:true})
}
window.addEventListener('hashchange',()=>{
  if(extra||!['#1','#2',''].includes(location.hash))return;
  const g=location.hash.slice(1);
  v.pause();choose(g);setScope(g);go(filtered[0].id,false,true);
});
}
loadReview().then(startReview).catch(error=>{
  const loading=document.getElementById('loading')
  loading.hidden=false
  loading.textContent='無法載入復盤。'+error.message+'　'
  const link=document.createElement('a')
  link.href='index.html'
  link.textContent='返回場次總覽'
  loading.append(link)
  console.error(error)
})
