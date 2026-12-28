// স্লিপ সিস্টেমের সার্ভার অংশ (Cloudflare Pages Functions + D1)। D1 binding-এর নাম: DB
import { ph, sim, skels, toEn } from '../phon.js';

const FIRESTORE = 'https://firestore.googleapis.com/v1/projects/voter-list-search/databases/(default)/documents';
export const LIMITS = { perHour: 300, scan: 1800, results: 10, keepDays: 90 };

export const json = (d, status = 200, h = {}) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...h } });
export class Err extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS unions(id TEXT PRIMARY KEY, district TEXT, upazila TEXT, name TEXT, v INTEGER, count INTEGER, areas TEXT, vote_date TEXT DEFAULT '', centers TEXT DEFAULT '{}', updated INTEGER)`,
  `CREATE TABLE IF NOT EXISTS buckets(u TEXT, v INTEGER, k TEXT, n INTEGER, d TEXT, PRIMARY KEY(u,v,k)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS candidates(slug TEXT PRIMARY KEY, name TEXT, post TEXT, wards TEXT, u TEXT, headline TEXT, subline TEXT, postline TEXT, symbol TEXT, slogan TEXT, theme INTEGER, live INTEGER, pk TEXT, updated INTEGER)`,
  `CREATE TABLE IF NOT EXISTS images(slug TEXT, kind TEXT, type TEXT, d TEXT, PRIMARY KEY(slug,kind))`,
  `CREATE TABLE IF NOT EXISTS devices(id INTEGER PRIMARY KEY, dev TEXT UNIQUE, ua TEXT)`,
  `CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, ts INTEGER, c TEXT, u TEXT, dev INTEGER, kind TEXT, how TEXT, found INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ev_ts ON events(ts)`,
  `CREATE TABLE IF NOT EXISTS rl(k TEXT PRIMARY KEY, n INTEGER, exp INTEGER)`,
];
export async function setup(db) {
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  await db.prepare(`INSERT OR IGNORE INTO settings VALUES('secret',?)`).bind(rand(32)).run();
}
export const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

/* ---------- অ্যাডমিন যাচাই: Firebase টোকেন দিয়ে admins/{uid} পড়া যায় কি না ---------- */
const okTokens = new Map();
export async function requireAdmin(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!t) throw new Err('আবার লগইন করুন।', 401);
  if ((okTokens.get(t) || 0) > Date.now()) return;
  let uid = '';
  try { uid = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch { /* নিচে আটকাবে */ }
  if (!/^[A-Za-z0-9]{10,128}$/.test(uid || '')) throw new Err('আবার লগইন করুন।', 401);
  // টোকেন আসল কি না Firestore নিজেই যাচাই করে; ভুয়া হলে 401/403 দেয়
  const r = await fetch(`${env.FIRESTORE_BASE || FIRESTORE}/admins/${uid}`, { headers: { authorization: 'Bearer ' + t } });
  if (!r.ok) throw new Err('শুধু অ্যাডমিন এটা করতে পারবেন।', 403);
  if (okTokens.size > 50) okTokens.clear();
  okTokens.set(t, Date.now() + 60000);
}

/* ---------- সই ও সীমা ---------- */
let secretCache = '';
async function hmac(db, text) {
  secretCache ||= (await db.prepare(`SELECT v FROM settings WHERE k='secret'`).first())?.v || '';
  if (!secretCache) throw new Err('সিস্টেম এখনো চালু হয়নি।', 503);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secretCache), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
const sign = async (db, text) => [...(await hmac(db, text)).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
export async function limit(db, req, kind) {
  const hour = Math.floor(Date.now() / 3600000);
  // আইপি নিজে রাখা হয় না, শুধু প্রতি ঘণ্টায় বদলে যাওয়া একটা সংকেত
  const k = await sign(db, `rl|${kind}|${hour}|${req.headers.get('cf-connecting-ip') || ''}`);
  const r = await db.prepare(`INSERT INTO rl VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n`).bind(k, Date.now() + 7200000).first();
  if (r.n > LIMITS.perHour) throw new Err('অনেকবার সার্চ হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।', 429);
}

/* ---------- প্রার্থী ---------- */
export async function candidate(db, slug, pk) {
  const c = await db.prepare(`SELECT c.*, u.name AS uname, u.v AS uv, u.areas, u.vote_date, u.centers FROM candidates c LEFT JOIN unions u ON u.id=c.u WHERE c.slug=?`).bind(String(slug || '')).first();
  if (!c) throw new Err('এই ঠিকানায় কোনো সাইট নেই।', 404);
  if (!c.live && !(pk && pk === c.pk)) throw new Err('এই সাইট এখন বন্ধ আছে।', 403);
  if (!c.uv) throw new Err('এই ইউনিয়নের তালিকা এখনো প্রস্তুত হয়নি।', 503);
  c.areas = JSON.parse(c.areas); c.centers = JSON.parse(c.centers || '{}'); c.wards = JSON.parse(c.wards || '[]');
  const all = [...new Set(c.areas.map(a => a.ward))].sort((a, b) => a - b);
  c.openWards = c.wards.length ? all.filter(w => c.wards.includes(w)) : all;
  return c;
}
export const publicCand = c => ({ slug: c.slug, name: c.name, post: c.post, wards: c.wards, union: c.uname, headline: c.headline, subline: c.subline, postline: c.postline, symbol: c.symbol, slogan: c.slogan, theme: c.theme, v: c.updated, voteDate: c.vote_date, openWards: c.openWards });

/* ---------- সার্চ ----------
   রেকর্ড: [নাম, পিতা/স্বামী, স্বামী?১:০, ওয়ার্ড, এলাকা কোড, লিঙ্গ, ক্রমিক, ভোটার নং, জন্ম, নামের উচ্চারণ, পিতার উচ্চারণ] */
export async function search(db, c, q) {
  const np = ph(String(q.name || '').slice(0, 80)), fp = ph(String(q.father || '').slice(0, 80));
  const rawDob = toEn(q.dob).trim();
  let dob = '';
  if (rawDob) {
    const m = rawDob.match(/^(\d{1,2})\D+(\d{1,2})\D+(\d{4})$/) || rawDob.match(/^(\d{2})(\d{2})(\d{4})$/);
    if (!m) throw new Err('জন্ম তারিখ এভাবে লিখুন: ১৫/০৩/১৯৮৫');
    dob = `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
  }
  if (np.length < 2 && fp.length < 2 && !dob) throw new Err('নাম, পিতা বা স্বামীর নাম, অথবা জন্ম তারিখের যেকোনো একটি লিখুন।');
  const ward = toEn(q.ward).trim();
  if (ward && !c.openWards.includes(ward)) throw new Err('এই ওয়ার্ড এখানে নেই।');
  const wards = ward ? [ward] : c.openWards;
  const how = (np.length > 1 ? 'n' : '') + (fp.length > 1 ? 'f' : '') + (dob ? 'd' : '');

  const groups = dob ? [['d' + dob.slice(6) + dob.slice(3, 5)]]
    : [...(np.length > 1 ? skels(np).map(s => wards.map(w => `n${s}${w}`)) : []), ...(fp.length > 1 ? skels(fp).map(s => wards.map(w => `f${s}${w}`)) : [])].slice(0, 8);
  const keys = groups.flat(), marks = a => a.map(() => '?').join(',');
  const sizes = new Map((await db.prepare(`SELECT k,n FROM buckets WHERE u=? AND v=? AND k IN (${marks(keys)})`).bind(c.u, c.uv, ...keys).all()).results.map(r => [r.k, r.n]));
  // সবচেয়ে কম লোক আছে এমন শব্দটা দিয়ে খোঁজা হয়
  const best = groups.map(g => ({ g: g.filter(k => sizes.has(k)), n: g.reduce((a, k) => a + (sizes.get(k) || 0), 0) })).filter(x => x.n).sort((a, b) => a.n - b.n)[0];
  if (!best) return { how, list: [] };
  if (best.n > LIMITS.scan) return { how, list: [], broad: true };
  const rows = (await db.prepare(`SELECT k,d FROM buckets WHERE u=? AND v=? AND k IN (${marks(best.g)})`).bind(c.u, c.uv, ...best.g).all()).results;
  const W = new Set(wards), hits = [];
  for (const row of rows) JSON.parse(row.d).forEach((r, i) => {
    if (!W.has(r[3]) || (dob && r[8] !== dob)) return;
    let s = 1;
    if (np.length > 1) { const x = sim(np, r[9]); if (x < .72) return; s *= x; }
    if (fp.length > 1) { const x = sim(fp, r[10]); if (x < .72) return; s *= x; }
    hits.push({ s, r, k: row.k, i });
  });
  hits.sort((a, b) => b.s - a.s || a.r[6] - b.r[6]);
  const exact = hits.filter(h => h.s >= .85);
  const use = exact.length ? exact.concat(hits.filter(h => h.s < .85).slice(0, 3)) : hits;
  const names = new Map(c.areas.map(a => [a.code, a.name]));
  const list = [];
  for (const h of use.slice(0, LIMITS.results)) list.push({ name: h.r[0], father: h.r[1], husband: h.r[2], ward: h.r[3], area: names.get(h.r[4]) || '', k: h.k, i: h.i, sig: await sign(db, `${c.u}|${c.uv}|${h.k}|${h.i}`) });
  return { how, list, more: use.length > LIMITS.results };
}
export async function slip(db, c, q) {
  const k = String(q.k || ''), i = Number(q.i);
  if (!Number.isInteger(i) || q.sig !== await sign(db, `${c.u}|${c.uv}|${k}|${i}`)) throw new Err('আবার সার্চ করুন।', 403);
  const row = await db.prepare(`SELECT d FROM buckets WHERE u=? AND v=? AND k=?`).bind(c.u, c.uv, k).first();
  const r = row && JSON.parse(row.d)[i];
  if (!r || !c.openWards.includes(r[3])) throw new Err('আবার সার্চ করুন।', 404);
  const a = c.areas.find(x => x.code === r[4]) || {};
  return { name: r[0], father: r[1], husband: r[2], ward: r[3], areaCode: r[4], area: a.name || '', gender: r[5], serial: r[6], voterNo: r[7], center: c.centers[`${r[4]}|${r[5]}`] || c.centers[r[4]] || '', voteDate: c.vote_date || '' };
}

