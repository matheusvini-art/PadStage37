const C='padstage-v10';
const CORE=[
  './','index.html','ui.css','styles/responsive.css',
  'app.js','bridge.js','pro.js','plus.js','faders.js','knobs.js',
  'native-audio.js','final.js','ui.js','extra.js','runtime.js',
  'manifest.json','icon.svg'
];

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(C);
  await cache.addAll(CORE);
  await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys
    .filter(key=>key.startsWith('padstage-')&&key!==C)
    .map(key=>caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;

  event.respondWith((async()=>{
    try{
      const response=await fetch(request);
      if(response.ok){
        const cache=await caches.open(C);
        cache.put(request,response.clone()).catch(()=>{});
      }
      return response;
    }catch(error){
      const cached=await caches.match(request);
      if(cached)return cached;
      throw error;
    }
  })());
});
