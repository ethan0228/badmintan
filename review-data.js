// The classic renderer uses a 30-frame clock and a 960px-wide working image.
// Keep the uncut frame numbers for samples and a separate replay origin per rally.
const playerKeys=[...'EBGT']
const escapeText=value=>String(value??'').replace(/[&<>"']/g,ch=>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))

function toReviewData(data,number,local){
  const {players}=data
  const key=name=>playerKeys[players.indexOf(name)]||'-'
  const names=Object.fromEntries(players.map((p,i)=>[playerKeys[i],escapeText(p)]))
  names['-']='待核'
  const cats={...classicData.cats,R:'末拍待核'}
  if(data.rows.some(r=>r.kind==='未分類'))cats.X='未分類'
  const types={...classicData.types}
  const codes=new Map(Object.entries(types).map(([k,v])=>[v,k]))
  const scoreboard=[0,0]
  let nextHit=0,cut=0
  const rows=data.rows.map((r,i)=>{
    const a=r.start*30,b=r.end*30
    const lo=local?a:Math.round(a),hi=local?b:Math.round(b)
    const pos=local?a:r.cutFrame
    if(!local && (data.fps!==30||pos!==cut||hi<=lo))throw Error('剪輯時間與分析不符')
    cut+=hi-lo
    const score=advanceScore([...scoreboard],r,false),w='AB'.indexOf(r.winner||'?')
    advanceScore(scoreboard,r)
    const hits=(r.shots||[]).map(h=>{
      if(!codes.has(h.type)){
        const code='X'+codes.size
        codes.set(h.type,code)
        types[code]=escapeText(h.type)
      }
      const xy=(h.samples||[]).map(([f,x,y])=>[30*f/data.fps,x,y])
      const projected=h.speedMethod==='projected-segment'
      return {id:nextHit++,i,p:key(h.player),k:codes.get(h.type),f:h.time*30,
        v:projected?null:(h.speed??null),ms:h.ms,m:xy.length,xy,scale:Number(h.scale)||'—',
        review:escapeText(h.review),average:projected?h.speed:null}
    })
    // Resample available foot positions at 6 Hz. Preserve gaps during occlusion.
    const paths={}
    for(const p of players){
      const pts=r.tracks?.[p]||[]
      let j=0
      paths[key(p)]=Array.from({length:Math.max(1,Math.ceil((b-a)/5-1e-6))},(_,index)=>{
        const t=r.start+index/6
        while(j+1<pts.length&&Math.abs(pts[j+1][0]-t)<Math.abs(pts[j][0]-t))j++
        const pt=pts[j]
        return pt&&Math.abs(pt[0]-t)<.084?[pt[1]*960,pt[2]*540]:null
      })
    }
    const ball=[]
    let prev
    for(const [t,x,y] of r.ball||[]){
      if(prev==null||t-prev>.081||hits.some(h=>h.f>prev*30&&h.f<=t*30))ball.push([])
      ball.at(-1).push([t*30,x*960,y*540])
      prev=t
    }
    const k=Object.keys(cats).find(k=>cats[k]===r.kind)||'R'
    const fx=hits.filter(h=>h.k==='F'||h.k==='S').map(h=>h.p)
    const medians=players.map(p=>{
      const xs=(r.tracks?.[p]||[]).map(pt=>pt[1]).sort((a,b)=>a-b)
      return xs[Math.floor(xs.length/2)]
    })
    const left=medians.findIndex(x=>x<.5)
    return {id:i,g:number,n:i+1,a,b,lo,hi,pos,s:key(r.server),p:key(r.player),w,k,score,
      calibrated:!!r.scoreCorrection,post:[...scoreboard],title:escapeText(r.headline||r.kind),note:escapeText(r.note),
      reason:escapeText(r.reason),keyShot:r.keyShot,
      reviewed:r.reviewed===true,check:!!(r.check||(!r.reviewed&&r.trackingReview)||w<0),hits,paths,ball,fx,left:left<0?null:left<2?0:1}
  })
  return {rows,names,cats,types,colors:classicData.colors,source:data,local,number}
}

function readLocalGame(id){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('rally-library',1)
    open.onerror=()=>reject(open.error)
    open.onupgradeneeded=()=>open.transaction.abort()
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction(['matches','videos'])
      const analysis=tx.objectStore('matches').get(id)
      const video=tx.objectStore('videos').get(id)
      tx.onabort=()=>reject(tx.error)
      tx.oncomplete=()=>{db.close();resolve({data:analysis.result,file:video.result})}
    }
  })
}

