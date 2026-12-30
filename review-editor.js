function mountRulingEditor(D,refresh,go){
  const $=id=>document.getElementById(id)
  const form=$('callForm'),button=$('editCall'),next=$('nextCall'),undo=$('restoreCall')
  const kind=$('callKind'),player=$('callPlayer'),winner=$('callWinner'),keep=$('keepCall')
  const video=$('v'),output=$('callMessage')
  const calls=RallyCalls
  const publisher=RallyPublisher.mount(D)
  document.addEventListener('rulings-published',()=>{
    const row=game.rows[index]
    if(calls.isPublished(row)&&!calls.edited(row)){
      undo.hidden=true
      $('callOriginal').textContent='公開判讀　'+describe(row)
    }
  })
  let current,game,index,saving=false
  for(const k of calls.kinds)kind.add(new Option(k,k))
  $('callHelp').textContent=D.local?'儲存至本機場次，保留原片與逐拍紀錄。':
    '儲存後先在本機生效。擁有者可在公開網站發布已確認的回合。影片內嵌字幕維持原判。'
  function message(text,warn=false){
    output.classList.toggle('warn',warn)
    output.textContent=text
  }
  function describe(row){
    return [row.player,row.kind,row.winner?row.winner+' 隊得分':'得分待確認'].filter(Boolean).join(' · ')
  }
  function pending(){
    return D.rows.filter(r=>r.g===current.g&&r.check)
  }
  function configure(){
    const unknown=kind.value===calls.pending
    const fault=kind.value==='發球失誤'
    player.disabled=unknown||fault&&!!game.rows[index].server
    if(unknown)player.value=''
    if(fault)player.value=game.rows[index].server||player.value
    keep.disabled=unknown||!winner.value
    if(keep.disabled)keep.checked=true
    $('saveCall').textContent=keep.checked?'儲存並保留待核':'確認並更新統計'
  }
  function show(r){
    current=r
    game=D.source||D.callGames[r.g-1]
    index=r.n-1
    const row=game.rows[index]
    const list=pending()
    const g=D.local?'本機':'G'+r.g
    button.textContent=form.hidden?'複核這一球':'收起複核'
    button.setAttribute('aria-expanded',String(!form.hidden))
    const state=r.reviewed?(r.check?'已修改':'已複核'):r.check?'待複核':''
    $('callStatus').textContent=[g+' · 第 '+r.n+' 球',state,'本場待核 '+list.length+' 球'].filter(Boolean).join('　')
    $('callResult').hidden=!D.rows.some(x=>x.g===r.g&&x.reviewed)
    $('callResult').textContent='回合後 '+r.post.join(' – ')+'　'+describe(row)
    next.disabled=!list.some(x=>x.id!==r.id)
    kind.value=calls.kinds.includes(row.kind)?row.kind:calls.pending
    player.replaceChildren(new Option('未指定',''))
    game.players.forEach((name,i)=>player.add(new Option((i<2?'A':'B')+' · '+name,name)))
    player.value=row.player||''
    winner.replaceChildren(new Option('得分待確認',''))
    for(const [i,k] of ['A','B'].entries())winner.add(new Option(k+' · '+game.players.slice(i*2,i*2+2).join('／'),k))
    winner.value=row.winner||''
    keep.checked=false
    configure()
    undo.hidden=!calls.edited(row)
    const live=calls.isPublished(row)
    undo.textContent=live?'還原公開判讀':'還原原判'
    $('callOriginal').textContent=(live?'公開判讀　':'原判　')+describe(calls.original(row))
    publisher(game,r.g)
    if(calls.conflict(row))message('公開版本已變更，舊草稿未套用。請核對後重新儲存。',true)
    else message('')
  }
  function open(){
    video.pause()
    form.hidden=false
    show(current)
  }
  button.onclick=()=>{
    if(form.hidden)open()
    else{form.hidden=true;show(current)}
  }
  next.onclick=()=>{
    const list=pending()
    const target=list.find(r=>r.id>current.id)||list[0]
    if(target){open();go(target.id)}
  }
  for(const field of [kind,player,winner,keep]){
    field.onfocus=()=>video.pause()
    field.onchange=()=>{
      if(field!==keep)keep.checked=false
      configure()
      message('')
    }
  }
  async function save(call){
    if(saving)return
    video.pause()
    const row=game.rows[index]
    if(call){
      const err=calls.error(call,game.players,row.server)
      if(err){message(err,true);return}
    }
    saving=true
    $('saveCall').disabled=undo.disabled=true
    const selected=current
    try{
      if(D.local)await calls.storeLocal(game,index,call)
      else calls.storePublic(game,row,call)
      if(D.source){
        const updated=toReviewData(D.source,D.number,D.local)
        updated.rows.forEach((r,i)=>Object.assign(D.rows[i],r))
      }else game.sync()
      refresh()
      message('第 '+selected.n+' 球'+(call?'已儲存':'已還原')+' · '+D.rows[selected.id].post.join(' – ')+'　統計已更新。')
    }catch(e){
      console.error(e)
      message(e.message==='conflict'?'本機資料已變更，請重新整理後再複核。':'無法完成更新，請確認瀏覽器允許儲存，重新整理後再試。',true)
    }finally{
      saving=false
      $('saveCall').disabled=undo.disabled=false
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    save({kind:kind.value,player:player.value,winner:winner.value,check:keep.checked})
  }
  undo.onclick=()=>save(null)
  return {show,open,active:()=>!form.hidden}
}
