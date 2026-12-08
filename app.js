/* ভোটার তালিকা অনুসন্ধান — v2 (Firebase + অ্যাডমিন প্যানেল + PWA) */
import * as fb from './fb.js';

const D = window.VLDecoder;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const bn = D.toBn, en = D.toEn;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CFG = window.FIREBASE_CONFIG || {};
const LOGIN_DOMAIN = window.LOGIN_DOMAIN || 'voterlist.app';
const APP_TITLE = window.APP_TITLE || 'ভোটার তালিকা অনুসন্ধান';

/* ================= Firebase ================= */
let fapp, auth, db;
const configured = CFG.apiKey && !/PASTE|PROJECT_ID/.test(CFG.apiKey + CFG.projectId);
if (configured) { fapp = fb.initializeApp(CFG); auth = fb.getAuth(fapp); db = fb.getFirestore(fapp); }

/* ================= local cache (IndexedDB) ================= */
const LDB = 'voterListV2';
let idb;
function openIDB(){ return new Promise((res,rej)=>{ const r=indexedDB.open(LDB,1);
  r.onupgradeneeded=()=>{ const d=r.result; if(!d.objectStoreNames.contains('kv')) d.createObjectStore('kv',{keyPath:'k'}); if(!d.objectStoreNames.contains('chunks')) d.createObjectStore('chunks',{keyPath:'id'}); };
  r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
const idbReq = (store, mode, fn) => new Promise((res,rej)=>{ if(!idb) return res(undefined); const t=idb.transaction(store,mode); const r=fn(t.objectStore(store)); t.oncomplete=()=>res(r&&r.result); t.onerror=()=>rej(t.error); });
const kvGet = k => idbReq('kv','readonly',s=>s.get(k)).then(r=>r?.v);
const kvSet = (k,v) => idbReq('kv','readwrite',s=>s.put({k,v}));
const chGet = id => idbReq('chunks','readonly',s=>s.get(id));
const chPut = c => idbReq('chunks','readwrite',s=>s.put(c));
const chKeys = () => idbReq('chunks','readonly',s=>s.getAllKeys());
const chDel = ids => idbReq('chunks','readwrite',s=>{ ids.forEach(i=>s.delete(i)); });
const clearCache = () => Promise.all([idbReq('kv','readwrite',s=>s.clear()), idbReq('chunks','readwrite',s=>s.clear())]).catch(()=>{});

/* ================= state ================= */
const ME = { uid:'', email:'', login:'', name:'', isAdmin:false, status:'', wards:[], areas:[] };
let CAT = { areas:{} };           // catalog of all areas (meta only)
let FILES = [], V = [], byFile = new Map();
let USERS = [];                    // admin only
const S = { view:'home', atab:'files', q:'', field:'name', father:'', mother:'', occ:'', yFrom:'', yTo:'', gender:'', scope:null, page:1, openState:new Map(), famSel:0 };
let offline = !navigator.onLine;

const wardKeyOf = m => [m.district||'',m.upazila||'',m.union||'',m.ward||''].join('|');
const areaKeyOf = m => [m.district||'',m.upazila||'',m.union||'',m.areaCode||''].join('|');

/* ================= helpers ================= */
function hashId(str){ let h1=0x811c9dc5, h2=0x01000193^0x5bd1e995; for(let i=0;i<str.length;i++){ const c=str.charCodeAt(i); h1=Math.imul(h1^c,16777619)>>>0; h2=Math.imul(h2^c,2246822519)>>>0; h2=(h2<<13|h2>>>19)>>>0; } return 'a'+h1.toString(16).padStart(8,'0')+h2.toString(16).padStart(8,'0'); }
const toLoginEmail = id => { id = en(String(id||'')).trim().toLowerCase().replace(/\s+/g,''); return id.includes('@') ? id : (id + '@' + LOGIN_DOMAIN); };
const showLogin = email => String(email||'').endsWith('@'+LOGIN_DOMAIN) ? email.slice(0, -(LOGIN_DOMAIN.length+1)) : (email||'');
const fbErr = e => { const c = e?.code||''; return ({
  'auth/invalid-credential':'আইডি বা পাসওয়ার্ড ভুল।','auth/wrong-password':'পাসওয়ার্ড ভুল।','auth/user-not-found':'এই আইডিতে কোনো অ্যাকাউন্ট নেই।',
  'auth/invalid-email':'আইডি সঠিক নয়। শুধু ইংরেজি অক্ষর/সংখ্যা ব্যবহার করুন।','auth/email-already-in-use':'এই আইডি আগেই নেওয়া হয়েছে।',
  'auth/weak-password':'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।','auth/too-many-requests':'অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করুন।',
  'auth/network-request-failed':'ইন্টারনেট সংযোগ নেই।','auth/requires-recent-login':'নিরাপত্তার জন্য আবার লগইন করে চেষ্টা করুন।',
  'permission-denied':'অনুমতি নেই (Firestore rules ঠিক আছে কিনা দেখুন)।','unavailable':'সার্ভারে পৌঁছানো যাচ্ছে না (ইন্টারনেট দেখুন)।'
}[c]) || (e?.message || 'কিছু একটা সমস্যা হয়েছে'); };

/* ================= phonetic search (unchanged core) ================= */
const TITLES=/(^|\s)(মোঃ|মোহাঃ|মোছাঃ|মোসাঃ|মোসাম্মৎ|মোছাম্মৎ|মোসাম্মাত|মোছাম্মাৎ|মোহাম্মদ|মোহাম্মাদ|মুহাম্মদ|মৃত|মরহুম|মরহুমা|হাজী|আলহাজ্ব|ডাঃ|মিসেস|শ্রী|শ্রীমতি|মো\.|মোছা\.)(?=\s|$)/g;
const FEM_SUFFIX=/(খাতুন|খাতুল|বেগম|নেছা|নেসা|বিবি|খানম|বানু|ভানু)/g;
function core(s){return (s||'').replace(TITLES,' ').replace(/\s+/g,' ').trim();}
function ph(s){
  s=core(s).normalize('NFC');
  s=s.replace(/য়|য়/g,'\u0001').replace(/ড়|ঢ়|ড়|ঢ়/g,'র');
  s=s.replace(/[ঁ়ঃ‌‍]/g,'').replace(/্য/g,'').replace(/র্/g,'র');
  s=s.replace(/ক্ষ/g,'খ').replace(/জ্ঞ/g,'গ');
  s=s.replace(/্/g,'');
  const m={'ী':'ি','ূ':'ু','ঈ':'ই','ঊ':'উ','ণ':'ন','ড়':'র','ঢ়':'র','য':'জ','শ':'স','ষ':'স','ছ':'স','ৎ':'ত','ঘ':'গ','ঝ':'জ','ঢ':'ড','ধ':'দ','ভ':'ব','ফ':'প','ঠ':'ট','থ':'ত','খ':'ক','ঋ':'রি','ঐ':'ওই','ঔ':'ওউ'};
  s=s.replace(/./g,c=>m[c]??c);
  s=s.replace(/\u0001/g,'য').replace(/(.)\1+/g,'$1');
  return s.replace(/[^ঀ-৿0-9\s]/g,'').replace(/\s+/g,' ').trim();
}
function lev(a,b,max){ if(a===b) return 0; const la=a.length, lb=b.length; if(Math.abs(la-lb)>max) return max+1;
  let prev=new Array(lb+1); for(let j=0;j<=lb;j++) prev[j]=j;
  for(let i=1;i<=la;i++){ const cur=[i]; let best=i; const ca=a.charCodeAt(i-1);
    for(let j=1;j<=lb;j++){ const v=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(ca===b.charCodeAt(j-1)?0:1)); cur.push(v); if(v<best) best=v; }
    if(best>max) return max+1; prev=cur; }
  return prev[lb]; }
function sim(qp,tp){
  if(!qp||!tp) return 0;
  if(tp===qp) return 1;
  if(tp.includes(qp)) return .93;
  const qt=qp.split(' '), tt=tp.split(' ');
  let sum=0;
  for(const q of qt){ let best=0;
    for(const t of tt){ if(t===q){best=1;break;}
      if(t.startsWith(q)&&q.length>=2){best=Math.max(best,.9);continue;}
      const mx=q.length<=3?1:(q.length<=6?2:3); const d=lev(q,t,mx);
      if(d<=mx) best=Math.max(best,1-d/Math.max(q.length,t.length)*1.1);
    }
    sum+=best; }
  return Math.max(0,sum/qt.length);
}
// symmetric version for comparing two stored names (both directions must agree)
const sim2 = (a,b) => Math.min(sim(a,b), sim(b,a));
function prep(v){
  v._n=ph(v.name); v._fo=ph(v.father); v._h=ph(v.husband); v._f=v._fo||v._h; v._m=ph(v.mother);
  v._mc=ph((v.mother||'').replace(FEM_SUFFIX,' '))||v._m; v._nc=ph((v.name||'').replace(FEM_SUFFIX,' '))||v._n;
  v._raw=(v.name+' '+v.father+' '+v.husband+' '+v.mother+' '+v.address+' '+v.occupation).toLowerCase(); v._y=+(v.dob||'').slice(-4)||0; return v; }

/* ================= data sync from Firestore ================= */
const REC_KEYS=['serial','name','voterNo','father','mother','husband','occupation','dob','address'];
const packRecs = recs => recs.map(r=>REC_KEYS.map(k=>r[k]??''));
const unpack = (arr, fileId) => arr.map(a=>{ const r={}; REC_KEYS.forEach((k,i)=>r[k]=a[i]); r.serial=+r.serial||0; r.id=r.voterNo?('v'+r.voterNo):(fileId+'#'+r.serial); r.fileId=fileId; return r; });

function allowedMetas(){
  const all = Object.values(CAT.areas||{}).filter(Boolean);
  if (ME.isAdmin) return all;
  const W=new Set(ME.wards), A=new Set(ME.areas);
  return all.filter(m=>W.has(m.wardKey)||A.has(m.areaKey));
}
async function pool(items, n, fn){ let i=0; await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{ while(i<items.length){ const k=i++; await fn(items[k],k); } })); }

async function syncData(){
  const t = toast('তথ্য লোড হচ্ছে…','','busy');
  try{
    let cat=null;
    try{ const s=await fb.getDoc(fb.doc(db,'meta','catalog')); cat=s.exists()?s.data():{areas:{}}; await kvSet('catalog',cat); offline=false; }
    catch(e){ cat=await kvGet('catalog'); if(!cat) throw e; offline=true; }
    CAT = cat || {areas:{}}; CAT.areas ||= {};
    const metas = allowedMetas();
    const jobs=[]; for(const m of metas) for(let n=0;n<(m.chunks||0);n++) jobs.push([m,n]);
    const want=new Set(jobs.map(([m,n])=>m.id+'_'+n));
    const byArea=new Map(); let done=0, failed=0;
    await pool(jobs, 6, async([m,n])=>{
      const id=m.id+'_'+n; let c=await chGet(id);
      if(!c || c.v!==m.v){
        if(!offline){ try{ const s=await fb.getDoc(fb.doc(db,'chunks',id)); if(s.exists()){ c={id,v:m.v,areaId:m.id,d:s.data().d}; await chPut(c); } }catch(e){ console.warn(id,e); if(!c) failed++; } }
      }
      if(c){ try{ (byArea.get(m.id)||byArea.set(m.id,[]).get(m.id)).push(...unpack(JSON.parse(c.d),m.id)); }catch(e){ failed++; } }
      done++; t.prog(done/jobs.length);
    });
    const stale=(await chKeys()||[]).filter(k=>!want.has(k)); if(stale.length) await chDel(stale);
    FILES = metas.sort((a,b)=>(a.district+a.upazila+a.union+String(a.ward).padStart(3,'0')+a.areaName+a.gender).localeCompare(b.district+b.upazila+b.union+String(b.ward).padStart(3,'0')+b.areaName+b.gender,'bn'));
    byFile = new Map(FILES.map(f=>[f.id,f]));
    V = []; for(const f of FILES){ const arr=byArea.get(f.id)||[]; arr.sort((a,b)=>a.serial-b.serial); for(const v of arr) V.push(prep(v)); }
    t.done(`${bn(V.length.toLocaleString('en-IN'))} জন ভোটার · ${bn(FILES.length)}টি তালিকা${offline?' · অফলাইন কপি':''}${failed?` · ${bn(failed)}টি অংশ লোড হয়নি`:''}`,'তথ্য প্রস্তুত');
  }catch(e){ console.error(e); t.fail('তথ্য লোড করা যায়নি: '+fbErr(e)); }
  netBadge();
}

/* ================= PDF reading (admin) ================= */
let pdfjs=null;
async function getPdfjs(){
  if(pdfjs) return pdfjs;
  pdfjs = await import(new URL('lib/pdf.min.mjs', location.href).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.mjs', location.href).href;
  return pdfjs;
}
async function readPdf(file,onProg){
  const lib=await getPdfjs();
  const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),verbosity:0}).promise;
  const lines=[];
  for(let p=1;p<=doc.numPages;p++){
    const tc=await (await doc.getPage(p)).getTextContent();
    let line='',lastY=null;
    for(const it of tc.items){const y=it.transform[5];
      if(lastY!==null&&Math.abs(y-lastY)>2){lines.push(D.decode(line));line='';}
      line+=it.str; if(it.hasEOL){lines.push(D.decode(line));line='';lastY=null;continue;} lastY=y;}
    lines.push(D.decode(line));
    onProg&&onProg(p/doc.numPages);
  }
  return D.parse(lines);
}
const HDR=['division','district','upazila','union','ward','postOffice','postCode','areaName','areaCode','gender','publishDate','totalVoters'];
const enc = new TextEncoder();
function chunkify(recs){ const packed=packRecs(recs); const out=[]; let cur=[], size=2;
  for(const r of packed){ const s=enc.encode(JSON.stringify(r)).length+1; if(cur.length && size+s>600000){ out.push(JSON.stringify(cur)); cur=[]; size=2; } cur.push(r); size+=s; }
  if(cur.length) out.push(JSON.stringify(cur)); return out; }

