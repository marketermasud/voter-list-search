import { json, Err, setup, rand, requireAdmin, limit, candidate, publicCand, search, slip, log, logs } from '../../server/lib.js';

const S = (v, n) => String(v ?? '').trim().slice(0, n);
const IMG = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

export async function onRequest({ request: req, env, params, waitUntil }) {
  try {
    const db = env.DB, path = (params.path || []).join('/'), url = new URL(req.url), p = url.searchParams, m = req.method;
    if (!db) throw new Err('no-db', 503);
    const body = async () => { try { return await req.json(); } catch { throw new Err('তথ্য ঠিকভাবে আসেনি।'); } };

    /* ===== ভোটারের জন্য ===== */
    if (m === 'GET' && path === 'site') return json(publicCand(await candidate(db, p.get('c'), p.get('k'))));
    if (m === 'GET' && path === 'img') {
      const r = await db.prepare(`SELECT type,d FROM images WHERE slug=? AND kind=?`).bind(S(p.get('c'), 40), S(p.get('t'), 10)).first();
      if (!r) return new Response('', { status: 404 });
      return new Response(Uint8Array.from(atob(r.d), ch => ch.charCodeAt(0)), { headers: { 'content-type': r.type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
    }
    if (m === 'POST' && path === 'search') {
      const q = await body(), c = await candidate(db, q.c, q.pk);
      await limit(db, req, 's');
      const { how, ...r } = await search(db, c, q);
      waitUntil(log(db, req, c, q.dev, 's', how, r.list.length || r.broad).catch(e => console.error(e)));
      return json(r);
    }
    if (m === 'POST' && path === 'slip') {
      const q = await body(), c = await candidate(db, q.c, q.pk);
      await limit(db, req, 'v');
      const r = await slip(db, c, q);
      waitUntil(log(db, req, c, q.dev, 'v', '', 1).catch(e => console.error(e)));
      return json(r);
    }

    /* ===== অ্যাডমিন ===== */
    if (!path.startsWith('admin/')) throw new Err('পাওয়া যায়নি।', 404);
    await requireAdmin(req, env);
    const act = path.slice(6);
    if (m === 'GET' && act === 'state') {
      await setup(db);
      const [u, c, i] = await db.batch([db.prepare(`SELECT * FROM unions ORDER BY name`), db.prepare(`SELECT * FROM candidates ORDER BY name`), db.prepare(`SELECT slug,kind FROM images`)]);
      return json({ unions: u.results.map(x => ({ ...x, areas: JSON.parse(x.areas || '[]'), centers: JSON.parse(x.centers || '{}') })),
        candidates: c.results.map(x => ({ ...x, wards: JSON.parse(x.wards || '[]'), imgs: i.results.filter(y => y.slug === x.slug).map(y => y.kind) })) });
    }
    if (m === 'GET' && act === 'logs') return json(await logs(db, p));

    if (m === 'POST' && act === 'buckets') {                      // বড় বডি, তাই এখানে পার্স না করে D1-কেই দেওয়া হয়
      const text = await req.text(), v = Number(p.get('v'));
      if (!Number.isInteger(v) || text.length > 1900000) throw new Err('ভুল অংশ।');
      await db.prepare(`INSERT OR REPLACE INTO buckets(u,v,k,n,d) SELECT ?1,?2,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?3)`).bind(S(p.get('u'), 40), v, text).run();
      return json({ ok: 1 });
    }
    if (m === 'POST' && act === 'union') {                        // সব অংশ ওঠার পরে নতুন সংস্করণ চালু, পুরনোটা মোছা
      const q = await body(), id = S(q.id, 40), v = Number(q.v);
      const n = await db.prepare(`SELECT COUNT(*) n FROM buckets WHERE u=? AND v=?`).bind(id, v).first('n');
      if (!id || !n || n !== q.buckets) throw new Err('সব অংশ ওঠেনি। আবার চেষ্টা করুন।');
      await db.batch([
        db.prepare(`INSERT INTO unions(id,district,upazila,name,v,count,areas,updated) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET v=excluded.v,count=excluded.count,areas=excluded.areas,updated=excluded.updated`)
          .bind(id, S(q.district, 80), S(q.upazila, 80), S(q.name, 80), v, Number(q.count) || 0, JSON.stringify(q.areas || []), Number(q.src) || 0),
        db.prepare(`DELETE FROM buckets WHERE u=? AND v<>?`).bind(id, v)]);
      return json({ ok: 1 });
    }
    if (m === 'POST' && act === 'union-info') {
      const q = await body(), c = {};
      for (const [k, v] of Object.entries(q.centers || {})) if (S(v, 160)) c[S(k, 40)] = S(v, 160);
      await db.prepare(`UPDATE unions SET vote_date=?, centers=? WHERE id=?`).bind(S(q.voteDate, 60), JSON.stringify(c), S(q.id, 40)).run();
      return json({ ok: 1 });
    }
    if (m === 'DELETE' && act === 'union') {
      const id = S(p.get('id'), 40);
      if (await db.prepare(`SELECT 1 x FROM candidates WHERE u=?`).bind(id).first()) throw new Err('এই ইউনিয়নে প্রার্থী আছে। আগে প্রার্থী মুছুন।');
      await db.batch([db.prepare(`DELETE FROM buckets WHERE u=?`).bind(id), db.prepare(`DELETE FROM unions WHERE id=?`).bind(id)]);
      return json({ ok: 1 });
    }
    if (m === 'POST' && act === 'candidate') {
      const q = await body(), slug = S(q.slug, 40).toLowerCase(), name = S(q.name, 80);
      if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug)) throw new Err('ঠিকানায় শুধু ইংরেজি ছোট অক্ষর, সংখ্যা ও - দিন।');
      if (!name) throw new Err('প্রার্থীর নাম দিন।');
      const post = ['chairman', 'member', 'reserved'].includes(q.post) ? q.post : 'chairman';
      const un = await db.prepare(`SELECT areas FROM unions WHERE id=?`).bind(S(q.u, 40)).first();
      if (!un) throw new Err('আগে ইউনিয়ন বেছে নিন।');
      const have = new Set(JSON.parse(un.areas).map(a => a.ward));
      const wards = post === 'chairman' ? [] : [...new Set((q.wards || []).map(String))].filter(w => have.has(w));
      if (post === 'member' && wards.length !== 1) throw new Err('মেম্বারের জন্য একটি ওয়ার্ড বেছে নিন।');
      if (post === 'reserved' && !wards.length) throw new Err('সংরক্ষিত আসনের ওয়ার্ডগুলো বেছে নিন।');
      const old = await db.prepare(`SELECT pk FROM candidates WHERE slug=?`).bind(slug).first();
      if (q.isNew && old) throw new Err('এই ঠিকানা আগেই নেওয়া হয়েছে।');
      const st = [db.prepare(`INSERT OR REPLACE INTO candidates(slug,name,post,wards,u,headline,subline,postline,symbol,slogan,theme,live,pk,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(slug, name, post, JSON.stringify(wards), S(q.u, 40), S(q.headline, 120), S(q.subline, 120), S(q.postline, 120), S(q.symbol, 40), S(q.slogan, 120), Math.min(3, Math.max(0, q.theme | 0)), q.live ? 1 : 0, old?.pk || rand(8), Date.now())];
      for (const kind of ['photo', 'symbol']) {
        const d = q.images?.[kind]; if (!d) continue;
        const x = d.match(IMG); if (!x || x[2].length > 900000) throw new Err('ছবিটা নেওয়া যাচ্ছে না। JPG বা PNG দিন।');
        st.push(db.prepare(`INSERT OR REPLACE INTO images VALUES(?,?,?,?)`).bind(slug, kind, x[1], x[2]));
      }
      await db.batch(st);
      return json({ ok: 1 });
    }
    if (m === 'POST' && act === 'live') {
      const q = await body();
      await db.prepare(`UPDATE candidates SET live=? WHERE slug=?`).bind(q.live ? 1 : 0, S(q.slug, 40)).run();
      return json({ ok: 1 });
    }
    if (m === 'DELETE' && act === 'candidate') {
      const s = S(p.get('slug'), 40);
      await db.batch([db.prepare(`DELETE FROM candidates WHERE slug=?`).bind(s), db.prepare(`DELETE FROM images WHERE slug=?`).bind(s)]);
      return json({ ok: 1 });
    }
    throw new Err('পাওয়া যায়নি।', 404);
  } catch (e) {
    if (e instanceof Err) return json({ error: e.message }, e.status);
    if (/no such table/.test(e?.message || '')) return json({ error: 'সিস্টেম এখনো চালু হয়নি।' }, 503);
    console.error(e); return json({ error: 'সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।' }, 500);
  }
}
