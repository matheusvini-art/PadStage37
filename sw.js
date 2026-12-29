const C='padstage-v8';
const CORE=[
  './','index.html','ui.css','styles/responsive.css',
  'app.js','bridge.js','pro.js','plus.js','faders.js','knobs.js',
  'native-audio.js','final.js','ui.js','extra.js','runtime.js',
  'manifest.json','icon.svg'
];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(CORE))));
self.addEventListener('fetch',e=>e.respondWith(
  fetch(e.request).then(r=>{
    if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy))}
    return r;
  }).catch(()=>caches.match(e.request))
));
