/* অ্যাডমিন: প্রার্থী ও স্লিপ, সার্চ লগ। app.js থেকে X (toast, esc, V, CAT…) আসে। */
import { skels, toBn as bn } from './phon.js';
import { THEMES, defaults, filled, drawCard, loadImg, fontsReady, wardText } from './card.js';
let X, ST = null, ERR = '', LOG = null, busy = false, logBusy = false;
const F = { c: '', u: '', days: '7' };
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const POST = { chairman: 'চেয়ারম্যান', member: 'মেম্বার (সাধারণ ওয়ার্ড)', reserved: 'সংরক্ষিত মহিলা মেম্বার' };
const HOW = { n: 'নিজের নাম', f: 'পিতা/স্বামীর নাম', d: 'জন্ম তারিখ', nf: 'নিজের ও পিতার নাম', nd: 'নাম ও জন্ম তারিখ', fd: 'পিতার নাম ও জন্ম তারিখ', nfd: 'তিনটিই' };
const site = (c, preview) => `${location.origin}/p/${c.slug}${preview ? '?k=' + c.pk : ''}`;

async function api(path, { method, body, raw } = {}) {
  const r = await fetch('/api/admin/' + path, { method: method || (body || raw ? 'POST' : 'GET'), headers: { authorization: 'Bearer ' + await X.token() }, body: raw ?? (body && JSON.stringify(body)) });
  const d = await r.json().catch(() => ({ error: 'no-db' })); if (!r.ok || d.error) throw new Error(d.error || 'সার্ভারে সমস্যা'); return d;
}
export async function loadSlip(x) {
  X = x; try { ST = await api('state'); ERR = ''; } catch (e) { ERR = e.message; }
}
const fail = e => X.toast('কাজটি হয়নি', e.message === 'no-db' ? 'Cloudflare-এ D1 ডাটাবেস যুক্ত করা বাকি।' : e.message, 'err');
const reload = async () => { await loadSlip(X); X.render(); };

/* CAT-এর এলাকাগুলো ইউনিয়ন ধরে */
function unions() {
  const m = new Map();
  for (const a of Object.values(X.CAT.areas || {})) {
    const id = X.hashId(['u', a.district, a.upazila, a.union].join('|'));
    if (!m.has(id)) m.set(id, { id, district: a.district, upazila: a.upazila, name: a.union, metas: [], count: 0, src: 0 });
    const u = m.get(id); u.metas.push(a); u.count += a.count || 0; u.src = Math.max(u.src, a.v || 0);
  }
  const L = [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'bn'));
  for (const u of L) { u.live = ST?.unions.find(s => s.id === u.id); u.stale = u.live && (u.live.updated !== u.src || u.live.count !== u.count); }
  return L;
}
const note = () => ERR === 'no-db'
  ? `<div class="panel"><h3>একটি ধাপ বাকি: ডাটাবেস যুক্ত করা</h3><p class="muted">Cloudflare → Storage & Databases → D1 → নতুন ডাটাবেস <b>voter-slip</b> তৈরি করুন। তারপর Workers & Pages → voter-list-search → Settings → Bindings → Add → D1 database, নাম দিন <b>DB</b>। এরপর একবার Retry deployment দিন।</p><button class="btn" id="slRe">আবার দেখুন</button></div>`
  : `<div class="panel"><div class="msg err">${X.esc(ERR)}</div><button class="btn" id="slRe" style="margin-top:10px">আবার চেষ্টা</button></div>`;

