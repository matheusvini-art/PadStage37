const C='padstage-v9';
const CORE=[
  './','index.html','ui.css','styles/responsive.css',
  'app.js','bridge.js','pro.js','plus.js','faders.js','knobs.js',
  'native-audio.js','final.js','ui.js','extra.js','runtime.js',
  'manifest.json','icon.svg'
];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(CORE))));
self.addEventListener('activate',e=>e.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==C).map(k=>caches.delete(k))))
));
self.addEventListener('fetch',e=>e.respondWith(
  fetch(e.request).then(r=>{
    if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy))}
    return r;
  }).catch(()=>caches.match(e.request))
));
