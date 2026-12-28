import { THEMES, filled, drawCard, loadImg, fontsReady } from './card.js';
import { toBn } from './phon.js';
const app = document.getElementById('app'), slug = decodeURIComponent(location.pathname.split('/')[2] || ''), pk = new URLSearchParams(location.search).get('k') || '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let dev = '';                                                       // এলোমেলো সংখ্যা, শুধু একই ডিভাইস কতবার এলো গোনার জন্য
try { dev = localStorage.getItem('slip-dev') || ''; } catch { /* প্রাইভেট মোড */ }
if (!dev) { dev = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('slip-dev', dev); } catch { /* প্রাইভেট মোড */ } }
async function api(path, body) {
  let r; try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, c: slug, pk, dev }) } : undefined); } catch { throw new Error('ইন্টারনেট সংযোগ দেখুন, তারপর আবার চেষ্টা করুন।'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'সমস্যা হয়েছে, আবার চেষ্টা করুন।'); return d;
}
let C, photo, symbol, sq = false, list = [], res = {}; const Q = { name: '', father: '', dob: '', ward: '' };
const flags = `<svg class="flags" viewBox="0 0 396 40" preserveAspectRatio="none" aria-hidden="true">${[...Array(11)].map((_, i) => `<path d="M${i * 36} 0h36l-18 38z" fill="${['#d3135f', '#1f3fbf', '#00a37a', '#7a35cc', '#0a94c9'][i % 5]}"/>`).join('')}</svg>`;
const top = () => `<div class="top">${esc(C.headline)}${C.subline ? `<small>${esc(C.subline)}</small>` : ''}</div>`;
const go = (html, focus) => { app.innerHTML = html; scrollTo(0, 0); if (focus) app.querySelector(focus)?.focus({ preventScroll: true }); };