async function loadReview(){
  const id=new URLSearchParams(location.search).get('match')
  if(!id||!/^\d+$/.test(id))await RallyCalls.init()
  if(!id)return {...classicData,callGames:RallyCalls.classic(classicData)}
  let data,file,number
  if(id==='IMG_0005'||/^match-\d{3,}$/.test(id)){
    const response=await fetch(id+'/RallyLab.json',{cache:'no-cache'})
    if(!response.ok)throw Error('找不到公開分析檔')
    data=await response.json()
    number=id==='IMG_0005'?3:Number(id.slice(6))
  }else if(/^\d+$/.test(id)){
    const saved=await readLocalGame(id)
    data=saved.data;file=saved.file
    if(!data||!file)throw Error('此瀏覽器找不到本機場次')
    number=1
  }else throw Error('場次編號無效')
  const game=validateAnalysis(data,Infinity,id)
  if(!game.players?.length||!game.rows.length)throw Error('此場尚未完成分析')
  if(!file)RallyCalls.loadPublic(game)
  const review=toReviewData(game,number,!!file)
  if(file)review.video=URL.createObjectURL(file)
  return review
}

function reviewProfiles(D){
  const {source,rows}=D
  const result={}
  for(const [i,player] of source.players.entries()){
    const key=playerKeys[i]
    const hits=rows.flatMap(r=>r.hits).filter(h=>h.p===key)
    const fastest=hits.filter(h=>h.v).sort((a,b)=>b.v-a.v)[0]
    const saves=hits.filter(h=>h.ms)
    const attack=rows.filter(r=>r.p===key&&r.k==='A')
    const faults=rows.filter(r=>r.p===key&&r.k==='S')
    const note=source.profiles?.[player]||''
    const cases=[...note.matchAll(/第\s*([\d、 ]+)\s*回合/g)].flatMap(m=>m[1].split('、').map(n=>Number(n)-1))
    const examples=[...new Set([...cases,fastest?.i,saves[0]?.i,attack[0]?.id,faults[0]?.id])]
      .filter(i=>rows[i]).slice(0,4)
    const summary=fastest?'最快'+D.types[fastest.k]+'約 '+fastest.v+' km/h，出現在第 '+(fastest.i+1)+' 回合。'+
      (fastest.review?'這一拍的估速待複核。':''):'暫無可用的初速估計。'
    const practice=faults.length?'練習短發後立即舉拍，請搭檔交替推後場、放網前，記錄發球和第三拍的成功率。':
      saves.length?'請搭檔從後場交替下壓直線和斜線，接殺後回到防守站位，再接下一拍。':
      hits.some(h=>h.k==='F')?'練習後場下壓後回中，搭檔隨機回短或挑高，練習判斷下一拍分工。':
      hits.length?'以短發、接發和第三拍為一組，練習擊球後回到準備姿勢。':'本場缺少逐拍紀錄，暫不提供針對性練習。'
    result[key]=[hits.length+' 拍 · '+hits.filter(h=>h.k==='F').length+' 殺球 · '+saves.length+' 接殺',
      summary,escapeText(note)||'尚無個人評語。',practice,examples]
  }
  return result
}

if(typeof module!=='undefined')module.exports={toReviewData,reviewProfiles}
