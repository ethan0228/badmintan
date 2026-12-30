const samplesOf=r=>[...(r.shots||[]).map(h=>h.time),...(r.ball||[]).map(p=>p[0]),...Object.values(r.tracks||{}).flat().map(p=>p[0])]
function validateAnalysis(d,duration,id,kinds=['未分類','有效進攻','防守反擊','發球失誤','非受迫性失誤','主動失誤','末拍待核']){
  const check=(ok,msg)=>{if(!ok) throw Error(msg)}
  const text=x=>typeof x==='string'&&x.trim()
  const manual=d.manual===true&&!d.players&&text(d.teamA)&&text(d.teamB)
  const p=manual?[]:d.players
  check(d.version===2 && text(d.title)&&/^\d{4}-\d\d-\d\d$/.test(d.date)&&Number.isFinite(Date.parse(d.date)),'請使用 v2 格式並填寫場名、日期')
  check(manual||Array.isArray(p)&&p.length===4&&p.every(text)&&new Set(p).size===4,'需四位不同姓名')
  check(Array.isArray(d.rows)&&(manual||d.rows.length),'缺少回合')
  check(!Object.hasOwn(d,'fps') || Number.isFinite(d.fps)&&d.fps>0,'fps 無效')
  const dict=x=>x && typeof x==='object'&&!Array.isArray(x)
  check(dict(d.profiles??{})&&Object.entries(d.profiles??{}).every(([k,v])=>p.includes(k)&&text(v)),'個人評語無效')
  let last=0
  for(const [i,r] of d.rows.entries()){
    const valid=(ok,label)=>check(ok,'第 '+(i+1)+' 回合 '+label)
    valid(Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.start>=last&&r.end>r.start&&r.end<=duration,'時間重疊、順序錯誤或超過片長')
    last=r.end
    r.winner??='';r.kind??='未分類';r.note??=''
    valid(['','A','B'].includes(r.winner)&&kinds.includes(r.kind)&&typeof r.note==='string','分類、筆記或得分方無效')
    valid([r.server,r.player].every(x=>!x||p.includes(x)),'未知球員')
    valid((r.reason==null||text(r.reason))&&(r.keyShot==null||Number.isInteger(r.keyShot)&&r.keyShot>0&&r.keyShot<=r.shots?.length),'判讀依據或關鍵拍序無效')
    valid(Array.isArray(r.shots??[])&&(r.shots??[]).every((h,j)=>p.includes(h.player)&&text(h.type)&&(!j||r.shots[j-1].time<=h.time)&&[h.speed,h.ms].every(x=>x==null||Number.isFinite(x)&&x>0)),'擊球資料無效')
    valid((r.shots??[]).every(h=>h.samples==null||Array.isArray(h.samples)&&h.samples.every(q=>Array.isArray(q)&&q.length===3&&q.every(Number.isFinite))),'取樣點格式錯誤')
    valid(dict(r.tracks??{})&&Object.keys(r.tracks??{}).every(k=>p.includes(k)),'追蹤姓名錯誤')
    for(const a of [r.ball??[],...Object.values(r.tracks??{})]){
      valid(Array.isArray(a)&&a.every((q,j)=>Array.isArray(q)&&q.length===3&&(!j||q[0]>a[j-1][0])&&q.slice(1).every(n=>Number.isFinite(n)&&n>=0&&n<=1)),'座標或順序錯誤')
    }
    valid(samplesOf(r).every(t=>Number.isFinite(t)&&t>=r.start&&t<=r.end),'取樣或擊球時間超出回合')
  }
  return {...d,id,complete:d.complete===true&&d.rows.every(r=>r.winner),fps:d.fps||30,teamA:manual?d.teamA:p.slice(0,2).join('＋'),teamB:manual?d.teamB:p.slice(2).join('＋')}
}
if(typeof module!=='undefined')module.exports=validateAnalysis
