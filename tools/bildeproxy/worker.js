// ViddeMails bildeproxy (Cloudflare Worker, bilder.mtn-reg.no): henter et bilde fra nettet for ViddeMail, så avsenderen
// av en e-post ser Cloudflares adresse og ikke brukerens. Bare bilder (image/*), høyst 15 MB, uten informasjonskapsler
// eller henvisning, og aldri adresser i lokale nett. Bildet mellomlagres hos Cloudflare i et døgn.
// Legges ut med tools/bildeproxy/legg-ut.sh.
const MAKS = 15 * 1024 * 1024;
const LOKALT = /^(localhost|0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|\[?fe80:)/i;

export default {
  async fetch(req, _env, ctx) {
    const u = new URL(req.url);
    if (req.method !== 'GET' || u.pathname !== '/b') return new Response('', { status: 404 });
    let mal;
    try { mal = new URL(u.searchParams.get('u') || ''); } catch { return new Response('', { status: 400 }); }
    if ((mal.protocol !== 'https:' && mal.protocol !== 'http:') || LOKALT.test(mal.hostname) || /\.(local|internal|lan)$/i.test(mal.hostname)) return new Response('', { status: 403 });

    const cache = caches.default;
    const nokkel = new Request(new URL(`/__lager/${encodeURIComponent(mal.toString())}`, req.url).toString());
    const lagret = await cache.match(nokkel);
    if (lagret) return lagret;

    let r;
    try { r = await fetch(mal.toString(), { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ViddeMail-bildeproxy)', Accept: 'image/*' }, redirect: 'follow' }); }
    catch { return new Response('', { status: 502 }); }
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!r.ok || !type.startsWith('image/')) return new Response('', { status: 415 });
    if (Number(r.headers.get('content-length') || 0) > MAKS) return new Response('', { status: 413 });
    const data = await r.arrayBuffer();
    if (data.byteLength > MAKS) return new Response('', { status: 413 });

    const ut = new Response(data, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
    ctx.waitUntil(cache.put(nokkel, ut.clone()));
    return ut;
  },
};