/* ================= ট্যাব: প্রার্থী ও স্লিপ ================= */
export function slipTab(x) {
  X = x; const esc = X.esc;
  if (ERR) return note();
  if (!ST) return '<div class="empty-side">লোড হচ্ছে…</div>';
  const U = unions();
  return `<div class="panel"><h3>১. ইউনিয়ন প্রস্তুত করুন</h3><p class="muted">যে ইউনিয়নের জন্য স্লিপ দেবেন, তার তালিকা একবার পাঠান। তালিকা বদলালে আবার পাঠাতে হবে। ভোটকেন্দ্র ও তারিখ এখানেই লিখবেন।</p>
    ${U.length ? U.map(u => `<div class="urow"><div class="who"><b>${esc(u.name)}</b> <span class="st ${u.stale ? 'pending' : u.live ? 'approved' : 'blocked'}">${u.stale ? 'তালিকা বদলেছে' : u.live ? 'প্রস্তুত' : 'পাঠানো হয়নি'}</span>
      <div class="s">${esc(u.upazila)}, ${esc(u.district)} · ${bn(u.count.toLocaleString('en-IN'))} জন${u.live ? ` · কেন্দ্র লেখা ${bn(centerDone(u.live))}/${bn(u.live.areas.length)} এলাকা · তারিখ: ${esc(bn(u.live.vote_date) || 'দেওয়া হয়নি')}` : ''}</div></div>
      <div class="acts"><button class="btn ${!u.live || u.stale ? 'primary' : ''}" data-upub="${u.id}">${u.live ? 'আবার পাঠান' : 'স্লিপের জন্য পাঠান'}</button>${u.live ? `<button class="btn" data-uinfo="${u.id}">কেন্দ্র ও তারিখ</button><button class="btn danger" data-udrop="${u.id}">সরান</button>` : ''}</div></div>`).join('') : '<div class="empty-side">আগে "তালিকা ও আপলোড" থেকে ভোটার তালিকা দিন।</div>'}</div>
   <div class="sec-h"><h3>২. প্রার্থী</h3><span class="muted">${bn(ST.candidates.length)} জন</span><span style="flex:1"></span><button class="btn primary" id="cNew" ${ST.unions.length ? '' : 'disabled'}>+ নতুন প্রার্থী</button></div>
   ${ST.candidates.length ? ST.candidates.map(c => { const u = ST.unions.find(y => y.id === c.u); return `<div class="urow">${c.imgs.includes('photo') ? `<img class="uphoto" src="/api/img?c=${c.slug}&t=photo&v=${c.updated}" alt="">` : '<div class="uphoto none">ছবি নেই</div>'}
      <div class="who"><b>${esc(c.name)}</b> <span class="st ${c.live ? 'approved' : 'blocked'}">${c.live ? 'সাইট চালু' : 'সাইট বন্ধ'}</span><div class="s">${esc(filled({ ...c, union: u?.name }).postline)} · ${esc(u?.name || '')} ইউনিয়ন${c.symbol ? ` · প্রতীক: ${esc(c.symbol)}` : ''}</div><div class="s" style="word-break:break-all">${esc(site(c))}</div></div>
      <div class="acts"><button class="btn ${c.live ? '' : 'primary'}" data-clive="${c.slug}">${c.live ? 'বন্ধ করুন' : 'চালু করুন'}</button><a class="btn" style="text-decoration:none;color:inherit" href="${site(c, !c.live)}" target="_blank" rel="noopener">দেখুন</a><button class="btn" data-ccopy="${c.slug}">লিংক কপি</button><button class="btn" data-cprint="${c.slug}">ছাপার স্লিপ</button><button class="btn" data-cedit="${c.slug}">সম্পাদনা</button><button class="btn danger" data-cdel="${c.slug}">মুছুন</button></div></div>`; }).join('') : '<div class="empty-side">এখনো কোনো প্রার্থী নেই</div>'}
   <p class="muted" style="margin-top:14px">প্রতীক বরাদ্দের আগে সাইট চালু করবেন না, আচরণবিধিতে তার আগে প্রচার নিষেধ।</p>`;
}
const centerDone = s => s.areas.filter(a => s.centers[a.code] || s.centers[a.code + '|পুরুষ'] || s.centers[a.code + '|মহিলা']).length;

