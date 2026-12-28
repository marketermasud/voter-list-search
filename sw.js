/* Service worker — অ্যাপটি ইনস্টল ও অফলাইনে খোলার জন্য।
   কোড পরিবর্তন করলে নিচের VERSION নম্বর এক বাড়িয়ে দিন, তাহলে সবার ফোনে নতুন কোড যাবে। */
const VERSION = 'vl-v2-7';
const SHELL = ['./','index.html','styles.css','app.js','fb.js','decoder.js','phon.js','admin-slip.js','card.js','firebase-config.js','manifest.webmanifest',
  'icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png'];
const SDK = 'https://www.gstatic.com/firebasejs/';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Firebase SDK files: cache first (versioned URLs never change)
  if (url.href.startsWith(SDK)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { const cp = res.clone(); caches.open(VERSION).then(c => c.put(req, cp)); return res; })));
    return;
  }
  if (url.origin !== location.origin) return;            // Firestore / Auth calls are never cached
  if (/^\/(api|p)\/|^\/slip/.test(url.pathname)) return;     // স্লিপ সাইট ও API ক্যাশ হয় না
  // pdf.js (admin only, large): cache first
  if (url.pathname.includes('/lib/')) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { const cp = res.clone(); caches.open(VERSION).then(c => c.put(req, cp)); return res; })));
    return;
  }
  // app files: network first, fall back to cache when offline
  e.respondWith(fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return res; })
    .catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : undefined))));
});