/* ---------- লগ: নাম বা কোন ভোটার, তা রাখা হয় না ---------- */
export function device(ua = '') {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'অন্যান্য';
  const br = /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook' : /EdgA?\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'অন্যান্য';
  return os + ', ' + br;
}
export async function log(db, req, c, dev, kind, how, found) {
  if (!c.live) return;                                             // প্রিভিউ গোনা হয় না
  dev = /^[a-f0-9]{16,40}$/.test(dev || '') ? dev : 'x' + rand(8);
  const d = await db.prepare(`INSERT INTO devices(dev,ua) VALUES(?,?) ON CONFLICT(dev) DO UPDATE SET ua=excluded.ua RETURNING id`).bind(dev, device(req.headers.get('user-agent') || '')).first();
  await db.prepare(`INSERT INTO events(ts,c,u,dev,kind,how,found) VALUES(?,?,?,?,?,?,?)`).bind(Date.now(), c.slug, c.u, d.id, kind, how, found ? 1 : 0).run();
}
export async function logs(db, p) {
  const days = Math.min(90, Math.max(1, +p.get('days') || 7)), now = Date.now();
  await db.batch([db.prepare(`DELETE FROM rl WHERE exp<?`).bind(now), db.prepare(`DELETE FROM events WHERE ts<?`).bind(now - LIMITS.keepDays * 864e5)]);
  const cond = ['ts>?'], args = [now - days * 864e5];
  if (p.get('c')) { cond.push('c=?'); args.push(p.get('c')); }
  if (p.get('u')) { cond.push('e.u=?'); args.push(p.get('u')); }
  const w = cond.join(' AND '), run = sql => db.prepare(sql).bind(...args);
  const [t, bc, bh, dv] = await db.batch([
    run(`SELECT COUNT(DISTINCT dev) devices, COALESCE(SUM(kind='s'),0) searches, COALESCE(SUM(kind='v'),0) views, COALESCE(SUM(kind='s' AND found=0),0) missed FROM events e WHERE ${w}`),
    run(`SELECT c, SUM(kind='s') searches, SUM(kind='v') views, COUNT(DISTINCT dev) devices FROM events e WHERE ${w} GROUP BY c ORDER BY 2 DESC`),
    run(`SELECT how, COUNT(*) n FROM events e WHERE ${w} AND kind='s' GROUP BY how ORDER BY n DESC`),
    run(`SELECT e.dev id, d.ua, c, e.u, SUM(kind='s') searches, SUM(kind='v') views, GROUP_CONCAT(DISTINCT CASE WHEN kind='s' THEN how END) how, MAX(ts) last FROM events e JOIN devices d ON d.id=e.dev WHERE ${w} GROUP BY e.dev,c,e.u ORDER BY last DESC LIMIT 200`),
  ]);
  return { total: t.results[0], byCand: bc.results, byHow: bh.results, devices: dv.results };
}