export function bindSlip(x) {
  X = x;
  const on = (sel, fn) => $$(sel).forEach(b => b.onclick = () => Promise.resolve(fn(Object.values(b.dataset)[0], b)).catch(fail));
  const cand = s => ST.candidates.find(c => c.slug === s);
  on('#slRe', reload); on('#cNew', () => editor(null));
  on('[data-upub]', id => publish(unions().find(u => u.id === id)));
  on('[data-uinfo]', id => infoModal(ST.unions.find(u => u.id === id)));
  on('[data-udrop]', async id => { if (confirm('স্লিপ সাইট থেকে এই ইউনিয়নের তালিকা সরাবেন? মূল তালিকা থেকে যাবে।')) { await api('union?id=' + id, { method: 'DELETE' }); await reload(); } });
  on('[data-clive]', async s => { const c = cand(s); if (!c.live && !confirm(`${c.name} এর সাইট সবার জন্য চালু করবেন?\n\nপ্রতীক বরাদ্দ হয়ে গেছে কি না নিশ্চিত হয়ে নিন।`)) return; await api('live', { body: { slug: s, live: !c.live } }); await reload(); });
  on('[data-ccopy]', async s => { await navigator.clipboard.writeText(site(cand(s))); X.toast('লিংক কপি হয়েছে', site(cand(s)), 'ok'); });
  on('[data-cedit]', s => editor(cand(s))); on('[data-cprint]', s => printModal(cand(s)));
  on('[data-cdel]', async s => { if (confirm(`${cand(s).name} কে মুছবেন? সাইটটিও বন্ধ হয়ে যাবে।`)) { await api('candidate?slug=' + s, { method: 'DELETE' }); await reload(); } });
}

/* ---------- ইউনিয়নের সূচি বানিয়ে পাঠানো ---------- */
export function buildIndex(u, V) {
  const by = new Map(u.metas.map(m => [m.id, m])), B = new Map(); let n = 0;
  const put = (k, r) => { const a = B.get(k); a ? a.push(r) : B.set(k, [r]); };
  for (const v of V) {
    const m = by.get(v.fileId); if (!m) continue; n++;
    const w = String(m.ward), r = [v.name, v.father || v.husband, v.father ? 0 : 1, w, String(m.areaCode), m.gender, v.serial, v.voterNo, v.dob, v._n, v._f];
    for (const s of skels(v._n)) put(`n${s}${w}`, r);
    for (const s of skels(v._f)) put(`f${s}${w}`, r);
    const d = (v.dob || '').split('/'); if (d.length === 3) put('d' + d[2] + d[1], r);
  }
  return { n, B };
}
async function publish(u) {
  if (busy) return; busy = true;
  const t = X.toast(u.name + ' ইউনিয়ন', 'সূচি তৈরি হচ্ছে…', 'busy');
  try {
    await new Promise(r => setTimeout(r, 50));
    const { n, B } = buildIndex(u, X.V);
    if (n !== u.count) throw new Error('সব ভোটারের তথ্য লোড হয়নি। "সার্ভার থেকে আবার লোড" চেপে আবার চেষ্টা করুন।');
    const v = Date.now(), parts = [], enc = new TextEncoder(); let cur = [], size = 0;
    for (const [k, a] of B) { const s = JSON.stringify([k, a.length, JSON.stringify(a)]), z = enc.encode(s).length; if (cur.length && size + z > 1400000) { parts.push(cur); cur = []; size = 0; } cur.push(s); size += z; }
    if (cur.length) parts.push(cur);
    let done = 0, i = 0;
    await Promise.all([0, 1, 2].map(async () => { while (i < parts.length) { const p = '[' + parts[i++].join(',') + ']'; for (let k = 0; ; k++) { try { await api(`buckets?u=${u.id}&v=${v}`, { raw: p }); break; } catch (e) { if (k > 1) throw e; } } t.prog(++done / parts.length); t.sub(`${bn(done)}/${bn(parts.length)} অংশ পাঠানো হয়েছে`); } }));
    const areas = [...new Map(u.metas.map(m => [String(m.areaCode), { code: String(m.areaCode), name: m.areaName, ward: String(m.ward) }])).values()].sort((a, b) => a.ward - b.ward || a.code - b.code);
    await api('union', { body: { id: u.id, v, buckets: B.size, count: n, src: u.src, district: u.district, upazila: u.upazila, name: u.name, areas } });
    t.done(`${bn(n.toLocaleString('en-IN'))} জন ভোটার স্লিপ সাইটের জন্য প্রস্তুত`);
  } catch (e) { t.fail(e.message); } finally { busy = false; }
  await reload();
}

