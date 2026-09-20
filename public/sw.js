const CACHE = 'entrain-v10';
async function install() {
  const cache=await caches.open(CACHE);
  const response=await fetch('/index.html',{cache:'no-store'});
  if(!response.ok) throw new Error('Shell unavailable');
  const html=await response.clone().text();
  const assets=[...html.matchAll(/(?:src|href)="(\/[^"#?]+)["#?]/g)].map(match=>match[1]);
  await Promise.all([...new Set([...assets,'/audio/instrument-processor.js','/audio/signal.js'])].map(async url=>{
    const asset=await fetch(url,{cache:'no-store'});
    if(!asset.ok) throw new Error('Asset unavailable');
    await cache.put(url,asset);
  }));
  await cache.put('/index.html',response.clone());
  await cache.put('/',response);
}
self.addEventListener('install',event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('entrain-')&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')void self.skipWaiting();});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  // Let the browser handle streaming Range requests; never cache partial music files.
  if(new URL(event.request.url).pathname.startsWith('/music/'))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const response=await fetch(event.request,{cache:'no-store'});
      if(response.ok)event.waitUntil(cache.put(event.request,response.clone()));
      if(response.ok||event.request.mode!=='navigate')return response;
      return await cache.match('/index.html')||response;
    }catch{
      return await cache.match(event.request)||(event.request.mode==='navigate'?await cache.match('/index.html'):null)||Response.error();
    }
  })());
});
