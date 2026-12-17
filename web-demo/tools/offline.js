// 网页首次成功使用皮卡鱼后，缓存此构建的页面、棋子、音视频与引擎。房间请求永不进缓存。
// Vite 在打包时写入 manifest 和 cacheName。安装失败自动保留上一份完整缓存。
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(manifest)))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith('chess-v6-')&&key!==cacheName) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const request=event.request
  const url=new URL(request.url)
  const key=url.pathname==='/'?'/index.html':url.pathname
  if(request.method!=='GET'||url.origin!==location.origin||!manifest.includes(key)) return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    if(key==='/index.html'||request.headers.has('range')){
      try {return await fetch(request)} catch { /* 断网使用完整缓存 */ }
    }
    return (await cache.match(key))??fetch(request)
  })())
})