async function writeArea(h, records, fileName){
  const legacy=[h.district||'',h.upazila||'',h.union||'',h.ward||'',h.areaCode||'x',h.gender||'x'].join('|');   // একই এলাকা+লিঙ্গ = একই তালিকা, নতুন ফাইল দিলে পুরনোটা বদলে যায়
  const id=hashId(legacy);
  const prev=CAT.areas[id];
  const chunks=chunkify(records);
  const meta={id, fileName:fileName||'', count:records.length, chunks:chunks.length, v:Date.now(), addedAt:prev?.addedAt||Date.now()};
  for(const k of HDR) meta[k]=String(h[k]??'');
  meta.wardKey=wardKeyOf(meta); meta.areaKey=areaKeyOf(meta);
  const b=fb.writeBatch(db);
  chunks.forEach((d,n)=>b.set(fb.doc(db,'chunks',id+'_'+n),{areaId:id,n,wardKey:meta.wardKey,areaKey:meta.areaKey,d}));
  if(prev) for(let n=chunks.length;n<(prev.chunks||0);n++) b.delete(fb.doc(db,'chunks',id+'_'+n));
  b.set(fb.doc(db,'meta','catalog'),{areas:{[id]:meta},updatedAt:Date.now()},{merge:true});
  await b.commit();
  CAT.areas[id]=meta;
  return {meta, existed:!!prev};
}
async function deleteArea(id){
  const m=CAT.areas[id]; if(!m) return;
  const b=fb.writeBatch(db);
  for(let n=0;n<(m.chunks||0);n++) b.delete(fb.doc(db,'chunks',id+'_'+n));
  b.update(fb.doc(db,'meta','catalog'),{['areas.'+id]:fb.deleteField(),updatedAt:Date.now()});
  await b.commit(); delete CAT.areas[id];
}
let JSZipLib=null;
function loadJSZip(){ if(JSZipLib) return Promise.resolve(JSZipLib); return new Promise((res,rej)=>{ const sc=document.createElement('script'); sc.src='https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; sc.onload=()=>res(JSZipLib=window.JSZip); sc.onerror=()=>rej(new Error('ZIP খোলার লাইব্রেরি লোড হয়নি (ইন্টারনেট দেখুন)')); document.head.appendChild(sc); }); }
async function expandFiles(list){
  const out=[]; let zips=0;
  for(const f of list){
    if(/\.zip$/i.test(f.name)||/zip/.test(f.type)){
      zips++; const t=toast(f.name,'ZIP খোলা হচ্ছে…','busy');
      try{ const Z=await loadJSZip(); const z=await Z.loadAsync(await f.arrayBuffer()); let n=0;
        for(const e of Object.values(z.files)){ if(e.dir||!/\.pdf$/i.test(e.name)||/(^|\/)(__MACOSX|\.)/.test(e.name)) continue;
          out.push(new File([await e.async('uint8array')], e.name.split('/').pop(), {type:'application/pdf'})); n++; }
        t.done(`${bn(n)}টি পিডিএফ পাওয়া গেছে`,'ZIP খোলা হয়েছে');
      }catch(e){ t.fail(e.message||'ZIP খোলা যায়নি'); }
    } else if(/\.pdf$/i.test(f.name)||f.type==='application/pdf') out.push(f);
  }
  return {files:out, zips};
}
async function ingest(fileList){
  if(!ME.isAdmin) return;
  const {files,zips}=await expandFiles([...fileList]);
  if(!files.length){toast('পিডিএফ বা ZIP ফাইল দিন','নির্বাচন কমিশনের ভোটার তালিকার পিডিএফ, অথবা অনেকগুলো পিডিএফসহ একটা ZIP দিন।','err');return;}
  let added=0, replaced=0; const done=new Set(), unions=new Set(), failed=[];
  const sum = files.length>1 ? toast(`মোট ${bn(files.length)}টি ফাইল`,'শুরু হচ্ছে…','busy') : null;
  for(let i=0;i<files.length;i++){
    const f=files[i];
    const t= files.length>3 ? null : toast(f.name,'পড়া হচ্ছে…','busy');
    try{
      const res=await readPdf(f,p=>t&&t.prog(p*.8));
      if(!res.records.length) throw new Error('এই ফাইলে কোনো ভোটারের তথ্য পাওয়া যায়নি (হয়তো স্ক্যান করা ছবি)।');
      t&&t.sub('সার্ভারে সংরক্ষণ হচ্ছে…');
      const {meta,existed}=await writeArea(res.header,res.records,f.name);
      added++; if(existed) replaced++; done.add(meta.id); unions.add(meta.district+'|'+meta.upazila+'|'+meta.union);
      t&&t.done(`${bn(meta.count)} জন ভোটার · ${esc(meta.areaName)} (${bn(meta.areaCode)}) · ওয়ার্ড ${bn(meta.ward)}${existed?' · পুরনো তালিকা বদলে নতুনটা বসেছে':''}`);
    }catch(e){ console.error(e); failed.push(f.name); t&&t.fail(e.code?fbErr(e):(e.message||'ফাইলটি পড়া যায়নি')); }
    if(sum){ sum.prog((i+1)/files.length); sum.sub(`${bn(i+1)}/${bn(files.length)} · নতুন ${bn(added-replaced)} · হালনাগাদ ${bn(replaced)}${failed.length?` · ব্যর্থ ${bn(failed.length)}`:''}`); }
  }
  if(sum) sum.done(`নতুন ${bn(added-replaced)}টি · পুরনোর জায়গায় নতুন ${bn(replaced)}টি${failed.length?` · পড়া যায়নি ${bn(failed.length)}টি: ${esc(failed.slice(0,3).join(', '))}${failed.length>3?'…':''}`:''}`,'আপলোড শেষ');
  // ZIP দিয়ে পুরো সেট দিলে: একই ইউনিয়নের যে তালিকাগুলো নতুন ZIP-এ নেই, সেগুলো মুছে ফেলার সুযোগ
  if(zips && added && !failed.length){
    const missing=Object.values(CAT.areas).filter(m=>unions.has(m.district+'|'+m.upazila+'|'+m.union)&&!done.has(m.id));
    if(missing.length && confirm(`নতুন ZIP-এ নেই এমন ${missing.length}টি পুরনো তালিকা সার্ভারে আছে (একই ইউনিয়নের):\n\n${missing.slice(0,12).map(m=>'• '+m.areaName+' ('+m.areaCode+') '+m.gender).join('\n')}${missing.length>12?'\n…':''}\n\nএগুলো মুছে ফেলবেন? (না চাপলে থেকে যাবে)`)){
      for(const m of missing){ try{ await deleteArea(m.id); }catch(e){ console.error(e); } }
      toast('পুরনো তালিকা মুছে ফেলা হয়েছে',`${bn(missing.length)}টি`,'ok');
    }
  }
  if(added){ await syncData(); renderSide(); render(); }
}

/* ================= toasts ================= */
function toast(title,sub,kind){
  const el=document.createElement('div'); el.className='toast';
  el.innerHTML=`<div class="tt">${kind==='busy'?'<span class="spin"></span>':kind==='err'?'<span class="err">✕</span>':'<span class="ok">✓</span>'}<span>${esc(title)}</span></div><div class="ts">${esc(sub)}</div>${kind==='busy'?'<div class="bar"><i></i></div>':''}`;
  $('#toasts').appendChild(el);
  const close=(ms)=>setTimeout(()=>{el.classList.add('out');setTimeout(()=>el.remove(),300)},ms);
  if(kind!=='busy') close(4000);
  return {prog:p=>{const i=el.querySelector('.bar i'); if(i) i.style.width=Math.round(p*100)+'%';},
    sub:m=>{el.querySelector('.ts').textContent=m;},
    done:(msg,title)=>{el.querySelector('.tt').firstElementChild.outerHTML='<span class="ok">✓</span>'; if(title) el.querySelector('.tt').lastElementChild.textContent=title; el.querySelector('.ts').innerHTML=msg; const i=el.querySelector('.bar i'); if(i) i.style.width='100%'; close(4500);},
    fail:(msg)=>{el.querySelector('.tt').firstElementChild.outerHTML='<span class="err">✕</span>'; el.querySelector('.ts').textContent=msg; el.querySelector('.bar')?.remove(); close(9000);}};
}

/* ================= sidebar tree (collapse fixed) ================= */
function tree(){
  const t={};
  for(const f of FILES){
    const k1=f.district||'অজানা জেলা', k2=f.upazila||'—', k3=f.union||'—', k4=f.ward||'—', k5=(f.areaCode||'')+'|'+(f.areaName||'');
    ((((t[k1]??={})[k2]??={})[k3]??={})[k4]??={});
    (t[k1][k2][k3][k4][k5]??=[]).push(f);
  }
  return t;
}
const chev='<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 6 6 6-6 6"/></svg>';
function inScope(v,sc){ if(!sc) return true; const f=byFile.get(v.fileId); if(!f) return false;
  for(const k of ['district','upazila','union','ward','areaCode']) if(sc[k]!==undefined && String(f[k]||'')!==String(sc[k])) return false; return true; }
function scopeKey(sc){return sc?JSON.stringify(sc):'';}
const LV=['district','upazila','union','ward','areaCode'];
function subScope(sc,depth){ const o={}; for(let i=0;i<depth;i++){ const k=LV[i]; if(sc[k]===undefined) break; o[k]=sc[k]; } return o; }
function openPath(sc){ if(!sc) return; for(let d=1; d<=4; d++){ if(sc[LV[d-1]]===undefined) break; if(d<Object.keys(sc).length) S.openState.set(scopeKey(subScope(sc,d)),true); } }
function isOpen(key,lvl){ return S.openState.has(key) ? S.openState.get(key) : (lvl!=='ward'); }
function renderSide(){
  const el=$('#side');
  if(!FILES.length){el.innerHTML='<div class="side-h">এলাকা</div><div class="empty-side">'+(ME.isAdmin?'এখনো কোনো তালিকা নেই।<br>অ্যাডমিন প্যানেল থেকে পিডিএফ আপলোড করুন।':'আপনার জন্য এখনো কোনো এলাকা বরাদ্দ নেই।')+'</div>';return;}
  const t=tree(); const cnt=new Map(); for(const v of V) cnt.set(v.fileId,(cnt.get(v.fileId)||0)+1);
  const sumFiles=fs=>fs.reduce((a,f)=>a+(cnt.get(f.id)||0),0);
  const flat=o=>Array.isArray(o)?o.flatMap(x=>(x&&x.id&&x.areaCode!==undefined)?[x]:flat(x)):Object.values(o).flatMap(flat);
  const cur=scopeKey(S.scope);
  let h=`<div class="side-h"><span>এলাকা অনুযায়ী</span></div>
   <div class="tree-item ${!S.scope&&S.view!=='admin'?'active':''}" data-scope=""><span class="chev-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px"><path d="M3 12 12 3l9 9M5 10v10h14V10"/></svg></span><span class="lbl">সব এলাকা</span><span class="cnt">${bn(V.length)}</span></div>`;
  const node=(label,sc,children,lvl,sub)=>{
    const key=scopeKey(sc), open=isOpen(key,lvl);
    return `<div class="tree-item lvl-${lvl} has ${open?'open':''} ${cur===key?'active':''}" data-scope='${esc(key)}' data-lvl="${lvl}"><span class="chev-btn" data-tog="1" title="খুলুন / বন্ধ করুন">${chev}</span><span class="lbl">${label}${sub?`<span class="area-sub">${sub}</span>`:''}</span><span class="cnt">${bn(sumFiles(flat(children||[])))}</span></div>`+
      (open?`<div class="tree-children">${children.__html||''}</div>`:'');
  };
  for(const [d,ups] of Object.entries(t)){
    let hu='';
    for(const [u,uns] of Object.entries(ups)){
      let hn='';
      for(const [un,wards] of Object.entries(uns)){
        let hw='';
        for(const [w,areas] of Object.entries(wards).sort((a,b)=>(+a[0]||0)-(+b[0]||0))){
          let ha='';
          for(const [ak,fs] of Object.entries(areas)){
            const [code,name]=ak.split('|'); const genders=[...new Set(fs.map(f=>f.gender).filter(Boolean))].join(' + ');
            const sc={district:d,upazila:u,union:un,ward:w,areaCode:code};
            ha+=`<div class="tree-item lvl-area ${cur===scopeKey(sc)?'active':''}" data-scope='${esc(scopeKey(sc))}'><span style="width:14px;flex:none"></span><span class="lbl">${esc(name)}<span class="area-sub">কোড ${bn(code)}${genders?' · '+esc(genders):''}</span></span><span class="cnt">${bn(sumFiles(fs))}</span></div>`;
          }
          hw+=node('ওয়ার্ড '+bn(w),{district:d,upazila:u,union:un,ward:w},Object.assign(Object.values(areas),{__html:ha}),'ward');
        }
        hn+=node(esc(un),{district:d,upazila:u,union:un},Object.assign(Object.values(wards),{__html:hw}),'union','ইউনিয়ন/পৌরসভা');
      }
      hu+=node(esc(u),{district:d,upazila:u},Object.assign(Object.values(uns),{__html:hn}),'upz','উপজেলা');
    }
    h+=node(esc(d),{district:d},Object.assign(Object.values(ups),{__html:hu}),'dist','জেলা');
  }
  el.innerHTML=h;
}
$('#side').addEventListener('click',e=>{
  const it=e.target.closest('.tree-item'); if(!it) return;
  const key=it.dataset.scope, lvl=it.dataset.lvl;
  if(e.target.closest('[data-tog]')){ S.openState.set(key,!isOpen(key,lvl)); renderSide(); return; }  // only expand / collapse
  if(it.classList.contains('has')){
    if(scopeKey(S.scope)===key && S.view!=='admin') S.openState.set(key,!isOpen(key,lvl));   // second click on selected = toggle
    else S.openState.set(key,true);
  }
  S.scope=key?JSON.parse(key):null; S.page=1; S.famSel=0;
  S.view = (S.q||hasFilters()) ? 'search' : (S.scope?'area':'home');
  renderSide(); render(); closeSide();
});
function closeSide(){ $('#side').classList.remove('open'); $('#scrim').classList.remove('show'); }

/* ================= search ================= */
function hasFilters(){return !!(S.father||S.mother||S.occ||S.yFrom||S.yTo||S.gender);}
function runSearch(){
  const q=S.q.trim();
  const qp=ph(q), fp=ph(S.father), mp=ph(S.mother), qDigits=en(q).replace(/\D/g,'');
  const isNum=qDigits.length>=4 && qDigits.length===en(q).replace(/[\s\-]/g,'').length;
  const yF=+en(S.yFrom)||0, yT=+en(S.yTo)||0, occ=S.occ.trim();
  const out=[];
  for(const v of V){
    if(!inScope(v,S.scope)) continue;
    if(S.gender){const f=byFile.get(v.fileId); if(!f||f.gender!==S.gender) continue;}
    if(yF&&v._y<yF) continue; if(yT&&v._y>yT) continue;
    if(occ&&!v.occupation.includes(occ)) continue;
    let s=1, parts=0;
    if(fp){const x=sim(fp,v._f); if(x<.6) continue; s*=x; parts++;}
    if(mp){const x=sim(mp,v._m); if(x<.6) continue; s*=x; parts++;}
    if(q){
      let x=0;
      if(isNum){ x=v.voterNo.includes(qDigits)?1:0; }
      else if(S.field==='name') x=sim(qp,v._n);
      else if(S.field==='father') x=sim(qp,v._f);
      else if(S.field==='mother') x=sim(qp,v._m);
      else if(S.field==='address') x=v._raw.includes(q.toLowerCase())?1:(sim(qp,ph(v.address))>.85?.86:0);
      else x=Math.max(sim(qp,v._n),sim(qp,v._f)*.97,sim(qp,v._m)*.95, v._raw.includes(q.toLowerCase())?.95:0);
      if(x<.6) continue; s*=x; parts++;
    }
    out.push([s,v]);
  }
  out.sort((a,b)=>b[0]-a[0]||a[1].serial-b[1].serial);
  return out;
}

/* ================= family / relatives (father + mother match, both genders) ================= */
const genderOf = v => byFile.get(v.fileId)?.gender || '';
function famOf(v){
  const f=byFile.get(v.fileId)||{}, vg=f.gender, out=[], seen=new Set([v.id]);
  for(const x of V){
    if(seen.has(x.id)) continue;
    const fx=byFile.get(x.fileId); if(!fx||fx.union!==f.union||fx.upazila!==f.upazila) continue;
    let rel='', sc=0;
    // ভাই / বোন — পিতা ও মাতা দুজনের নামই কাছাকাছি হতে হবে
    if(v._fo&&x._fo&&v._mc&&x._mc){ const a=sim2(v._fo,x._fo); if(a>=.86){ const b=sim2(v._mc,x._mc); if(b>=.84){ rel=fx.gender==='মহিলা'?'বোন':fx.gender==='পুরুষ'?'ভাই':'ভাই/বোন'; sc=(a+b)/2; } } }
    // পিতা/মাতা/সন্তান/স্বামী-স্ত্রী — একই গ্রাম (ভোটার এলাকা) ও বয়সের পার্থক্য মিলতে হবে
    if(!rel && fx.areaCode===f.areaCode){
      const gap = (v._y&&x._y) ? v._y-x._y : null;          // + means x is older
      const older = gap===null || (gap>=15&&gap<=60), younger = gap===null || (-gap>=15&&-gap<=60);
      let s;
      if(fx.gender==='পুরুষ' && v._fo && older && (s=sim2(v._fo,x._n))>=.9){ rel='সম্ভাব্য পিতা'; sc=s; }
      else if(fx.gender==='মহিলা' && v._mc && older && (s=sim2(v._mc,x._nc))>=.9 && (!x._h||!v._fo||sim2(x._h,v._fo)>=.8)){ rel='সম্ভাব্য মাতা'; sc=x._h&&v._fo?s:s*.97; }
      else if(vg==='পুরুষ' && x._fo && younger && (s=sim2(x._fo,v._n))>=.9){ rel=fx.gender==='মহিলা'?'সম্ভাব্য কন্যা':'সম্ভাব্য পুত্র'; sc=s; }
      else if(vg==='মহিলা' && x._mc && younger && (s=sim2(x._mc,v._nc))>=.9 && (!v._h||!x._fo||sim2(v._h,x._fo)>=.8)){ rel=fx.gender==='মহিলা'?'সম্ভাব্য কন্যা':'সম্ভাব্য পুত্র'; sc=s; }
      else if(vg==='পুরুষ' && fx.gender==='মহিলা' && x._h && (s=sim2(x._h,v._n))>=.9){ rel='সম্ভাব্য স্ত্রী'; sc=s; }
      else if(vg==='মহিলা' && fx.gender==='পুরুষ' && v._h && (s=sim2(v._h,x._n))>=.9){ rel='সম্ভাব্য স্বামী'; sc=s; }
    }
    if(rel){ seen.add(x.id); out.push({rel,x,sc,g:fx.gender}); }
  }
  const order={'ভাই':0,'বোন':0,'ভাই/বোন':0,'সম্ভাব্য পিতা':1,'সম্ভাব্য মাতা':1,'সম্ভাব্য স্বামী':2,'সম্ভাব্য স্ত্রী':2,'সম্ভাব্য পুত্র':3,'সম্ভাব্য কন্যা':3};
  out.sort((a,b)=>(order[a.rel]??9)-(order[b.rel]??9)||b.sc-a.sc);
  // একই নামের অনেক লোক থাকলে পিতা/মাতা/স্বামী-স্ত্রী অনুমান দুর্বল — প্রতি ধরনে সেরা ৩টিই রাখা হয়
  const per={}; return out.filter(r=>{ if(order[r.rel]===0||order[r.rel]===3) return true; per[r.rel]=(per[r.rel]||0)+1; return per[r.rel]<=3; }).slice(0,40);
}
function famRow({rel,x,sc}){
  const fx=byFile.get(x.fileId)||{};
  return `<div class="fam-row" data-id="${esc(x.id)}"><span class="serial">${bn(String(x.serial).padStart(3,'0'))}</span><div class="who"><b>${esc(x.name)}</b><div>পিতা: ${esc(x.father||'—')}${x.husband?' · স্বামী: '+esc(x.husband):''} · মাতা: ${esc(x.mother)}</div><div>জন্ম ${bn(x.dob)} · ${esc(fx.areaName||'')} · ওয়ার্ড ${bn(fx.ward||'')}</div></div><span class="rel">${rel}<br><small style="color:var(--ink3);font-weight:600">${bn(Math.round(sc*100))}%</small></span></div>`;
}
function famColumns(list){
  const m=list.filter(r=>r.g==='পুরুষ'), f=list.filter(r=>r.g==='মহিলা'), o=list.filter(r=>r.g!=='পুরুষ'&&r.g!=='মহিলা');
  return `<div class="fam-cols">
    <div class="fam-col"><h5><span class="dot m"></span>পুরুষ (${bn(m.length)})</h5>${m.length?m.map(famRow).join(''):'<div class="none">পাওয়া যায়নি</div>'}</div>
    <div class="fam-col"><h5><span class="dot f"></span>মহিলা (${bn(f.length)})</h5>${f.length?f.map(famRow).join(''):'<div class="none">পাওয়া যায়নি</div>'}</div>
   </div>${o.length?`<div class="fam-col" style="margin-top:10px"><h5>অন্যান্য</h5>${o.map(famRow).join('')}</div>`:''}`;
}

/* ================= highlighting + cards ================= */
function hl(text,query){
  if(!query) return esc(text);
  const words=core(query).split(/\s+/).filter(w=>w.length>=2);
  let h=esc(text);
  for(const w of words){ const re=new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'); h=h.replace(re,'<mark>$&</mark>'); }
  return h;
}
function card(v,score,i){
  const f=byFile.get(v.fileId)||{};
  const qn=S.field==='name'||S.field==='all'?S.q:'';
  const sc=score==null?'':`<span class="score ${score>=.92?'hi':'mid'}">${score>=.999?'হুবহু':score>=.92?'মিল':'কাছাকাছি'} ${bn(Math.round(score*100))}%</span>`;
  return `<div class="card" data-id="${esc(v.id)}" style="animation-delay:${Math.min(i,20)*25}ms">
   <div class="top"><span class="serial">${bn(String(v.serial).padStart(3,'0'))}</span><div class="nm">${hl(v.name,qn)}</div>${sc}</div>
   <dl class="kv">
    <dt>ভোটার নং</dt><dd class="vno">${hl(bn(v.voterNo),bn(en(S.q).replace(/\D/g,'')))}</dd>
    ${v.father?`<dt>পিতা</dt><dd>${hl(v.father,S.field==='father'?S.q:S.father)}</dd>`:''}
    ${v.husband?`<dt>স্বামী</dt><dd>${hl(v.husband,S.father)}</dd>`:''}
    <dt>মাতা</dt><dd>${hl(v.mother,S.field==='mother'?S.q:S.mother)}</dd>
    <dt>পেশা</dt><dd>${esc(v.occupation)}</dd>
    <dt>জন্ম তারিখ</dt><dd>${bn(v.dob)}</dd>
    <dt>ঠিকানা</dt><dd>${hl(v.address,S.field==='address'?S.q:'')}</dd>
   </dl>
   <div class="foot"><span class="mini">${esc(f.areaName||'')} · কোড ${bn(f.areaCode||'')}</span><span class="mini">ওয়ার্ড ${bn(f.ward||'')}</span>${f.gender?`<span class="mini">${esc(f.gender)}</span>`:''}</div>
  </div>`;
}

/* ================= জেলা › উপজেলা › ইউনিয়ন › ওয়ার্ড › গ্রাম (ধাপে ধাপে বাছাই) ================= */
const LEVELS=[['district','জেলা','সব জেলা'],['upazila','উপজেলা','সব উপজেলা'],['union','ইউনিয়ন / পৌরসভা','সব ইউনিয়ন'],['ward','ওয়ার্ড','সব ওয়ার্ড'],['areaCode','গ্রাম / ভোটার এলাকা','সব গ্রাম']];
function scopeRow(){
  const sc=S.scope||{}; let pool=FILES, prevChosen=true; const cur={}; let html='';
  for(const [k,label,all] of LEVELS){
    const opts=new Map(); for(const f of pool){ const v=String(f[k]??''); if(!opts.has(v)) opts.set(v,f); }
    let val=sc[k]!==undefined?String(sc[k]):'';
    if(!val && prevChosen && opts.size===1) val=[...opts.keys()][0];          // একটাই থাকলে নিজে থেকে বাছাই
    const list=[...opts.entries()].sort((a,b)=>k==='ward'?(+a[0]||0)-(+b[0]||0):String(k==='areaCode'?a[1].areaName:a[0]).localeCompare(String(k==='areaCode'?b[1].areaName:b[0]),'bn'));
    const lab=(v,f)=>k==='ward'?'ওয়ার্ড '+bn(v):k==='areaCode'?f.areaName+' ('+bn(v)+')':v;
    const hide=(k==='district'||k==='upazila'&&false)&&opts.size<=1&&!!val;
    if(!hide) html+=`<label class="sel"><span>${label}</span><select data-lvl="${k}" data-prefix='${esc(JSON.stringify(cur))}' ${!prevChosen?'disabled':''}>
        <option value="">${prevChosen?all:'আগে উপরেরটা বাছুন'}</option>${prevChosen?list.map(([v,f])=>`<option value="${esc(v)}" ${v===val?'selected':''}>${esc(lab(v,f))}</option>`).join(''):''}</select></label>`;
    if(val&&prevChosen){ cur[k]=val; pool=pool.filter(f=>String(f[k]??'')===val); } else prevChosen=false;
  }
  return `<div class="scope-row">${html}${S.scope?`<button class="btn" id="scopeReset" title="এলাকা বাছাই মুছুন">✕ বাছাই বাতিল</button>`:''}</div>`;
}

/* ================= views ================= */
const PAGE=60;
function pager(total){ const pages=Math.ceil(total/PAGE); if(pages<=1) return '';
  return `<div class="pager"><button class="btn" data-pg="${S.page-1}" ${S.page<=1?'disabled':''}>‹ আগের</button><span>পৃষ্ঠা ${bn(S.page)} / ${bn(pages)}</span><button class="btn" data-pg="${S.page+1}" ${S.page>=pages?'disabled':''}>পরের ›</button></div>`; }
function searchBar(){
  return `<div class="searchbox">${scopeRow()}
   <div class="sb"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--ink3)"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
    <input id="q" placeholder="নাম বা ভোটার নং লিখুন…" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search">
    <span class="kbd">/</span>
    <select id="field">
     <option value="name" ${S.field==='name'?'selected':''}>নাম</option>
     <option value="father" ${S.field==='father'?'selected':''}>পিতার নাম</option>
     <option value="mother" ${S.field==='mother'?'selected':''}>মাতার নাম</option>
     <option value="address" ${S.field==='address'?'selected':''}>ঠিকানা</option>
     <option value="all" ${S.field==='all'?'selected':''}>সব ঘরে</option>
    </select></div>
   <button class="btn ghost more-f" id="moreF">${S.showF?'ফিল্টার লুকান ▴':'পিতা / মাতা / জন্মসাল ফিল্টার ▾'}</button>
   <div class="filters ${S.showF||hasFilters()?'show':''}">
    <label class="f-in">পিতা <input id="fFather" value="${esc(S.father)}" placeholder="পিতার নাম"></label>
    <label class="f-in">মাতা <input id="fMother" value="${esc(S.mother)}" placeholder="মাতার নাম"></label>
    <label class="f-in">পেশা <input id="fOcc" value="${esc(S.occ)}" placeholder="কৃষক…" class="sm" style="width:90px"></label>
    <label class="f-in">জন্মসাল <input id="fY1" value="${esc(S.yFrom)}" placeholder="থেকে" class="sm" inputmode="numeric"> – <input id="fY2" value="${esc(S.yTo)}" placeholder="পর্যন্ত" class="sm" inputmode="numeric"></label>
    <div class="toggle" id="gTog"><button data-g="" class="${!S.gender?'on':''}">পুরুষ + মহিলা</button><button data-g="পুরুষ" class="${S.gender==='পুরুষ'?'on':''}">পুরুষ</button><button data-g="মহিলা" class="${S.gender==='মহিলা'?'on':''}">মহিলা</button></div>
    <button class="btn ghost" id="clearAll" style="padding:5px 10px;font-size:13px" ${(S.q||hasFilters())?'':'hidden'}>সব মুছুন</button>
   </div></div>`;
}
function scopeLabel(sc){ if(!sc) return ''; if(sc.areaCode!==undefined){const f=FILES.find(f=>f.areaCode===sc.areaCode&&f.union===sc.union); return (f?.areaName||'')+' ('+bn(sc.areaCode)+')';}
  if(sc.ward!==undefined) return sc.union+' · ওয়ার্ড '+bn(sc.ward); return sc.union||sc.upazila||sc.district; }

function render(){
  const w=$('#wrap');
  renderHeaderStats();
  $('#adminBtn').classList.toggle('primary', S.view==='admin');
  if(S.view==='admin' && ME.isAdmin){ w.innerHTML=adminView(); bindAdmin(); return; }
  if(!FILES.length){ w.innerHTML=emptyView(); return; }
  w.innerHTML=searchBar()+'<div id="resBody"></div>';
  bindSearch(); renderBody();
}
// শুধু ফলাফলের অংশ নতুন করে আঁকা হয় — সার্চের ঘর অক্ষত থাকে, তাই লেখার সময় অক্ষর কাটে না
function renderBody(){
  const b=$('#resBody'); if(!b){ render(); return; }
  b.innerHTML = (S.q||hasFilters()) ? resultsView() : (S.scope ? areaView() : homeView());
  const ca=$('#clearAll'); if(ca) ca.hidden=!(S.q||hasFilters());
  $$('#resBody [data-count]').forEach(el=>{const to=+el.dataset.count; const t0=performance.now();
    const step=t=>{const p=Math.min(1,(t-t0)/700); el.textContent=bn(Math.round(to*(1-Math.pow(1-p,3))).toLocaleString('en-IN')); if(p<1) requestAnimationFrame(step);}; requestAnimationFrame(step);});
}
function renderHeaderStats(){
  const areas=new Set(FILES.map(f=>f.areaCode+'|'+f.union)).size;
  $('#hstats').innerHTML=FILES.length?`<span class="pill">ভোটার <b>${bn(V.length.toLocaleString('en-IN'))}</b></span><span class="pill">ভোটার এলাকা <b>${bn(areas)}</b></span>`:'';
}
function emptyView(){
  if(ME.isAdmin) return `<div class="hero"><h2>এখনো কোনো তালিকা নেই</h2><p>অ্যাডমিন প্যানেল থেকে নির্বাচন কমিশনের পিডিএফ আপলোড করুন, অথবা আগের অফলাইন অ্যাপের ব্যাকআপ (JSON) ফাইল দিন।</p><button class="btn primary" data-go-admin="files">অ্যাডমিন প্যানেল খুলুন</button></div>`;
  return `<div class="hero"><h2>আপনার জন্য কোনো এলাকা খোলা নেই</h2><p>আপনাকে যে ওয়ার্ড বা গ্রাম দেখার অনুমতি দেওয়া হবে, শুধু সেটুকুই এখানে দেখাবে। পরে পেজটি রিফ্রেশ করুন।</p><button class="btn" onclick="location.reload()">রিফ্রেশ</button></div>`;
}
function homeView(){
  const areas=new Set(FILES.map(f=>f.areaCode+'|'+f.union)).size, wards=new Set(FILES.map(f=>f.union+'|'+f.ward)).size;
  const male=V.filter(v=>genderOf(v)==='পুরুষ').length, fem=V.filter(v=>genderOf(v)==='মহিলা').length;
  const recent=[...FILES].sort((a,b)=>b.addedAt-a.addedAt).slice(0,8);
  return `<div class="stats">
    <div class="stat"><div class="n" data-count="${V.length}">০</div><div class="l">মোট ভোটার</div></div>
    <div class="stat" style="animation-delay:.05s"><div class="n" data-count="${male}">০</div><div class="l">পুরুষ</div></div>
    <div class="stat" style="animation-delay:.1s"><div class="n" data-count="${fem}">০</div><div class="l">মহিলা</div></div>
    <div class="stat" style="animation-delay:.15s"><div class="n" data-count="${areas}">০</div><div class="l">ভোটার এলাকা</div></div>
    <div class="stat" style="animation-delay:.2s"><div class="n" data-count="${wards}">০</div><div class="l">ওয়ার্ড</div></div>
   </div>
   <div class="sec-h"><h3>${ME.isAdmin?'সম্প্রতি যোগ করা এলাকা':'আপনার এলাকা'}</h3><span class="muted">ক্লিক করলে পুরো তালিকা দেখাবে</span></div>
   <div class="files">${(ME.isAdmin?recent:FILES.slice(0,30)).map((f,i)=>fileRow(f,i,false)).join('')}</div>`;
}
function fileRow(f,i,withDel){
  return `<div class="file" style="animation-delay:${Math.min(i,15)*40}ms;${withDel?'':'cursor:pointer'}" ${withDel?'':`data-open='${esc(JSON.stringify({district:f.district,upazila:f.upazila,union:f.union,ward:f.ward,areaCode:f.areaCode}))}'`}>
   <div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg></div>
   <div style="flex:1;min-width:0"><div class="t">${esc(f.areaName)} <span style="color:var(--ink3);font-weight:500">(কোড ${bn(f.areaCode)})</span> · ${esc(f.gender||'')}</div>
   <div class="s">${esc(f.union)} · ওয়ার্ড ${bn(f.ward)} · ${esc(f.upazila)}, ${esc(f.district)} · ${bn(f.count)} জন · প্রকাশ ${bn(f.publishDate||'')}</div>
   ${withDel?`<div class="s" style="opacity:.8">${esc(f.fileName)}</div>`:''}</div>
   ${withDel?`<button class="btn danger" data-del="${esc(f.id)}">মুছুন</button>`:'<span style="color:var(--ink3)">›</span>'}
  </div>`;
}
function areaView(){
  const list=V.filter(v=>inScope(v,S.scope));
  const fs=FILES.filter(f=>inScope({fileId:f.id},S.scope));
  const f0=fs[0]||{};
  const title=S.scope.areaCode!==undefined?`${esc(f0.areaName)} <span style="opacity:.8;font-weight:500">(ভোটার এলাকা ${bn(f0.areaCode)})</span>`:esc(scopeLabel(S.scope));
  const start=(S.page-1)*PAGE;
  return `<div class="area-head"><h2>${title}</h2><div class="meta">
    <span>${esc(f0.union||'')} ${S.scope.ward!==undefined?'· ওয়ার্ড '+bn(S.scope.ward):''}</span><span>${esc(f0.upazila||'')}, ${esc(f0.district||'')}</span>
    ${f0.postOffice?`<span>ডাকঘর: ${esc(f0.postOffice)} ${f0.postCode?'('+bn(f0.postCode)+')':''}</span>`:''}
    <span>মোট ${bn(list.length)} জন</span>${[...new Set(fs.map(f=>f.gender))].map(g=>`<span>${esc(g)}: ${bn(list.filter(v=>genderOf(v)===g).length)}</span>`).join('')}</div></div>
   <div class="sec-h"><h3>পূর্ণ তালিকা</h3><span class="muted">${bn(Math.min(start+1,list.length))}–${bn(Math.min(start+PAGE,list.length))} দেখানো হচ্ছে</span><span style="flex:1"></span>${ME.isAdmin?'<button class="btn" onclick="window.print()">প্রিন্ট</button>':''}</div>
   <div class="grid">${list.slice(start,start+PAGE).map((v,i)=>card(v,null,i)).join('')}</div>${pager(list.length)}`;
}
function resultsView(){
  const res=runSearch();
  if(!res.length) return `<div class="hero"><h2>কিছু পাওয়া যায়নি</h2><p>বানান একটু বদলে বা কম শব্দ দিয়ে চেষ্টা করুন। উপজেলা/ইউনিয়ন/গ্রাম বাছাই করা থাকলে সেটা ঠিক আছে কিনা দেখুন।</p></div>`;
  const exact=res.filter(r=>r[0]>=.92), near=res.filter(r=>r[0]<.92).slice(0,3);   // কাছাকাছি নাম: সর্বোচ্চ ৩টি সাজেশন
  const start=(S.page-1)*PAGE, pageEx=exact.slice(start,start+PAGE);
  let h=`<div class="sec-h"><h3>ফলাফল</h3><span class="muted">${exact.length?`${bn(exact.length)} জন পাওয়া গেছে`:'হুবহু মিল নেই'}${S.scope?' · '+esc(scopeLabel(S.scope)):''}</span></div>`;
  if(pageEx.length) h+=`<div class="grid">${pageEx.map((r,i)=>card(r[1],r[0],i)).join('')}</div>${pager(exact.length)}`;
  if(near.length && (S.page===1||!exact.length)) h+=`<div class="sec-h"><span class="tag near">${exact.length?'কাছাকাছি নামের সাজেশন':'আপনি কি এদের খুঁজছেন?'}</span><span class="muted">বানান ভিন্ন হতে পারে</span></div><div class="grid">${near.map((r,i)=>card(r[1],r[0],i)).join('')}</div>`;
  return h;
}

/* ================= detail modal ================= */
function openDetail(id){
  const v=V.find(x=>x.id===id); if(!v) return; const f=byFile.get(v.fileId)||{};
  const fam=famOf(v);
  $('#modal').innerHTML=`<div class="m-h"><span class="serial" style="font-size:15px">${bn(String(v.serial).padStart(3,'0'))}</span><div style="flex:1;min-width:0"><h2>${esc(v.name)}</h2><div style="color:var(--ink3);font-size:13px">${esc(f.areaName||'')} · কোড ${bn(f.areaCode||'')} · ${esc(f.union||'')} · ওয়ার্ড ${bn(f.ward||'')}</div></div>
    ${ME.isAdmin?'<button class="btn" id="copyBtn">কপি</button>':''}<button class="btn icon" id="xBtn" aria-label="বন্ধ">✕</button></div>
   <div class="m-b"><dl class="detail">
    <dt>ভোটার নং</dt><dd class="vno">${bn(v.voterNo)}</dd>
    ${v.father?`<dt>পিতা</dt><dd>${esc(v.father)}</dd>`:''}${v.husband?`<dt>স্বামী</dt><dd>${esc(v.husband)}</dd>`:''}
    <dt>মাতা</dt><dd>${esc(v.mother)}</dd><dt>পেশা</dt><dd>${esc(v.occupation)}</dd><dt>জন্ম তারিখ</dt><dd>${bn(v.dob)}</dd>
    <dt>ঠিকানা</dt><dd>${esc(v.address)}</dd><dt>ভোটার এলাকা</dt><dd>${esc(f.areaName||'')} (${bn(f.areaCode||'')})</dd>
    <dt>ইউনিয়ন/ওয়ার্ড</dt><dd>${esc(f.union||'')}, ওয়ার্ড ${bn(f.ward||'')}</dd><dt>উপজেলা/জেলা</dt><dd>${esc(f.upazila||'')}, ${esc(f.district||'')}</dd>
    <dt>তালিকা</dt><dd>${esc(f.gender||'')} · প্রকাশ ${bn(f.publishDate||'')}</dd></dl>
    <div class="fam"><h4>একই পরিবারের সম্ভাব্য সদস্য ${fam.length?`(${bn(fam.length)})`:''}</h4>
    ${fam.length?famColumns(fam):'<div style="color:var(--ink3);font-size:14px">পিতা-মাতার নামে মিল আছে এমন আর কাউকে পাওয়া যায়নি।</div>'}
    <div style="color:var(--ink3);font-size:12px;margin-top:8px">পিতা-মাতার নামের মিল দেখে অনুমান করা; নিশ্চিত হতে মিলিয়ে দেখুন।</div></div></div>`;
  openModal();
  $('#xBtn').onclick=closeModal;
  const cb=$('#copyBtn'); if(cb) cb.onclick=()=>{const t=`নাম: ${v.name}\nভোটার নং: ${bn(v.voterNo)}\n${v.father?'পিতা: '+v.father+'\n':''}${v.husband?'স্বামী: '+v.husband+'\n':''}মাতা: ${v.mother}\nপেশা: ${v.occupation}\nজন্ম তারিখ: ${bn(v.dob)}\nঠিকানা: ${v.address}\nভোটার এলাকা: ${f.areaName} (${bn(f.areaCode)}), ${f.union}, ওয়ার্ড ${bn(f.ward)}`;
    navigator.clipboard?.writeText(t).then(()=>toast('কপি হয়েছে',v.name,'ok'),()=>toast('কপি করা যায়নি','','err'));};
}
function openModal(){ $('#ov').classList.add('show'); $('#modal').scrollTop=0; }
function closeModal(){ $('#ov').classList.remove('show'); }
$('#ov').addEventListener('click',e=>{ if(e.target.id==='ov') closeModal(); const r=e.target.closest('.fam-row'); if(r) openDetail(r.dataset.id); });

/* ================= search events ================= */
let deb;
function bindSearch(){
  const q=$('#q');
  if(q){
    q.oninput=()=>{S.q=q.value; S.page=1; clearTimeout(deb); deb=setTimeout(renderBody,300);};
    q.addEventListener('compositionend',()=>{S.q=q.value; clearTimeout(deb); deb=setTimeout(renderBody,150);});
    q.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); S.q=q.value; clearTimeout(deb); renderBody(); q.blur(); } };
    $('#field').onchange=e=>{S.field=e.target.value; S.page=1; renderBody();};
    for(const [id,k] of [['#fFather','father'],['#fMother','mother'],['#fOcc','occ'],['#fY1','yFrom'],['#fY2','yTo']]){
      const el=$(id); el.oninput=()=>{S[k]=el.value; S.page=1; clearTimeout(deb); deb=setTimeout(renderBody,300);};
    }
    $$('.scope-row select').forEach(sel=>sel.onchange=()=>{
      const sc={...JSON.parse(sel.dataset.prefix||'{}')}; if(sel.value) sc[sel.dataset.lvl]=sel.value;
      S.scope=Object.keys(sc).length?sc:null; afterScope();
    });
  }
}
function afterScope(){ S.page=1; S.famSel=0; openPath(S.scope); S.view=(S.q||hasFilters())?'search':(S.scope?'area':'home'); renderSide(); render(); }
function rerenderResults(){ renderBody(); }
$('#wrap').addEventListener('click',async e=>{
  const c=e.target.closest('.card'); if(c){openDetail(c.dataset.id);return;}
  const fr=e.target.closest('.fam-row'); if(fr){openDetail(fr.dataset.id);return;}
  const fp=e.target.closest('[data-fam]'); if(fp){S.famSel=+fp.dataset.fam; const y=$('#main').scrollTop; render(); $('#main').scrollTop=y; return;}
  if(e.target.closest('#moreF')){ S.showF=!S.showF; $('.filters')?.classList.toggle('show',S.showF||hasFilters()); e.target.closest('#moreF').textContent=S.showF?'ফিল্টার লুকান ▴':'পিতা / মাতা / জন্মসাল ফিল্টার ▾'; return; }
  const g=e.target.closest('#gTog button'); if(g){S.gender=g.dataset.g; S.page=1; $$('#gTog button').forEach(b=>b.classList.toggle('on',b===g)); renderBody(); return;}
  const pg=e.target.closest('[data-pg]'); if(pg&&!pg.disabled){S.page=+pg.dataset.pg; renderBody(); $('#main').scrollTo({top:0,behavior:'smooth'}); return;}
  if(e.target.closest('#scopeReset')){S.scope=null; afterScope(); return;}
  if(e.target.closest('#clearAll')){Object.assign(S,{q:'',father:'',mother:'',occ:'',yFrom:'',yTo:'',gender:'',page:1}); S.view=S.scope?'area':'home'; render(); $('#q')?.focus(); return;}
  const op=e.target.closest('[data-open]'); if(op){S.scope=JSON.parse(op.dataset.open); afterScope(); return;}
  const ga=e.target.closest('[data-go-admin]'); if(ga){S.view='admin'; S.atab=ga.dataset.goAdmin; render(); return;}
});

/* ================= ADMIN PANEL ================= */
async function loadUsers(){
  try{ const s=await fb.getDocs(fb.collection(db,'users')); USERS=s.docs.map(d=>({uid:d.id,...d.data()})); }
  catch(e){ console.error(e); toast('ইউজার তালিকা আনা যায়নি',fbErr(e),'err'); }
  const p=USERS.filter(u=>u.status==='pending').length; const b=$('#pendBadge'); b.hidden=!p; b.textContent=bn(p);
}
function adminView(){
  const pend=USERS.filter(u=>u.status==='pending').length;
  const tabs=`<div class="tabs" id="aTabs"><button data-t="files" class="${S.atab==='files'?'on':''}">📁 তালিকা ও আপলোড</button><button data-t="users" class="${S.atab==='users'?'on':''}">👥 ইউজার ও অনুমোদন ${pend?`<span class="badge">${bn(pend)}</span>`:''}</button><button data-t="back">← অনুসন্ধানে ফিরুন</button></div>`;
  if(S.atab==='users') return tabs+usersTab();
  return tabs+filesTab();
}
function filesTab(){
  const all=Object.values(CAT.areas||{}).sort((a,b)=>(b.addedAt||0)-(a.addedAt||0));
  const tot=all.reduce((a,m)=>a+(m.count||0),0);
  return `<div class="panel"><h3>পিডিএফ আপলোড (শুধু অ্যাডমিন)</h3><p class="muted">পিডিএফ আপনার ব্রাউজারেই পড়া হয়; সার্ভারে শুধু ভোটারের তথ্য যায়, পিডিএফ ফাইল নয় — তাই কোনো ইউজার পিডিএফ পাবে না।</p>
     <div class="drop" id="drop" style="max-width:none;padding:24px;text-align:center"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 16V4m0 0-5 5m5-5 5 5M4 20h16"/></svg></div>
     <div style="font-weight:700;margin-bottom:4px">পিডিএফ বা ZIP এখানে টেনে ছাড়ুন বা বেছে নিন</div><div class="hint" style="margin-bottom:10px">অনেকগুলো পিডিএফ একটা ZIP করে দিলে সব একসাথে উঠবে। একই এলাকার নতুন তালিকা দিলে পুরনোটা নিজে থেকেই বদলে যাবে।</div><button class="btn primary" id="pickPdf">পিডিএফ / ZIP বেছে নিন</button></div></div>
   <div class="panel"><h3>পুরনো অফলাইন অ্যাপ থেকে তথ্য আনুন</h3><p class="muted">পুরনো "Voter List Search.html" এ ☰ বাটন → "ব্যাকআপ ডাউনলোড" করে যে JSON ফাইল পাবেন, সেটা এখানে দিলে সব তালিকা একবারে সার্ভারে উঠে যাবে — আবার পিডিএফ দিতে হবে না।</p>
     <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="bkImport">ব্যাকআপ (JSON) থেকে আপলোড</button><button class="btn" id="bkExport">সব তথ্যের ব্যাকআপ ডাউনলোড</button><button class="btn" id="reSync">সার্ভার থেকে আবার লোড</button></div></div>
   <div class="sec-h"><h3>সার্ভারে থাকা তালিকা</h3><span class="muted">${bn(all.length)}টি · ${bn(tot.toLocaleString('en-IN'))} জন</span><span style="flex:1"></span>${all.length?'<button class="btn danger" id="delAll">🗑 সব তথ্য মুছুন</button>':''}</div>
   ${all.length?manageTree(all):'<div class="empty-side">কোনো তালিকা নেই</div>'}`;
}
function manageTree(all){
  const t=new Map();
  for(const m of all){ const d=m.district||'—', u=m.upazila||'—', n=m.union||'—';
    if(!t.has(d)) t.set(d,new Map()); const U=t.get(d); if(!U.has(u)) U.set(u,new Map()); const N=U.get(u); if(!N.has(n)) N.set(n,[]); N.get(n).push(m); }
  const cnt=a=>a.reduce((x,m)=>x+(m.count||0),0), grp=o=>esc(JSON.stringify(o));
  const dbtn=(o,label)=>`<button class="btn danger sm-btn" data-delgrp='${grp(o)}' title="${label} মুছুন">🗑 মুছুন</button>`;
  let h='<div class="mtree">';
  for(const [d,U] of [...t].sort((a,b)=>a[0].localeCompare(b[0],'bn'))){
    const dl=[...U.values()].flatMap(N=>[...N.values()].flat());
    h+=`<div class="mt-d"><div class="mt-h lvl1"><div><b>${esc(d)}</b> <span class="muted">জেলা · ${bn(dl.length)}টি তালিকা · ${bn(cnt(dl))} জন</span></div>${dbtn({district:d},'জেলা')}</div>`;
    for(const [u,N] of [...U].sort((a,b)=>a[0].localeCompare(b[0],'bn'))){
      const ul=[...N.values()].flat();
      h+=`<div class="mt-h lvl2"><div><b>${esc(u)}</b> <span class="muted">উপজেলা · ${bn(ul.length)}টি · ${bn(cnt(ul))} জন</span></div>${dbtn({district:d,upazila:u},'উপজেলা')}</div>`;
      for(const [n,L] of [...N].sort((a,b)=>a[0].localeCompare(b[0],'bn'))){
        L.sort((a,b)=>(+a.ward||0)-(+b.ward||0)||String(a.areaName).localeCompare(b.areaName,'bn'));
        h+=`<details class="mt-u"><summary class="mt-h lvl3"><div><b>${esc(n)}</b> <span class="muted">ইউনিয়ন · ${bn(L.length)}টি · ${bn(cnt(L))} জন</span></div>${dbtn({district:d,upazila:u,union:n},'ইউনিয়ন')}</summary>
          <div class="files" style="padding:8px 0 4px">${L.map((f,i)=>fileRow(f,i,true)).join('')}</div></details>`;
      }
    }
    h+='</div>';
  }
  return h+'</div>';
}
async function deleteMany(ids,label){
  const t=toast('মুছে ফেলা হচ্ছে',label,'busy'); let done=0;
  try{
    for(let i=0;i<ids.length;i+=40){
      const part=ids.slice(i,i+40), b=fb.writeBatch(db), upd={updatedAt:Date.now()};
      for(const id of part){ const m=CAT.areas[id]; if(!m) continue; for(let n=0;n<(m.chunks||0);n++) b.delete(fb.doc(db,'chunks',id+'_'+n)); upd['areas.'+id]=fb.deleteField(); }
      b.update(fb.doc(db,'meta','catalog'),upd); await b.commit();
      part.forEach(id=>delete CAT.areas[id]); done+=part.length; t.prog(done/ids.length);
    }
    t.done(`${bn(done)}টি তালিকা মুছে ফেলা হয়েছে`,'মুছে ফেলা হয়েছে');
  }catch(e){ console.error(e); t.fail(fbErr(e)); }
  await syncData(); if(S.scope&&!V.some(v=>inScope(v,S.scope))) S.scope=null; renderSide(); render();
}
function permSummary(u){
  const wl=(u.wards||[]).map(k=>{ const [,,un,w]=k.split('|'); return (un?un+' · ':'')+'ওয়ার্ড '+bn(w); });
  const al=(u.areas||[]).map(k=>{ const m=Object.values(CAT.areas).find(x=>x.areaKey===k); return m?m.areaName+' ('+bn(m.areaCode)+')':k.split('|').pop(); });
  const uniq=[...new Set(al)];
  if(!wl.length&&!uniq.length) return '<div class="perm-tags"><span>কোনো এলাকা দেওয়া হয়নি</span></div>';
  return `<div class="perm-tags">${wl.map(x=>`<span>🗂 ${esc(x)}</span>`).join('')}${uniq.map(x=>`<span>🏘 ${esc(x)}</span>`).join('')}</div>`;
}
function usersTab(){
  const st={pending:'অপেক্ষমাণ',approved:'অনুমোদিত',blocked:'বন্ধ'};
  const ord={pending:0,approved:1,blocked:2};
  const list=[...USERS].sort((a,b)=>(ord[a.status]??3)-(ord[b.status]??3)||String(a.name).localeCompare(String(b.name),'bn'));
  return `<div class="panel" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:200px"><h3>ইউজার ও অনুমোদন</h3><p class="muted" style="margin:0">ইউজার নিজে নিবন্ধন করলে এখানে "অপেক্ষমাণ" দেখাবে। ওয়ার্ড বা গ্রাম বেছে অনুমোদন দিন — সে শুধু সেটুকুই দেখবে।</p></div>
     <button class="btn primary" id="newUser">+ নতুন ইউজার তৈরি</button><button class="btn" id="reUsers">রিফ্রেশ</button></div>
   ${list.length?list.map(u=>`<div class="urow">${u.photo?`<img class="uphoto" src="${esc(u.photo)}" alt="" data-uapprove="${esc(u.uid)}">`:'<div class="uphoto none">ছবি নেই</div>'}<div class="who"><b>${esc(u.name||'(নাম নেই)')}</b> <span class="st ${esc(u.status)}">${st[u.status]||esc(u.status)}</span>
       <div class="s">আইডি: ${esc(u.login||showLogin(u.email))}${u.phone?' · মোবাইল: '+esc(bn(u.phone)):''}</div>
       ${u.father||u.village?`<div class="s">পিতা: ${esc(u.father||'—')} · গ্রাম: ${esc(u.village||'—')}${u.wardNo?' · ওয়ার্ড '+esc(bn(u.wardNo)):''}</div>`:''}${permSummary(u)}</div>
     <div class="acts">${u.status==='pending'?`<button class="btn primary" data-uapprove="${esc(u.uid)}">অনুমোদন দিন</button>`:`<button class="btn" data-uapprove="${esc(u.uid)}">এলাকা পরিবর্তন</button>`}
       ${u.status==='blocked'?`<button class="btn" data-ustat="approved" data-uid="${esc(u.uid)}">চালু করুন</button>`:`<button class="btn" data-ustat="blocked" data-uid="${esc(u.uid)}">বন্ধ করুন</button>`}
       <button class="btn danger" data-udel="${esc(u.uid)}">মুছুন</button></div></div>`).join(''):'<div class="empty-side">এখনো কোনো ইউজার নেই</div>'}`;
}
function permPicker(sel){
  const W=new Set(sel.wards||[]), A=new Set(sel.areas||[]);
  const tr=new Map();
  for(const m of Object.values(CAT.areas||{})){
    const uk=m.district+'|'+m.upazila+'|'+m.union;
    if(!tr.has(uk)) tr.set(uk,{label:m.union+', '+m.upazila,wards:new Map()});
    const wm=tr.get(uk).wards; if(!wm.has(m.wardKey)) wm.set(m.wardKey,{w:m.ward,areas:new Map(),n:0});
    const wo=wm.get(m.wardKey); wo.n+=m.count||0;
    if(!wo.areas.has(m.areaKey)) wo.areas.set(m.areaKey,{name:m.areaName,code:m.areaCode,n:0}); wo.areas.get(m.areaKey).n+=m.count||0;
  }
  if(!tr.size) return '<div class="msg err">আগে তালিকা আপলোড করুন, তারপর এলাকা দেওয়া যাবে।</div>';
  let h='<input class="pp-search" id="ppFind" placeholder="গ্রাম/ওয়ার্ড খুঁজুন…" style="border:1.5px solid var(--line);border-radius:10px;padding:8px 12px;width:100%;background:var(--panel2);outline:0"><div class="perm-pick" id="permPick">';
  for(const [,u] of [...tr].sort((a,b)=>a[1].label.localeCompare(b[1].label,'bn'))){
    h+=`<div class="pp-union">${esc(u.label)}</div>`;
    for(const [wk,w] of [...u.wards].sort((a,b)=>(+a[1].w||0)-(+b[1].w||0))){
      const won=W.has(wk);
      h+=`<div class="pp-ward"><label class="pp-row ward"><input type="checkbox" data-wk="${esc(wk)}" ${won?'checked':''}> পুরো ওয়ার্ড ${bn(w.w)}<span class="c">${bn(w.n)} জন</span></label><div class="pp-areas">`;
      for(const [ak,a] of [...w.areas].sort((x,y)=>String(x[1].name).localeCompare(y[1].name,'bn'))){
        h+=`<label class="pp-row" data-find="${esc(a.name+' '+bn(a.code)+' '+a.code+' ওয়ার্ড '+bn(w.w))}"><input type="checkbox" data-ak="${esc(ak)}" data-parent="${esc(wk)}" ${won||A.has(ak)?'checked':''} ${won?'disabled':''}> ${esc(a.name)} <small style="color:var(--ink3)">(${bn(a.code)})</small><span class="c">${bn(a.n)} জন</span></label>`;
      }
      h+='</div></div>';
    }
  }
  return h+'</div>';
}
function bindPermPicker(){
  const box=$('#permPick'); if(!box) return;
  box.addEventListener('change',e=>{ const wk=e.target.dataset.wk; if(wk===undefined) return;
    box.querySelectorAll(`[data-parent="${CSS.escape(wk)}"]`).forEach(i=>{ i.disabled=e.target.checked; if(e.target.checked) i.checked=true; else i.checked=false; }); });
  $('#ppFind').oninput=e=>{ const q=e.target.value.trim(); box.querySelectorAll('.pp-ward').forEach(w=>{ let any=false; w.querySelectorAll('[data-find]').forEach(r=>{ const ok=!q||r.dataset.find.includes(q)||r.dataset.find.includes(en(q)); r.style.display=ok?'':'none'; if(ok) any=true; }); w.style.display=any||!q||w.querySelector('.ward').textContent.includes(q)?'':'none'; }); };
}
function readPicker(){
  const wards=$$('#permPick [data-wk]').filter(i=>i.checked).map(i=>i.dataset.wk);
  const W=new Set(wards);
  const areas=[...new Set($$('#permPick [data-ak]').filter(i=>i.checked&&!W.has(i.dataset.parent)).map(i=>i.dataset.ak))];
  return {wards,areas};
}
function profileCard(u){
  const f=PROFILE_FIELDS.filter(([k])=>u[k]);
  return `<div class="pcard">${u.photo?`<img src="${esc(u.photo)}" alt="ইউজারের ছবি">`:'<div class="uphoto none big">ছবি দেওয়া হয়নি</div>'}
    <dl class="detail">${f.map(([k,l])=>`<dt>${l}</dt><dd>${esc(k==='phone'||k==='wardNo'?bn(u[k]):u[k])}</dd>`).join('')}
    ${u.photoAt?`<dt>ছবি তোলা</dt><dd>${esc(new Date(u.photoAt).toLocaleString('bn-BD'))}</dd>`:''}</dl></div>
    ${u.photo?'':'<div class="msg err" style="margin-bottom:10px">এই ইউজার এখনো লাইভ ছবি দেয়নি।</div>'}`;
}
function approveModal(uid){
  const u=USERS.find(x=>x.uid===uid); if(!u) return;
  $('#modal').innerHTML=`<div class="m-h"><div style="flex:1"><h2>${esc(u.name||'ইউজার')}</h2><div style="color:var(--ink3);font-size:13px">আইডি: ${esc(u.login||showLogin(u.email))}${u.phone?' · '+esc(bn(u.phone)):''}</div></div><button class="btn icon" id="xBtn">✕</button></div>
   <div class="m-b">${profileCard(u)}<p style="margin:0 0 10px;color:var(--ink2);font-size:14px">যে ওয়ার্ড বা গ্রাম দেখার অনুমতি দিতে চান টিক দিন। পুরো ওয়ার্ডে টিক দিলে সেই ওয়ার্ডের সব গ্রাম (পরে নতুন আপলোড হলেও) দেখতে পারবে।</p>${permPicker(u)}<div id="apMsg" style="margin-top:10px"></div></div>
   <div class="m-f"><button class="btn" id="cancelAp">বাতিল</button><button class="btn primary" id="saveAp">${u.status==='approved'?'সংরক্ষণ':'অনুমোদন দিন'}</button></div>`;
  openModal(); bindPermPicker();
  $('#xBtn').onclick=$('#cancelAp').onclick=closeModal;
  $('#saveAp').onclick=async()=>{
    const p=readPicker();
    if(!p.wards.length&&!p.areas.length){ $('#apMsg').innerHTML='<div class="msg err">অন্তত একটি ওয়ার্ড বা গ্রাম বেছে নিন।</div>'; return; }
    try{ await fb.updateDoc(fb.doc(db,'users',uid),{status:'approved',wards:p.wards,areas:p.areas,approvedAt:Date.now()});
      Object.assign(u,{status:'approved',...p}); closeModal(); toast('অনুমোদন দেওয়া হয়েছে',u.name||'','ok'); await loadUsers(); render(); }
    catch(e){ $('#apMsg').innerHTML=`<div class="msg err">${esc(fbErr(e))}</div>`; }
  };
}
function newUserModal(){
  $('#modal').innerHTML=`<div class="m-h"><div style="flex:1"><h2>নতুন ইউজার তৈরি</h2><div style="color:var(--ink3);font-size:13px">তৈরি হলেই অনুমোদিত থাকবে</div></div><button class="btn icon" id="xBtn">✕</button></div>
   <div class="m-b"><div class="form">
     <div class="row2"><label>নাম<input id="nuName" placeholder="ইউজারের নাম"></label><label>মোবাইল<input id="nuPhone" inputmode="tel" placeholder="01XXXXXXXXX"></label></div>
     <div class="row2"><label>লগইন আইডি<input id="nuId" autocapitalize="off" placeholder="যেমন: 01712345678 বা rahim"><span class="hint">ইংরেজি অক্ষর/সংখ্যা, বা ইমেইল</span></label><label>পাসওয়ার্ড<input id="nuPass" type="text" placeholder="কমপক্ষে ৬ অক্ষর"></label></div>
     <div><div style="font-size:13px;font-weight:700;color:var(--ink2);margin-bottom:6px">দেখার অনুমতি</div>${permPicker({})}</div>
     <div id="nuMsg"></div></div></div>
   <div class="m-f"><button class="btn" id="cancelNu">বাতিল</button><button class="btn primary" id="saveNu">তৈরি করুন</button></div>`;
  openModal(); bindPermPicker();
  $('#xBtn').onclick=$('#cancelNu').onclick=closeModal;
  $('#saveNu').onclick=async()=>{
    const name=$('#nuName').value.trim(), phone=en($('#nuPhone').value.trim()), id=$('#nuId').value.trim(), pass=$('#nuPass').value;
    const msg=m=>$('#nuMsg').innerHTML=`<div class="msg err">${esc(m)}</div>`;
    if(!name||!id) return msg('নাম ও লগইন আইডি দিন।'); if(pass.length<6) return msg('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের দিন।');
    const p=readPicker(); if(!p.wards.length&&!p.areas.length) return msg('অন্তত একটি ওয়ার্ড বা গ্রাম বেছে নিন।');
    const btn=$('#saveNu'); btn.disabled=true; btn.textContent='তৈরি হচ্ছে…';
    let sec;
    try{
      sec=fb.initializeApp(CFG,'secondary-'+Date.now());               // second instance so admin stays logged in
      const sAuth=fb.getAuth(sec); const email=toLoginEmail(id);
      const cred=await fb.createUserWithEmailAndPassword(sAuth,email,pass);
      await fb.setDoc(fb.doc(db,'users',cred.user.uid),{name,phone,login:showLogin(email),email,status:'approved',wards:p.wards,areas:p.areas,createdAt:Date.now(),approvedAt:Date.now()});
      await fb.signOut(sAuth);
      closeModal(); toast('ইউজার তৈরি হয়েছে',`${name} · আইডি: ${showLogin(email)}`,'ok'); await loadUsers(); render();
    }catch(e){ msg(fbErr(e)); btn.disabled=false; btn.textContent='তৈরি করুন'; }
    finally{ if(sec) fb.deleteApp(sec).catch(()=>{}); }
  };
}
function bindAdmin(){
  $('#aTabs').onclick=e=>{ const b=e.target.closest('button'); if(!b) return; if(b.dataset.t==='back'){ S.view=S.scope?'area':'home'; render(); renderSide(); return; } S.atab=b.dataset.t; render(); if(S.atab==='users') loadUsers().then(()=>S.view==='admin'&&S.atab==='users'&&render()); };
  const drop=$('#drop'); if(drop){ ['dragenter','dragover'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add('over');})); ['dragleave','drop'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove('over');})); }
  const on=(id,fn)=>{const el=$(id); if(el) el.onclick=fn;};
  on('#pickPdf',()=>$('#fileIn').click());
  on('#bkImport',()=>$('#bkIn').click());
  on('#bkExport',exportBackup);
  on('#reSync',async()=>{ await syncData(); renderSide(); render(); });
  on('#newUser',newUserModal);
  on('#reUsers',async()=>{ await loadUsers(); render(); });
}
$('#wrap').addEventListener('click',async e=>{
  if(!ME.isAdmin) return;
  const del=e.target.closest('[data-del]');
  if(del){ const f=CAT.areas[del.dataset.del]; if(!f) return;
    if(confirm(`"${f.areaName}" (${f.gender}) এর ${f.count} জন ভোটারের তথ্য সার্ভার থেকে মুছে ফেলবেন? এটা ফেরত আনা যাবে না।`)){
      try{ await deleteArea(f.id); toast('মুছে ফেলা হয়েছে',f.areaName,'ok'); await syncData(); if(S.scope&&!V.some(v=>inScope(v,S.scope))) S.scope=null; renderSide(); render(); }catch(err){ toast('মোছা যায়নি',fbErr(err),'err'); } }
    return; }
  const dg=e.target.closest('[data-delgrp]');
  if(dg){ e.preventDefault(); e.stopPropagation(); const g=JSON.parse(dg.dataset.delgrp);
    const ids=Object.values(CAT.areas).filter(m=>Object.entries(g).every(([k,v])=>String(m[k]||'—')===String(v))).map(m=>m.id);
    const n=ids.reduce((x,id)=>x+(CAT.areas[id].count||0),0), name=g.union||g.upazila||g.district;
    if(ids.length && confirm(`"${name}" এর ${ids.length}টি তালিকা (${n} জন ভোটার) সার্ভার থেকে মুছে ফেলবেন?\n\nএটা ফেরত আনা যাবে না।`)) deleteMany(ids,name);
    return; }
  if(e.target.closest('#delAll')){ const ids=Object.keys(CAT.areas);
    const ans=prompt(`সাবধান! সার্ভারের সব ${ids.length}টি তালিকা মুছে যাবে, ফেরত আনা যাবে না।\n\nনিশ্চিত হলে নিচে লিখুন:  মুছুন`);
    if(ans!==null && ans.trim()==='মুছুন') deleteMany(ids,'সব তালিকা'); else if(ans!==null) toast('মোছা হয়নি','নিশ্চিত করতে ঠিক "মুছুন" লিখতে হবে।','err');
    return; }
  const ap=e.target.closest('[data-uapprove]'); if(ap){ approveModal(ap.dataset.uapprove); return; }
  const us=e.target.closest('[data-ustat]'); if(us){ const u=USERS.find(x=>x.uid===us.dataset.uid); if(!u) return;
    if(us.dataset.ustat==='approved' && !(u.wards||[]).length && !(u.areas||[]).length){ approveModal(u.uid); return; }
    try{ await fb.updateDoc(fb.doc(db,'users',u.uid),{status:us.dataset.ustat}); u.status=us.dataset.ustat; toast(us.dataset.ustat==='blocked'?'ইউজার বন্ধ করা হয়েছে':'ইউজার চালু হয়েছে',u.name||'','ok'); await loadUsers(); render(); }catch(err){ toast('পরিবর্তন হয়নি',fbErr(err),'err'); } return; }
  const ud=e.target.closest('[data-udel]'); if(ud){ const u=USERS.find(x=>x.uid===ud.dataset.udel); if(!u) return;
    if(confirm(`${u.name||'এই ইউজার'} কে মুছবেন? সে আর কিছু দেখতে পারবে না। (লগইন অ্যাকাউন্টটি পুরোপুরি মুছতে Firebase Console → Authentication থেকেও মুছুন)`)){
      try{ await fb.deleteDoc(fb.doc(db,'users',u.uid)); toast('ইউজার মুছে ফেলা হয়েছে',u.name||'','ok'); await loadUsers(); render(); }catch(err){ toast('মোছা যায়নি',fbErr(err),'err'); } } return; }
});