function form(err = '') {
  const one = C.openWards.length === 1;
  go(`${top()}<div class="hero">${`<div class="disc"></div>`}${photo ? `<img class="ph${sq ? ' sq' : ''}" src="${photo.src}" alt="${esc(C.name)}">` : ''}${flags}${symbol ? `<img class="sym" src="${symbol.src}" alt="প্রতীক ${esc(C.symbol)}">` : ''}${C.symbol ? `<div class="mk"><b>${esc(C.symbol)}</b>মার্কায় ভোট দিন</div>` : ''}</div>
  <div class="who"><div>${esc(C.postline)}</div><h1>${esc(C.name)}</h1><div>${esc(C.slogan)}</div></div>
  <form class="body" id="f"><h2>আপনার ভোটার স্লিপ খুঁজুন</h2>
    <div class="two"><label>ইউনিয়ন<div class="fixed">${esc(C.union)}</div></label>
    <label>ওয়ার্ড${one ? `<div class="fixed">ওয়ার্ড ${toBn(C.openWards[0])}</div>` : `<select id="ward"><option value="">সব ওয়ার্ড</option>${C.openWards.map(w => `<option value="${esc(w)}" ${Q.ward === w ? 'selected' : ''}>ওয়ার্ড ${toBn(w)}</option>`).join('')}</select>`}</label></div>
    <div class="tip">নিচের যেকোনো একটি লিখলেই হবে।</div>
    <label>নিজের নাম<input id="name" value="${esc(Q.name)}" autocomplete="off" enterkeyhint="search"></label>
    <label>পিতা বা স্বামীর নাম<input id="father" value="${esc(Q.father)}" autocomplete="off" enterkeyhint="search"></label>
    <label>জন্ম তারিখ<input id="dob" value="${esc(Q.dob)}" placeholder="দিন/মাস/বছর, যেমন ১৫/০৩/১৯৮৫" autocomplete="off" enterkeyhint="search"></label>
    <div id="err" role="alert">${err ? `<div class="msg">${esc(err)}</div>` : ''}</div>
    <button class="go">স্লিপ খুঁজুন</button>
    <div class="note">এই সাইটে কতবার সার্চ হলো ও ডিভাইসের ধরন গোনা হয়। আপনার নাম রাখা হয় না।</div></form>`);
  document.getElementById('f').onsubmit = async e => {
    e.preventDefault(); for (const k in Q) { const el = document.getElementById(k); if (el) Q[k] = el.value; }
    const b = app.querySelector('.go'), er = document.getElementById('err'); b.disabled = true; b.textContent = 'খোঁজা হচ্ছে…'; er.innerHTML = '';
    try { res = await api('search', Q); list = res.list; history.pushState({ s: 'list' }, ''); results(); }
    catch (x) { er.innerHTML = `<div class="msg">${esc(x.message)}</div>`; b.disabled = false; b.textContent = 'স্লিপ খুঁজুন'; }
  };
}
function results() {
  const m = res.broad ? 'এই নামে অনেক মানুষ আছেন। ওয়ার্ড বাছুন, অথবা পিতার নাম বা জন্ম তারিখও দিন।' : !list.length ? 'কাউকে পাওয়া যায়নি। বানান একটু বদলে বা অন্য একটি তথ্য দিয়ে দেখুন।' : '';
  go(`${top()}<div class="body"><button class="back">‹ আবার খুঁজুন</button><h2 tabindex="-1">${m ? 'আরেকবার চেষ্টা করুন' : 'এর মধ্যে আপনি কে?'}</h2>
    ${m ? `<div class="msg">${m}</div>` : '<div>নিজের ও পিতার নাম মিলিয়ে চাপুন।</div>'}<div id="err" role="alert"></div>
    ${list.map((p, i) => `<button class="p" data-i="${i}"><span><b>${esc(p.name)}</b>${p.husband ? 'স্বামী' : 'পিতা'}: ${esc(p.father)}<i>${esc(p.area)}, ওয়ার্ড ${toBn(p.ward)}</i></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>`).join('')}
    ${res.more ? '<div class="tip">আরও অনেকে আছেন। নিজেকে না পেলে আরেকটি তথ্য দিয়ে খুঁজুন।</div>' : ''}</div>`, 'h2');
  app.querySelector('.back').onclick = () => history.back();
  app.querySelectorAll('.p').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { const p = list[b.dataset.i], v = await api('slip', { k: p.k, i: p.i, sig: p.sig }); await fontsReady(); history.pushState({ s: 'card' }, ''); card(v); }
    catch (x) { document.getElementById('err').innerHTML = `<div class="msg">${esc(x.message)}</div>`; b.disabled = false; }
  });
}
function card(v) {
  const cv = document.createElement('canvas'); drawCard(cv, C, v, { photo, symbol });
  const url = cv.toDataURL('image/jpeg', .93);
  const alt = `ভোটার স্লিপ। ${v.name}, ${v.husband ? 'স্বামী' : 'পিতা'} ${v.father}। ক্রমিক নং ${toBn(v.serial)}, ভোটার নম্বর ${toBn(v.voterNo)}, ওয়ার্ড ${toBn(v.ward)}, এলাকা ${v.area}, ভোটকেন্দ্র ${v.center || 'পরে জানানো হবে'}।`;
  go(`<div class="body"><button class="back">‹ তালিকায় ফিরুন</button><img class="card" src="${url}" alt="${esc(alt)}">
    <div class="two"><button class="go" id="save">ছবি সেভ করুন</button><button class="go alt" id="share">শেয়ার করুন</button></div>
    <div class="note">সেভ না হলে ছবির ওপর চেপে ধরে "Save image" বাছুন।</div></div>`);
  app.querySelector('.back').onclick = () => history.back();
  const name = `voter-slip-${v.serial}.jpg`;
  const save = () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); };
  document.getElementById('save').onclick = save;
  document.getElementById('share').onclick = async () => {
    try { const f = new File([await (await fetch(url)).blob()], name, { type: 'image/jpeg' }); if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else save(); } catch (e) { if (e.name !== 'AbortError') save(); }
  };
}
addEventListener('popstate', e => { if (!C) return; if (e.state?.s === 'list' && res.list) results(); else form(); });
(async () => {
  try {
    C = filled(await api(`site?c=${encodeURIComponent(slug)}&k=${encodeURIComponent(pk)}`));
    const t = THEMES[C.theme] || THEMES[0]; document.documentElement.style.setProperty('--accent', t.accent); document.documentElement.style.setProperty('--disc', t.disc);
    document.title = `${C.name} | ভোটার স্লিপ`;
    const src = k => `/api/img?c=${encodeURIComponent(slug)}&t=${k}&v=${C.v}`;
    [photo, symbol] = await Promise.all([loadImg(src('photo')), loadImg(src('symbol'))]);
    if (photo) { const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d'); g.drawImage(photo, 0, 0, 24, 24); sq = g.getImageData(0, 0, 1, 1).data[3] > 40; }
    history.replaceState(null, ''); form(); fontsReady();
  } catch (e) { app.innerHTML = `<div class="top">ভোটার স্লিপ</div><div class="body"><div class="msg">${esc(e.message === 'no-db' ? 'সাইটটি এখনো চালু হয়নি।' : e.message)}</div></div>`; }
})();
