// The GitHub request can target only the public review ledger in this project.
const RallyPublisher=(()=>{
  const repo='ethan0228/badmintan'
  const api='https://api.github.com/'
  const file='repos/'+repo+'/contents/public-rulings.json'
  const site='https://ethan0228.github.io/badmintan/'
  const calls=RallyCalls
  async function request(token,path,body){
    const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+token}
    if(body)headers['Content-Type']='application/json'
    let res
    try{
      res=await fetch(api+path,{method:body?'PUT':'GET',headers,body:body?JSON.stringify(body):undefined,
        credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)})
    }catch{throw Error('無法確認 GitHub 回應，請檢查網路後重試。')}
    if(res.status===401)throw Error('GitHub 憑證無效或已過期，請重新連線。')
    if(res.status===409||res.status===422)throw Error('GitHub 版本衝突或分支限制，請重新整理後核對。')
    if(!res.ok)throw Error('GitHub 拒絕請求（'+res.status+'）。請確認 badmintan 的 Contents 讀寫權限及 main 分支設定。')
    return res.json()
  }
  async function connect(token){
    if(!/^github_pat_[a-zA-Z0-9_]+$/.test(token))throw Error('請使用 GitHub Fine-grained personal access token。')
    const user=await request(token,'user')
    if(user.login!=='ethan0228')throw Error('此網站僅允許專案擁有者發布。')
    return async (changes,unchanged)=>{
      const current=await request(token,file+'?ref=main')
      if(current.encoding!=='base64'||!current.sha||!current.content)throw Error('GitHub 上的複核檔無法讀取。')
      const bytes=Uint8Array.from(atob(current.content),c=>c.charCodeAt(0))
      const remote=calls.parseFile(JSON.parse(new TextDecoder().decode(bytes)))
      const merged=calls.merge(remote,changes)
      if(!merged)return ''
      if(!unchanged())throw Error('待發布清單已變動，請再次核對。')
      const content=new TextEncoder().encode(JSON.stringify(merged,null,2)+'\n')
      if(content.length>950000)throw Error('複核檔接近大小上限，請先分檔。')
      let raw=''
      for(let i=0;i<content.length;i+=8192)raw+=String.fromCharCode(...content.subarray(i,i+8192))
      const result=await request(token,file,{message:'Publish '+changes.length+' reviewed rallies for '+changes[0].id.split(':')[0],
        branch:'main',sha:current.sha,content:btoa(raw)})
      return result.commit.sha
    }
  }
  function mount(D){
    const $=id=>document.getElementById(id)
    const panel=$('publishPanel'),input=$('gitKey'),login=$('gitLogin'),logout=$('gitLogout')
    const pair=$('macPair')
    const publish=$('gitPublish'),status=$('gitStatus'),link=$('gitCommit')
    if(D.local||window.top!==window.self||!location.href.startsWith(site))return ()=>{}
    const setup=new URLSearchParams(location.search).get('pair')==='1'
    if(setup)panel.open=true
    let send,game,number,busy=false,displayed='',session=0
    const show=(text,warn=false)=>{
      status.textContent=text
      status.classList.toggle('warn',warn)
    }
    function draw(){
      const changes=calls.batch(game)
      displayed=JSON.stringify(changes)
      if(changes.length&&send===MacLink.send&&panel.hidden)panel.open=true
      panel.hidden=!setup&&!changes.length&&!send&&!busy&&!status.textContent
      $('gitTitle').textContent='第 '+number+' 場 · '+changes.length+' 球待發布'
      $('gitChanges').replaceChildren()
      for(const {id,value} of changes){
        const item=document.createElement('li')
        item.textContent='第 '+id.split(':')[1]+' 球　'+game.players[value.player]+' · '+value.kind+' · '+value.winner+' 隊得分'
        $('gitChanges').append(item)
      }
      $('gitSetup').hidden=!!send
      login.disabled=pair.disabled=logout.disabled=busy
      logout.textContent=send===MacLink.send?'解除 Mac 配對':'中斷連線'
      publish.disabled=busy||!send||!changes.length||!calls.ready()
      logout.hidden=!send
      if(!calls.ready())show('未載入公開版本，請重新整理後再發布。',true)
    }
    function clear(){
      session++
      input.value=''
      send=null
      show('')
      link.hidden=true
      draw()
    }
    window.addEventListener('pagehide',clear)
    async function resume(){
      const attempt=session
      if(!busy&&!send&&await MacLink.paired().catch(()=>false)&&session===attempt&&!busy&&!send){
        send=MacLink.send
        show('已配對這台 Mac。按下發布後會使用本機 GitHub 登入。')
        if(game){
          if(calls.batch(game).length)panel.open=true
          draw()
        }
      }
    }
    resume()
    window.addEventListener('pageshow',e=>{if(e.persisted)resume()})
    logout.onclick=async()=>{
      if(send!==MacLink.send){clear();return}
      if(!confirm('解除這個瀏覽器的配對？下次發布前需重新配對。'))return
      busy=true
      draw()
      try{await MacLink.unpair();clear();show('已解除 Mac 配對。')}
      catch{clear();show('已清除瀏覽器配對。Mac 無回應，再次配對會取代舊授權。',true)}
      finally{busy=false;draw()}
    }
    pair.onclick=async()=>{
      if(busy)return
      busy=true
      session++
      input.value=''
      $('v').pause()
      show('正在連線到這台 Mac…')
      draw()
      try{
        await MacLink.pair(code=>show('配對碼 '+code+'。僅在 Mac 視窗顯示相同號碼時允許配對。'))
        send=MacLink.send
        show('已配對這台 Mac。重新開啟本頁後仍可直接發布。')
      }catch(e){show(e.message,true)}
      finally{busy=false;draw()}
    }
    login.onclick=async()=>{
      if(busy)return
      busy=true
      const key=input.value.trim()
      input.value=''
      show('正在確認 GitHub 帳號…')
      draw()
      try{
        const attempt=session
        const authorized=await connect(key)
        if(attempt!==session)return
        send=authorized
        show('ethan0228 已連線。請核對清單，按下發布後將公開以上回合。')
      }catch(e){show(e.message,true)}
      finally{busy=false;draw()}
    }
    publish.onclick=async()=>{
      if(!send||busy||!calls.ready())return
      const target=game,g=number,changes=calls.batch(target),attempt=session
      const snapshot=JSON.stringify(changes)
      const unchanged=()=>session===attempt&&target===game&&snapshot===JSON.stringify(calls.batch(target))&&calls.fresh(target,changes)
      if(!changes.length||snapshot!==displayed||!unchanged()){
        show('本機清單已變動，請重新整理後核對。',true)
        return
      }
      $('v').pause()
      busy=true
      link.hidden=true
      show('正在核對最新版本並提交…')
      draw()
      try{
        const sha=await send(changes,unchanged)
        if(sha){
          link.href='https://github.com/'+repo+'/commit/'+encodeURIComponent(sha)
          link.hidden=false
        }
        show('第 '+g+' 場已提交到 GitHub，正等待網站部署。')
        for(let i=0;i<12;i++){
          if(sha||i)await new Promise(resolve=>setTimeout(resolve,10000))
          let live
          try{live=await calls.readFile('?published='+Date.now())}catch{continue}
          if(changes.every(({id,value})=>calls.stamp(live[id])===calls.stamp(value))){
            calls.acknowledge(target,changes)
            show('已公開第 '+g+' 場 '+changes.length+' 球。重新整理可查看最新統計。')
            document.dispatchEvent(new Event('rulings-published'))
            return
          }
        }
        show('GitHub 已收到更新，尚未確認網站部署。稍後請重新整理檢查。',true)
      }catch(e){show(e.message,true)}
      finally{busy=false;draw()}
    }
    return (selected,g)=>{
      game=selected
      number=g
      draw()
    }
  }
  return {connect,mount}
})()