/* ================= backup ================= */
function exportBackup(){
  if(!ME.isAdmin) return;
  const files=FILES.map(({wardKey,areaKey,chunks,v,...f})=>f);
  const voters=V.map(v=>{ const o={}; REC_KEYS.forEach(k=>o[k]=v[k]); o.id=v.id; o.fileId=v.fileId; return o; });
  const blob=new Blob([JSON.stringify({app:'voter-list-search',version:2,exportedAt:new Date().toISOString(),files,voters})],{type:'application/json'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='voter-backup-'+new Date().toISOString().slice(0,10)+'.json'; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
$('#bkIn').onchange=async e=>{ const f=e.target.files[0]; e.target.value=''; if(!f||!ME.isAdmin) return;
  const t=toast('ব্যাকআপ আপলোড হচ্ছে',f.name,'busy');
  try{ const d=JSON.parse(await f.text()); if(!d.files||!d.voters) throw new Error('এটা সঠিক ব্যাকআপ ফাইল নয়');
    const by=new Map(); d.voters.forEach(v=>{(by.get(v.fileId)||by.set(v.fileId,[]).get(v.fileId)).push(v);});
    let i=0, n=0;
    for(const fr of d.files){ const recs=(by.get(fr.id)||[]); if(recs.length){ await writeArea(fr,recs,fr.fileName); n+=recs.length; } i++; t.prog(i/d.files.length); t.sub(`${bn(i)}/${bn(d.files.length)} তালিকা · ${bn(n)} জন`); }
    t.done(`${bn(d.files.length)}টি তালিকা · ${bn(n)} জন ভোটার সার্ভারে উঠেছে`);
    await syncData(); renderSide(); render();
  }catch(err){ console.error(err); t.fail(err.code?fbErr(err):err.message); }
};

/* ================= global events ================= */
$('#fileIn').onchange=e=>{ingest(e.target.files); e.target.value='';};
$('#adminBtn').onclick=async()=>{ if(S.view==='admin'){ S.view=S.scope?'area':'home'; } else { S.view='admin'; if(!USERS.length) loadUsers().then(()=>S.view==='admin'&&render()); } render(); renderSide(); };
$('#menuBtn').onclick=()=>{ const o=$('#side').classList.toggle('open'); $('#scrim').classList.toggle('show',o); };
$('#scrim').onclick=closeSide;
$('#themeBtn').onclick=()=>{const d=document.documentElement; const n=d.dataset.theme==='dark'?'light':'dark'; d.dataset.theme=n; try{localStorage.setItem('vl-theme',n);}catch(e){}};
$('#logoutBtn').onclick=async()=>{ if(!confirm('লগআউট করবেন? এই ডিভাইসে রাখা তালিকার কপিও মুছে যাবে।')) return; await clearCache(); await fb.signOut(auth); location.reload(); };
$('#userName').onclick=()=>passwordModal();
document.addEventListener('keydown',e=>{ if(e.key==='/'&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)){e.preventDefault(); $('#q')?.focus();} if(e.key==='Escape') closeModal(); });
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{e.preventDefault(); if(ME.isAdmin&&e.dataTransfer?.files?.length) ingest(e.dataTransfer.files);});
document.addEventListener('contextmenu',e=>{ if(!ME.isAdmin && e.target.closest('#wrap,.modal')) e.preventDefault(); });
function netBadge(){ $('#netBadge').hidden=!(offline||!navigator.onLine); }
window.addEventListener('online',()=>{offline=false;netBadge();}); window.addEventListener('offline',netBadge);

function passwordModal(){
  $('#modal').innerHTML=`<div class="m-h"><div style="flex:1"><h2>পাসওয়ার্ড পরিবর্তন</h2><div style="color:var(--ink3);font-size:13px">আইডি: ${esc(ME.login)}</div></div><button class="btn icon" id="xBtn">✕</button></div>
   <div class="m-b"><div class="form"><label>বর্তমান পাসওয়ার্ড<input id="pwOld" type="password" autocomplete="current-password"></label><label>নতুন পাসওয়ার্ড<input id="pwNew" type="password" autocomplete="new-password" placeholder="কমপক্ষে ৬ অক্ষর"></label><div id="pwMsg"></div></div></div>
   <div class="m-f"><button class="btn" id="pwCancel">বাতিল</button><button class="btn primary" id="pwSave">পরিবর্তন করুন</button></div>`;
  openModal(); $('#xBtn').onclick=$('#pwCancel').onclick=closeModal;
  $('#pwSave').onclick=async()=>{ const o=$('#pwOld').value, n=$('#pwNew').value; const m=$('#pwMsg');
    if(n.length<6){ m.innerHTML='<div class="msg err">নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের দিন।</div>'; return; }
    try{ await fb.reauthenticateWithCredential(auth.currentUser, fb.EmailAuthProvider.credential(auth.currentUser.email,o)); await fb.updatePassword(auth.currentUser,n); closeModal(); toast('পাসওয়ার্ড পরিবর্তন হয়েছে','','ok'); }
    catch(e){ m.innerHTML=`<div class="msg err">${esc(fbErr(e))}</div>`; } };
}

/* ================= AUTH SCREENS ================= */
let authMode='login';
function showAuth(html){ $('#loading').hidden=true; $('#appShell').hidden=true; $('#authScreen').hidden=false; $('#authCard').innerHTML=html; }
const brand = sub => `<div class="logo"><div class="mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></div><div style="font-size:20px">${esc(APP_TITLE)}<small style="font-size:13px;margin-top:2px">${sub}</small></div></div>`;
function renderAuth(err=''){
  const login=authMode==='login';
  showAuth(`${brand(login?'লগইন করে অনুসন্ধান করুন':'নতুন অ্যাকাউন্টের জন্য আবেদন')}
    <div class="seg"><button data-m="login" class="${login?'on':''}">লগইন</button><button data-m="reg" class="${!login?'on':''}">নিবন্ধন</button></div>
    <form class="form" id="authForm" autocomplete="on">
      <label>লগইন আইডি<input id="aId" required autocapitalize="off" autocomplete="username" placeholder="মোবাইল নম্বর / ইমেইল / আইডি">${login?'':'<span class="hint">ইংরেজি অক্ষর বা সংখ্যা — যেমন আপনার মোবাইল নম্বর</span>'}</label>
      <label>পাসওয়ার্ড<input id="aPass" type="password" required autocomplete="${login?'current-password':'new-password'}" placeholder="${login?'':'কমপক্ষে ৬ অক্ষর'}"></label>
      ${login?'':'<label>আবার পাসওয়ার্ড<input id="aPass2" type="password" required autocomplete="new-password"></label>'}
      ${err?`<div class="msg err">${esc(err)}</div>`:''}
      <button class="btn primary" type="submit" id="aBtn">${login?'লগইন':'পরের ধাপ →'}</button>
      ${login?'<button type="button" class="btn ghost" id="forgotBtn" style="justify-content:center;border:0;color:var(--brand)">পাসওয়ার্ড ভুলে গেছেন?</button>':''}
      ${login?'':'<div class="center-note" style="font-size:12.5px">পরের ধাপে আপনার পূর্ণ তথ্য ও ক্যামেরায় তোলা লাইভ ছবি দিতে হবে। অনুমোদন হলে লগইন করে তালিকা দেখতে পারবেন।</div>'}
    </form>`);
  $$('.seg button').forEach(b=>b.onclick=()=>{authMode=b.dataset.m; renderAuth();});
  const fg=$('#forgotBtn'); if(fg) fg.onclick=async()=>{
    const raw=$('#aId').value.trim();
    if(!raw.includes('@')){ renderAuth('পাসওয়ার্ড রিসেট শুধু আসল ইমেইল আইডির জন্য। লগইন আইডি ঘরে আপনার ইমেইল লিখে আবার চাপুন। মোবাইল নম্বর দিয়ে খোলা অ্যাকাউন্টের পাসওয়ার্ড বদলাতে কর্তৃপক্ষের সাথে যোগাযোগ করুন।'); return; }
    try{ await fb.sendPasswordResetEmail(auth,toLoginEmail(raw)); showAuth(`${brand('পাসওয়ার্ড রিসেট')}<div class="msg ok" style="line-height:1.7"><b>${esc(raw)}</b> ঠিকানায় একটা লিংক পাঠানো হয়েছে। Gmail খুলুন (Spam ফোল্ডারেও দেখুন), লিংকে চাপ দিয়ে নতুন পাসওয়ার্ড দিন, তারপর এখানে লগইন করুন।</div><button class="btn primary" style="margin-top:14px" onclick="location.reload()">লগইন পেজে ফিরুন</button>`); }
    catch(er){ renderAuth(fbErr(er)); }
  };
  $('#authForm').onsubmit=async e=>{ e.preventDefault(); const btn=$('#aBtn'); btn.disabled=true; btn.innerHTML='<span class="spin"></span>';
    const email=toLoginEmail($('#aId').value), pass=$('#aPass').value;
    try{
      if(login){ await fb.signInWithEmailAndPassword(auth,email,pass); }
      else{
        if(pass!==$('#aPass2').value) throw {message:'দুটি পাসওয়ার্ড মেলেনি।'};
        if(pass.length<6) throw {code:'auth/weak-password'};
        await fb.createUserWithEmailAndPassword(auth,email,pass);
      }
    }catch(er){ renderAuth(fbErr(er)); }
  };
}
let unsubMe=null;
const PROFILE_FIELDS=[['name','নাম'],['father','পিতার নাম'],['mother','মাতার নাম'],['phone','মোবাইল'],['village','গ্রাম'],['wardNo','ওয়ার্ড নম্বর'],['union','ইউনিয়ন/পৌরসভা'],['address','পূর্ণ ঠিকানা'],['occupation','পেশা'],['nid','জাতীয় পরিচয়পত্র নম্বর']];
const REQUIRED=['name','father','mother','phone','village','wardNo','address'];
let camStream=null;
function stopCam(){ if(camStream){ camStream.getTracks().forEach(t=>t.stop()); camStream=null; } }
async function startCam(){
  stopCam(); const v=$('#camVideo'), msg=$('#camMsg');
  if(!navigator.mediaDevices?.getUserMedia){ msg.innerHTML='<div class="msg err">এই ব্রাউজারে ক্যামেরা চালু করা যাচ্ছে না। Chrome বা অন্য আধুনিক ব্রাউজারে খুলুন।</div>'; return; }
  try{ camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:720},height:{ideal:720}},audio:false}); v.srcObject=camStream; await v.play(); msg.innerHTML=''; $('#camSnap').disabled=false; }
  catch(e){ msg.innerHTML='<div class="msg err">ক্যামেরা চালু হয়নি। ব্রাউজারকে ক্যামেরার অনুমতি দিন (ঠিকানার পাশের 🔒 চিহ্নে চাপ দিয়ে Camera → Allow), তারপর আবার চেষ্টা করুন।</div><button type="button" class="btn" id="camRetry" style="margin-top:8px">আবার চেষ্টা</button>'; $('#camRetry').onclick=startCam; }
}
function profileScreen(d={}, err=''){
  showAuth(`${brand('ধাপ ২: আপনার তথ্য ও লাইভ ছবি')}
    <form class="form" id="profForm">
      <div class="msg ok" style="font-size:13px;line-height:1.6">সব তথ্য সঠিকভাবে দিন। তথ্য ও ছবি যাচাইয়ের পর আপনার অ্যাকাউন্ট অনুমোদন করা হবে।</div>
      ${PROFILE_FIELDS.map(([k,l])=>`<label>${l}${REQUIRED.includes(k)?' *':' (ঐচ্ছিক)'}<input id="pf_${k}" value="${esc(d[k]||'')}" ${REQUIRED.includes(k)?'required':''} ${k==='phone'||k==='wardNo'||k==='nid'?'inputmode="numeric"':''} ${k==='address'?'placeholder="বাড়ি/মহল্লা, ডাকঘর, উপজেলা, জেলা"':''}></label>`).join('')}
      <div><div style="font-size:13px;font-weight:700;color:var(--ink2);margin-bottom:6px">লাইভ ছবি * <span class="hint">(ক্যামেরা দিয়ে এখনই তুলতে হবে, গ্যালারি থেকে নেওয়া যাবে না)</span></div>
        <div class="cam"><video id="camVideo" playsinline muted></video><img id="camShot" alt="" hidden><div class="cam-frame"></div></div>
        <div id="camMsg"></div>
        <div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="btn primary" id="camSnap" style="flex:1;justify-content:center" disabled>📸 ছবি তুলুন</button><button type="button" class="btn" id="camRe" hidden style="flex:1;justify-content:center">↺ আবার তুলুন</button></div></div>
      ${err?`<div class="msg err">${esc(err)}</div>`:''}
      <button class="btn primary" type="submit" id="pfBtn">আবেদন জমা দিন</button>
      <button type="button" class="btn ghost" id="pfOut" style="justify-content:center;border:0">লগআউট</button>
    </form>`);
  let photo='';
  startCam();
  $('#camSnap').onclick=()=>{ const v=$('#camVideo'); if(!v.videoWidth) return;
    const S=480, c=document.createElement('canvas'); c.width=S; c.height=S; const sz=Math.min(v.videoWidth,v.videoHeight);
    const g=c.getContext('2d'); g.translate(S,0); g.scale(-1,1); g.drawImage(v,(v.videoWidth-sz)/2,(v.videoHeight-sz)/2,sz,sz,0,0,S,S);
    photo=c.toDataURL('image/jpeg',.72); $('#camMsg').innerHTML=''; $('#camShot').src=photo; $('#camShot').hidden=false; v.hidden=true; stopCam(); $('#camSnap').hidden=true; $('#camRe').hidden=false; };
  $('#camRe').onclick=()=>{ photo=''; $('#camShot').hidden=true; $('#camVideo').hidden=false; $('#camSnap').hidden=false; $('#camSnap').disabled=true; $('#camRe').hidden=true; startCam(); };
  $('#pfOut').onclick=async()=>{ stopCam(); await fb.signOut(auth); location.reload(); };
  $('#profForm').onsubmit=async e=>{ e.preventDefault();
    if(!photo){ $('#camMsg').innerHTML='<div class="msg err">লাইভ ছবি তোলা বাধ্যতামূলক। "ছবি তুলুন" চাপুন।</div>'; return; }
    const data={}; for(const [k] of PROFILE_FIELDS){ let v=$('#pf_'+k).value.trim(); if(k==='phone'||k==='wardNo'||k==='nid') v=en(v); data[k]=v; }
    for(const k of REQUIRED) if(!data[k]){ $('#pf_'+k).focus(); return; }
    const btn=$('#pfBtn'); btn.disabled=true; btn.innerHTML='<span class="spin"></span>';
    try{
      const ref=fb.doc(db,'users',ME.uid); const ex=await fb.getDoc(ref);
      if(ex.exists()) await fb.updateDoc(ref,{...data,photo,photoAt:Date.now()});
      else await fb.setDoc(ref,{...data,photo,photoAt:Date.now(),login:ME.login,email:ME.email,status:'pending',wards:[],areas:[],createdAt:Date.now()});
      location.reload();
    }catch(er){ const keep={}; for(const [k] of PROFILE_FIELDS) keep[k]=$('#pf_'+k).value; profileScreen(keep,fbErr(er)); }
  };
}
function waitScreen(kind){
  const txt = kind==='blocked'
    ? ['অ্যাকাউন্ট বন্ধ আছে','আপনার অ্যাকাউন্টটি এখন বন্ধ রয়েছে।']
    : ['অনুমোদনের অপেক্ষায় রয়েছে','আপনার আবেদন জমা হয়েছে এবং অনুমোদনের অপেক্ষায় রয়েছে। অনুমোদন হলে আপনি লগইন করতে পারবেন।'];
  showAuth(`${brand(esc(ME.login))}<div class="hero" style="padding:10px 0 4px"><div class="big" style="margin:0 auto 12px;width:58px;height:58px;border-radius:16px;background:${kind==='blocked'?'var(--dangerSoft)':'var(--accentSoft)'};display:grid;place-items:center;font-size:26px">${kind==='blocked'?'⛔':'⏳'}</div>
    <h2 style="font-size:20px">${txt[0]}</h2><p style="font-size:14px">${txt[1]}</p></div>
    <div style="display:flex;gap:8px"><button class="btn" style="flex:1;justify-content:center" onclick="location.reload()">রিফ্রেশ</button><button class="btn danger" style="flex:1;justify-content:center" id="wOut">লগআউট</button></div>`);
  $('#wOut').onclick=async()=>{ await clearCache(); await fb.signOut(auth); location.reload(); };
}

