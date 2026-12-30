// Streaming servers allow seeking immediately. Simple static servers can
// report a zero-length seekable range; use a local Blob in that case.
function watchReplay(video){
  const cache=new Map()
  video.addEventListener('loadedmetadata',async event=>{
    const src=video.currentSrc
    if(!/^https?:/.test(src)||!video.seekable.length||video.seekable.end(0)>0)return
    event.stopImmediatePropagation()
    try{
      if(!cache.has(src)){
        const response=await fetch(src)
        if(!response.ok)throw Error('影片載入失敗')
        cache.set(src,URL.createObjectURL(await response.blob()))
      }
      if(video.currentSrc===src)video.src=cache.get(src)
    }catch{
      if(video.currentSrc===src)video.dispatchEvent(new Event('error'))
    }
  },true)
}