/* ---------- কেন্দ্র ও তারিখ ---------- */
function shell(title, sub, body, save) {
  $('#modal').innerHTML = `<div class="m-h"><div style="flex:1"><h2>${title}</h2><div style="color:var(--ink3);font-size:13px">${sub}</div></div><button class="btn icon" id="xBtn" aria-label="বন্ধ">✕</button></div><div class="m-b"><div class="form">${body}<div id="slMsg"></div></div></div><div class="m-f"><button class="btn" id="slNo">বাতিল</button><button class="btn primary" id="slOk">${save}</button></div>`;
  X.openModal(); $('#xBtn').onclick = $('#slNo').onclick = X.closeModal;
}
const onSave = fn => { const b = $('#slOk'); b.onclick = async () => { b.disabled = true; $('#slMsg').innerHTML = ''; try { await fn(); } catch (e) { $('#slMsg').innerHTML = `<div class="msg err">${X.esc(e.message)}</div>`; } b.disabled = false; }; };
function infoModal(u) {
  const esc = X.esc;
  shell(`${esc(u.name)}: কেন্দ্র ও তারিখ`, 'পুরুষ ও মহিলা একই কেন্দ্রে হলে দুই ঘরে একই নাম দিন', `<label>ভোটের তারিখ<input id="uiDate" value="${esc(u.vote_date)}" placeholder="যেমন: ২১ জানুয়ারি ২০২৭"></label>
    ${u.areas.map(a => `<div><div style="font-weight:700;font-size:14px;margin-bottom:4px">ওয়ার্ড ${bn(a.ward)} · ${esc(a.name)} (${bn(a.code)})</div><div class="row2">${['পুরুষ', 'মহিলা'].map(g => `<label>${g} কেন্দ্র<input data-ck="${esc(a.code + '|' + g)}" value="${esc(u.centers[a.code + '|' + g] || '')}"></label>`).join('')}</div></div>`).join('')}`, 'সংরক্ষণ');
  onSave(async () => { const centers = {}; $$('[data-ck]').forEach(i => { centers[i.dataset.ck] = i.value; }); await api('union-info', { body: { id: u.id, voteDate: $('#uiDate').value, centers } }); X.closeModal(); X.toast('সংরক্ষণ হয়েছে', u.name, 'ok'); await reload(); });
}