async function enterApp(){
  $('#authScreen').hidden=true; $('#loading').hidden=true; $('#appShell').hidden=false;
  document.body.classList.toggle('role-user',!ME.isAdmin); document.body.classList.toggle('role-admin',ME.isAdmin);
  $('#appTitle').textContent=APP_TITLE; document.title=APP_TITLE;
  $('#appSub').textContent=ME.isAdmin?'অ্যাডমিন প্যানেল চালু':'শুধু আপনার অনুমোদিত এলাকা';
  $('#userName').textContent=ME.name||ME.login; $('#userName').title='পাসওয়ার্ড পরিবর্তন'; $('#userName').style.cursor='pointer';
  const r=$('#userRole'); r.textContent=ME.isAdmin?'অ্যাডমিন':'ইউজার'; r.className='role'+(ME.isAdmin?' admin':'');
  $('#adminBtn').hidden=!ME.isAdmin;
  startProtection();
  renderSide(); render();
  await syncData();
  const ws=new Set(FILES.map(f=>f.wardKey)); if(!ME.isAdmin && FILES.length && ws.size===1){ const f=FILES[0]; S.scope={district:f.district,upazila:f.upazila,union:f.union,ward:f.ward}; }   // a user with a single ward starts on it
  renderSide(); render();
  if(ME.isAdmin) loadUsers();
}

