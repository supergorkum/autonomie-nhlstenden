import { SESSIE, FORMULIER, TTL, ipHint, koekje, leesCookie, leesKleineBody, maakSiteSessie, noCache, siteInlogpagina, wachtwoordKlopt, zelfdePagina } from './site-toegang.mjs';

const probleem = 'Inloggen is niet gelukt. Controleer het wachtwoord en probeer opnieuw.';
// cfg: leesSiteConfig(...) of null. limiet: { reserveren(hint), vrijgeven(hint) }.
export async function verwerkInloggen(req, context, { cfg, limiet }) {
  if (!cfg) return new Response(null, { status: 404, headers: noCache });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...noCache, Allow: 'POST' } });
  if (!zelfdePagina(req)) return siteInlogpagina(probleem, 403);
  if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers.get('content-type') || '')) return siteInlogpagina(probleem, 400);
  const body = await leesKleineBody(req, 1024);
  if (body === null) return siteInlogpagina(probleem, 400);
  const velden = new URLSearchParams(body);
  const token = leesCookie(req, FORMULIER);
  if (!/^[a-f0-9]{32}$/.test(token) || velden.getAll('formulier').length !== 1 ||
      velden.get('formulier') !== token || velden.getAll('wachtzin').length !== 1) return siteInlogpagina(probleem, 403);
  const ip = context?.ip;
  if (typeof ip !== 'string' || !ip || ip.length > 80) return siteInlogpagina('Inloggen is tijdelijk niet beschikbaar.', 503);
  try {
    const hint = await ipHint(cfg, ip);
    const rem = await limiet.reserveren(hint);
    if (!rem.toegestaan) return siteInlogpagina('Te veel pogingen. Probeer het over een paar minuten opnieuw.', 429, { 'Retry-After': String(rem.wacht) });
    if (!await wachtwoordKlopt(velden.get('wachtzin'), cfg)) return siteInlogpagina(probleem, 403);
    try { await limiet.vrijgeven(hint); } catch { /* de reservering vervalt vanzelf */ }
    const h = new Headers({ ...noCache, Location: '/' });
    h.append('Set-Cookie', koekje(SESSIE, await maakSiteSessie(cfg), TTL));
    h.append('Set-Cookie', koekje(FORMULIER, '', 0));
    return new Response(null, { status: 303, headers: h });
  } catch {
    return siteInlogpagina('Inloggen is tijdelijk niet beschikbaar.', 503);
  }
}