/* ---------- প্রার্থী যোগ/সম্পাদনা ---------- */
async function shrink(file, max) {
  const url = URL.createObjectURL(file), img = await loadImg(url); URL.revokeObjectURL(url);
  if (!img) throw new Error('ছবিটা খোলা যাচ্ছে না। JPG বা PNG দিন।');
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height).data; let clear = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
  let d = clear ? c.toDataURL('image/webp', .9) : c.toDataURL('image/jpeg', .88);
  if (d.length > 880000) { if (max < 400) throw new Error('ছবিটা অনেক বড়।'); return shrink(file, max * .7); }
  return d;
}
async function editor(c) {
  const esc = X.esc, isNew = !c; c ||= { slug: '', name: '', post: 'chairman', wards: [], u: ST.unions[0].id, headline: '', subline: '', postline: '', symbol: '', slogan: '', theme: ST.candidates.length % 4, live: 0, imgs: [] };
  const im = { photo: null, symbol: null }, up = {}; let theme = c.theme;
  shell(isNew ? 'নতুন প্রার্থী' : esc(c.name), 'ফাঁকা রাখলে হালকা রঙে যা দেখছেন সেটাই বসবে', `<div class="sl-ed"><div class="form">
    <div class="row2"><label>প্রার্থীর নাম<input id="eName" value="${esc(c.name)}"></label><label>সাইটের ঠিকানা (ইংরেজিতে)<input id="eSlug" value="${esc(c.slug)}" placeholder="যেমন: karim" autocapitalize="off" ${isNew ? '' : 'disabled'}><span class="hint" id="eUrl"></span></label></div>
    <div class="row2"><label>ইউনিয়ন<select id="eU">${ST.unions.map(u => `<option value="${u.id}" ${u.id === c.u ? 'selected' : ''}>${esc(u.name)}, ${esc(u.upazila)}</option>`).join('')}</select></label><label>পদ<select id="ePost">${Object.entries(POST).map(([k, v]) => `<option value="${k}" ${k === c.post ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <div id="eWards"></div>
    <label>উপরের হেডলাইন<input id="eHead" value="${esc(c.headline)}"></label><label>হেডলাইনের নিচের লাইন<input id="eSub" value="${esc(c.subline)}"></label><label>পদের বিস্তারিত (নামের উপরে)<input id="ePl" value="${esc(c.postline)}"></label>
    <div class="row2"><label>প্রতীকের নাম<input id="eSym" value="${esc(c.symbol)}"></label><label>ভোট চাওয়ার লেখা<input id="eSlo" value="${esc(c.slogan)}"></label></div>
    <div class="row2"><label>প্রার্থীর ছবি<input id="ePhoto" type="file" accept="image/*"><span class="hint">ব্যাকগ্রাউন্ড ছাড়া PNG দিলে সবচেয়ে সুন্দর হয়</span></label><label>প্রতীকের ছবি<input id="eSymI" type="file" accept="image/*"></label></div>
    <div><div style="font-size:13px;font-weight:700;margin-bottom:6px">কার্ডের রং</div><div style="display:flex;gap:10px">${THEMES.map((t, i) => `<button type="button" class="sl-sw" data-th="${i}" aria-label="${t.name}" style="background:${t.accent}"></button>`).join('')}</div></div>
    </div><canvas id="eCv" class="sl-cv" role="img" aria-label="কার্ডের প্রিভিউ"></canvas></div>`, 'সংরক্ষণ');
  const un = () => ST.unions.find(u => u.id === $('#eU').value);
  const sel = new Set(c.wards);
  const wards = () => { const p = $('#ePost').value, W = [...new Set(un().areas.map(a => a.ward))]; $('#eWards').innerHTML = p === 'chairman' ? '' : `<div style="font-size:13px;font-weight:700;margin-bottom:6px">${p === 'member' ? 'কোন ওয়ার্ডের মেম্বার' : 'কোন কোন ওয়ার্ড'}</div><div style="display:flex;flex-wrap:wrap;gap:8px 16px">${W.map(w => `<label style="flex-direction:row;align-items:center;gap:6px"><input type="${p === 'member' ? 'radio' : 'checkbox'}" name="eW" value="${esc(w)}" ${sel.has(w) ? 'checked' : ''} style="width:auto"> ওয়ার্ড ${bn(w)}</label>`).join('')}</div>`; };
  const get = () => ({ name: $('#eName').value.trim(), slug: $('#eSlug').value.trim().toLowerCase(), u: $('#eU').value, post: $('#ePost').value, wards: $$('[name=eW]:checked').map(i => i.value), headline: $('#eHead').value.trim(), subline: $('#eSub').value.trim(), postline: $('#ePl').value.trim(), symbol: $('#eSym').value.trim(), slogan: $('#eSlo').value.trim(), theme });
  const paint = () => {
    const cv = $('#eCv'); if (!cv) return; const g = { ...get(), union: un().name }, d = defaults(g), a = un().areas.find(x => !g.wards.length || g.wards.includes(x.ward)) || un().areas[0];
    for (const [id, k] of [['#eHead', 'headline'], ['#eSub', 'subline'], ['#ePl', 'postline'], ['#eSlo', 'slogan']]) $(id).placeholder = d[k] || 'ফাঁকা থাকবে';
    $('#eUrl').textContent = `${location.host}/p/${g.slug || '…'}`; $$('.sl-sw').forEach(b => b.classList.toggle('on', +b.dataset.th === theme));
    drawCard(cv, { ...g, name: g.name || 'প্রার্থীর নাম' }, { name: 'ভোটারের নাম', father: 'পিতার নাম', ward: a.ward, area: a.name, areaCode: a.code, serial: 247, voterNo: '000000000000', center: un().centers[a.code + '|পুরুষ'] || '', voteDate: un().vote_date }, im);
  };
  wards(); await fontsReady(); paint();
  $('#modal').oninput = e => { if (e.target.id === 'eU' || e.target.id === 'ePost') { sel.clear(); wards(); } if (e.target.type !== 'file') paint(); };
  $$('.sl-sw').forEach(b => b.onclick = () => { theme = +b.dataset.th; paint(); });
  for (const [id, k, max] of [['#ePhoto', 'photo', 900], ['#eSymI', 'symbol', 480]]) $(id).onchange = async e => { try { if (!e.target.files[0]) return; up[k] = await shrink(e.target.files[0], max); im[k] = await loadImg(up[k]); $('#slMsg').innerHTML = ''; paint(); } catch (x) { $('#slMsg').innerHTML = `<div class="msg err">${esc(x.message)}</div>`; } };
  onSave(async () => { await api('candidate', { body: { ...get(), live: c.live, isNew, images: up } }); $('#modal').oninput = null; X.closeModal(); X.toast('সংরক্ষণ হয়েছে', get().name, 'ok'); await reload(); });
  for (const k of c.imgs) loadImg(`/api/img?c=${c.slug}&t=${k}&v=${c.updated}`).then(i => { if (!up[k]) { im[k] = i; paint(); } });
}

/* ---------- ছাপার স্লিপ: সাদা-কালো, ৩.৯×২.৬ ইঞ্চি (সীমা ৫×৩), A4-এ ৮টি ---------- */
function printModal(c) {
  const esc = X.esc, u = ST.unions.find(y => y.id === c.u), A = u.areas.filter(a => !c.wards.length || c.wards.includes(a.ward));
  shell('ছাপার স্লিপ', `${esc(c.name)} · প্রতি A4 পাতায় ৮টি, সাদা-কালো`, `<label>ভোটার এলাকা<select id="prA">${A.map(a => `<option value="${esc(a.code)}">ওয়ার্ড ${bn(a.ward)} · ${esc(a.name)} (${bn(a.code)})</option>`).join('')}</select></label>
    <label>লিঙ্গ<select id="prG"><option value="">সবাই</option><option>পুরুষ</option><option>মহিলা</option></select></label>
    <label>ছাপাখানার নাম ও ঠিকানা<input id="prP" placeholder="আচরণবিধি অনুযায়ী লাগবে"></label><div class="row2"><label>ছাপার সংখ্যা<input id="prN"></label><label>ছাপার তারিখ<input id="prD"></label></div>
    <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="prC" style="width:auto"> প্রার্থীর নাম ও প্রতীক দিন</label><p class="muted" style="margin:0">স্লিপে প্রার্থীর নাম বা প্রতীক দেওয়া যাবে কি না, আগে রিটার্নিং অফিসারের কাছে জেনে নিন।</p>`, 'ছাপার পাতা খুলুন');
  onSave(async () => {
    const code = $('#prA').value, G = $('#prG').value, press = $('#prP').value.trim(), num = $('#prN').value.trim(), date = $('#prD').value.trim(), withC = $('#prC').checked;
    if (!press || !num || !date) throw new Error('ছাপাখানার নাম-ঠিকানা, সংখ্যা ও তারিখ দিন।');
    const by = new Map(unions().find(y => y.id === c.u)?.metas.filter(m => String(m.areaCode) === code && (!G || m.gender === G)).map(m => [m.id, m]) || []), L = X.V.filter(v => by.has(v.fileId));
    if (!L.length) throw new Error('এই বাছাইয়ে কোনো ভোটার নেই।');
    const f = filled({ ...c, union: u.name }), w = window.open('', '_blank'); if (!w) throw new Error('ব্রাউজারে popup চালু করুন।');
    const sym = c.imgs.includes('symbol') ? `<img src="${location.origin}/api/img?c=${c.slug}&t=symbol&v=${c.updated}" alt="">` : '';
    w.document.write(`<!DOCTYPE html><html lang="bn"><meta charset="utf-8"><title>ভোটার স্লিপ</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Bangla:wght@600;800&display=swap"><style>@page{size:A4;margin:.4in .2in}*{box-sizing:border-box}body{margin:0;font:600 13px/1.42 "Anek Bangla","Noto Sans Bengali",sans-serif;color:#000;display:grid;grid-template-columns:3.9in 3.9in;justify-content:center}
      .s{width:3.9in;height:2.6in;border:1px dashed #777;padding:.1in;display:flex;flex-direction:column;break-inside:avoid;overflow:hidden}.h{background:#000;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-weight:800;font-size:13px;padding:2px 8px;text-align:center}.m{flex:1;display:flex;gap:8px;padding-top:4px;min-height:0}.m>div:first-child{flex:1;min-width:0}b{font-size:18px;font-weight:800;line-height:1.25;display:block}.n{display:inline-block;border:2px solid #000;padding:0 8px;font-weight:800;font-size:16px;margin-top:4px}.c{width:1.05in;border-left:1px dashed #000;padding-left:6px;text-align:center;font-size:10.5px}.c img{width:.6in;height:.6in;object-fit:contain;filter:grayscale(1)}.c b{font-size:13px}.f{border-top:1px solid #000;font-size:9px;padding-top:2px}</style>
      ${L.map(v => { const m = by.get(v.fileId), k = `${m.areaCode}|${m.gender}`; return `<div class="s"><div class="h">${esc(f.headline)}${c.wards.length ? `, ${esc(wardText([m.ward]))} নং ওয়ার্ড` : ''}</div><div class="m"><div><b>${esc(v.name)}</b>${v.father ? 'পিতা' : 'স্বামী'}: ${esc(v.father || v.husband)}<br>ভোটার নম্বর: ${bn(v.voterNo)}<br>এলাকা: ${esc(m.areaName)} (${bn(m.areaCode)}), ওয়ার্ড ${bn(m.ward)}<br>কেন্দ্র: ${esc(u.centers[k] || '')}<br>তারিখ: ${esc(bn(u.vote_date))}<br><span class="n">ক্রমিক নং ${bn(v.serial)}</span></div>${withC ? `<div class="c">${sym}<b>${esc(c.symbol)}</b><b>${esc(c.name)}</b>${esc(f.postline)}</div>` : ''}</div><div class="f">মুদ্রণে: ${esc(press)} | সংখ্যা: ${esc(bn(num))} | তারিখ: ${esc(bn(date))}</div></div>`; }).join('')}`);
    w.document.close(); w.onload = () => w.document.fonts.ready.then(() => w.print()); X.closeModal();
  });
}

/* ================= ট্যাব: সার্চ লগ ================= */
async function loadLogs() { LOG = null; try { LOG = await api('logs?' + new URLSearchParams(F)); ERR = ''; } catch (e) { ERR = e.message; } }
export function logTab(x) {
  X = x; const esc = X.esc;
  if (ERR) return note();
  if (!ST || !LOG) { if (ST && !logBusy) { logBusy = true; loadLogs().finally(() => { logBusy = false; X.render(); }); } return '<div class="empty-side">লোড হচ্ছে…</div>'; }
  const cn = s => ST.candidates.find(c => c.slug === s)?.name || s, uname = i => ST.unions.find(u => u.id === i)?.name || '', num = n => bn(Number(n || 0).toLocaleString('en-IN'));
  const how = s => (s || '').split(',').filter(Boolean).map(k => HOW[k] || k).join(', ') || '—';
  const bars = (L, max) => L.map(([l, n, c]) => `<div class="sl-b"><div><span>${esc(l)}</span><b>${num(n)}</b></div><i><s style="width:${max ? n / max * 100 : 0}%;background:${c}"></s></i></div>`).join('') || '<p class="muted">এখনো কিছু নেই</p>';
  const T = LOG.total, opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  return `<div class="scope-row"><label class="sel"><span>প্রার্থী</span><select data-lf="c">${opt('', 'সব প্রার্থী', F.c)}${ST.candidates.map(c => opt(c.slug, c.name, F.c)).join('')}</select></label><label class="sel"><span>ইউনিয়ন</span><select data-lf="u">${opt('', 'সব ইউনিয়ন', F.u)}${ST.unions.map(u => opt(u.id, u.name, F.u)).join('')}</select></label><label class="sel"><span>সময়</span><select data-lf="days">${[['1', 'গত ২৪ ঘণ্টা'], ['7', 'গত ৭ দিন'], ['30', 'গত ৩০ দিন'], ['90', 'গত ৯০ দিন']].map(([v, l]) => opt(v, l, F.days)).join('')}</select></label><button class="btn" id="lgRe">রিফ্রেশ</button></div>
   <div class="stats" style="margin-top:14px">${[['ডিভাইস এসেছে', T.devices], ['মোট সার্চ', T.searches], ['স্লিপ দেখা হয়েছে', T.views], ['খুঁজে পাওয়া যায়নি', T.missed]].map(([l, n]) => `<div class="stat"><div class="n">${num(n)}</div><div class="l">${l}</div></div>`).join('')}</div>
   <div class="sl-2"><div class="panel"><h3>কোন প্রার্থীর সাইটে কত সার্চ</h3>${bars(LOG.byCand.map(r => [cn(r.c), r.searches, (THEMES[ST.candidates.find(c => c.slug === r.c)?.theme] || THEMES[0]).accent]), LOG.byCand[0]?.searches)}</div><div class="panel"><h3>কী দিয়ে সার্চ করছে</h3>${bars(LOG.byHow.map(r => [HOW[r.how] || r.how, r.n, 'var(--brand)']), LOG.byHow[0]?.n)}</div></div>
   <div class="panel"><h3>ডিভাইস অনুযায়ী</h3><p class="muted">ডিভাইসের নম্বর এলোমেলো। কোন ভোটার কোন প্রার্থীর সাইটে এসেছেন, তা রাখা হয় না। ৯০ দিন পরে লগ মুছে যায়।</p>
    ${LOG.devices.length ? `<div style="overflow-x:auto"><table class="sl-t"><thead><tr><th>ডিভাইস</th><th>প্রার্থীর সাইট</th><th>ইউনিয়ন</th><th>সার্চ</th><th>কী দিয়ে</th><th>স্লিপ দেখেছে</th><th>শেষ সময়</th></tr></thead><tbody>${LOG.devices.map(d => `<tr><td><b>ডিভাইস ${bn(d.id)}</b><br><small>${esc(d.ua)}</small></td><td>${esc(cn(d.c))}</td><td>${esc(uname(d.u))}</td><td>${num(d.searches)} বার</td><td>${esc(how(d.how))}</td><td>${d.views ? num(d.views) + ' বার' : 'না'}</td><td>${esc(new Date(d.last).toLocaleString('bn-BD', { dateStyle: 'short', timeStyle: 'short' }))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-side">এই সময়ে কেউ সার্চ করেনি</div>'}</div>`;
}
export function bindLog(x) {
  X = x; const again = () => { LOG = null; X.render(); };
  $('#slRe') && ($('#slRe').onclick = reload); $('#lgRe') && ($('#lgRe').onclick = again);
  $$('[data-lf]').forEach(s => s.onchange = () => { F[s.dataset.lf] = s.value; again(); });
}