async function onUser(user){
  if(unsubMe){ unsubMe(); unsubMe=null; }
  if(!user){ $('#appShell').hidden=true; renderAuth(); return; }
  Object.assign(ME,{uid:user.uid,email:user.email,login:showLogin(user.email),name:'',isAdmin:false,status:'',wards:[],areas:[]});
  const cached=await kvGet('me').catch(()=>null);
  try{
    const a=await fb.getDoc(fb.doc(db,'admins',user.uid)); ME.isAdmin=a.exists(); if(ME.isAdmin) ME.name=a.data().name||'';
    const uref=fb.doc(db,'users',user.uid); let u=await fb.getDoc(uref);
    const d=u.exists()?u.data():{};
    if(!ME.isAdmin && (!u.exists() || (!d.photo && d.status!=='approved' && d.status!=='blocked'))) return profileScreen(d);   // লাইভ ছবি ও তথ্য বাধ্যতামূলক
    Object.assign(ME,{name:ME.name||d.name||'',status:ME.isAdmin?'approved':(d.status||'pending'),wards:d.wards||[],areas:d.areas||[]});
    await kvSet('me',{...ME});
  }catch(e){
    console.warn(e);
    if(cached && cached.uid===user.uid){ Object.assign(ME,cached); offline=true; }
    else { showAuth(`${brand('সমস্যা')}<div class="msg err">${esc(fbErr(e))}</div><button class="btn" style="margin-top:12px" onclick="location.reload()">আবার চেষ্টা</button>`); return; }
  }
  if(ME.isAdmin || ME.status==='approved') return enterApp();
  waitScreen(ME.status==='blocked'?'blocked':'pending');
  try{ unsubMe=fb.onSnapshot(fb.doc(db,'users',user.uid),s=>{ const d=s.data(); if(d&&d.status==='approved'){ location.reload(); } }); }catch(e){}
}

