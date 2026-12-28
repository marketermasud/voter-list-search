// প্রার্থীর সাইট: /p/<ঠিকানা> — একই slip.html, শুধু শিরোনাম ও শেয়ারের ছবি প্রার্থী অনুযায়ী বসে
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const page = await env.ASSETS.fetch(new URL('/slip', url));
  let c = null;
  try { c = await env.DB.prepare(`SELECT slug,name,symbol,updated FROM candidates WHERE slug=? AND live=1`).bind(String(params.slug)).first(); } catch { /* পেজ নিজেই বার্তা দেখাবে */ }
  const res = new Response(page.body, page);
  res.headers.set('cache-control', 'no-cache');
  if (!c) return res;
  const title = `${c.name} | ভোটার স্লিপ`, set = v => ({ element: e => { e.setAttribute('content', v); } });
  return new HTMLRewriter()
    .on('title', { element: e => { e.setInnerContent(title); } })
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:image"]', set(`${url.origin}/api/img?c=${c.slug}&t=photo&v=${c.updated}`))
    .transform(res);
}