/* ================= screenshot deterrent (users) ================= */
function wmText(){ return `${ME.name||ME.login} · ${ME.login} · ${new Date().toLocaleString('bn-BD',{dateStyle:'short',timeStyle:'short'})}`; }
function paintWatermark(){
  let w=$('#wm'); if(!w){ w=document.createElement('div'); w.id='wm'; document.body.appendChild(w); }
  const t=esc(wmText());
  const svg=`<svg xmlns='http://www.w3.org/2000/svg' width='380' height='200'><text x='10' y='110' transform='rotate(-24 190 100)' font-family='Noto Sans Bengali,sans-serif' font-size='15' fill='rgba(100,116,139,.17)'>${t}</text></svg>`;
  w.style.backgroundImage=`url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}
function shield(on){ document.body.classList.toggle('shielded',on); }
function startProtection(){
  if(ME.isAdmin) return;
  paintWatermark(); setInterval(paintWatermark,60000);
  const hide=()=>shield(true), show=()=>setTimeout(()=>shield(false),250);
  window.addEventListener('blur',hide); window.addEventListener('focus',show);
  document.addEventListener('visibilitychange',()=>document.hidden?hide():show());
  document.addEventListener('keydown',e=>{ if(e.key==='PrintScreen'||(e.metaKey&&e.shiftKey)||(e.ctrlKey&&e.key==='p')){ hide(); if(e.ctrlKey&&e.key==='p') e.preventDefault(); } });
  document.addEventListener('keyup',e=>{ if(e.key==='PrintScreen'){ navigator.clipboard?.writeText('').catch(()=>{}); toast('স্ক্রিনশট নেওয়ার অনুমতি নেই','আপনার নাম ও সময় প্রতিটি পর্দায় ছাপা থাকে।','err'); setTimeout(()=>shield(false),1500); } });
  document.addEventListener('copy',e=>e.preventDefault()); document.addEventListener('dragstart',e=>e.preventDefault());
}

/* ================= PWA ================= */
let deferredPrompt=null;
const installDismissed=()=>{ try{ return +localStorage.getItem('vl-install-x')>Date.now()-7*864e5; }catch(e){ return false; } };
window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); deferredPrompt=e; if(!installDismissed()) $('#installBar').hidden=false; });
window.addEventListener('appinstalled',()=>{ $('#installBar').hidden=true; deferredPrompt=null; });
$('#installBtn').onclick=async()=>{ if(deferredPrompt){ deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; $('#installBar').hidden=true; } else { $('#installBar').hidden=true; } };
$('#installX').onclick=()=>{ $('#installBar').hidden=true; try{localStorage.setItem('vl-install-x',Date.now());}catch(e){} };
const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent), standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
if(isIOS && !standalone && !installDismissed()){ $('#installTxt').textContent='ইনস্টল: Share ⬆️ চাপুন → "Add to Home Screen"'; $('#installBtn').hidden=true; setTimeout(()=>$('#installBar').hidden=false,2500); }
if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(e=>console.warn('SW',e));

/* ================= boot ================= */
(async()=>{
  try{ idb=await openIDB(); }catch(e){ console.warn('IndexedDB unavailable',e); }
  if(!configured){
    showAuth(`${brand('সেটআপ বাকি')}<div class="msg err" style="line-height:1.7">Firebase এখনো যুক্ত করা হয়নি।<br><b>firebase-config.js</b> ফাইলে আপনার Firebase প্রজেক্টের config বসান (README.md দেখুন)।</div>`);
    return;
  }
  if(location.protocol==='file:'){ toast('ওয়েবসাইট হিসেবে খুলুন','লগইন ও ইনস্টল ঠিকমতো চলতে ফাইলটি হোস্ট করে https:// লিংক থেকে খুলুন।','err'); }
  fb.onAuthStateChanged(auth,u=>{ onUser(u).catch(e=>{ console.error(e); renderAuth(fbErr(e)); }); });
  window.__VL={S,ME,get V(){return V},get FILES(){return FILES},runSearch,famOf,ph,sim};
})();
