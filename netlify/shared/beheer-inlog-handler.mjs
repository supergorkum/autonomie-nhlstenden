// Verwerkt het beheerwachtwoord en geeft een aparte beheersessie. Zie netlify/functions/beheer-inloggen.mjs.
import { BEHEER, BEHEER_TTL, ipHint, koekje, leesKleineBody, maakBeheerSessie, noCache, zelfdePagina } from './site-toegang.mjs';
import { beheerWachtwoordKlopt } from './beheer-poort.mjs';

const json = (status, obj, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { ...noCache, 'Content-Type': 'application/json', ...extra } });

export async function verwerkBeheerLogin(req, context, { cfg, limiet, wachtwoordKlopt = beheerWachtwoordKlopt }) {
  if (!cfg) return new Response(null, { status: 404, headers: noCache });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...noCache, Allow: 'POST' } });
  if (!zelfdePagina(req) || req.headers.get('sec-fetch-site') === 'cross-site') return json(403, { error: 'Niet toegestaan' });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') || '')) return json(400, { error: 'Ongeldig verzoek' });
  const body = await leesKleineBody(req, 1024);
  let wachtwoord;
  try { wachtwoord = JSON.parse(body ?? '').wachtwoord; } catch { return json(400, { error: 'Ongeldig verzoek' }); }
  const ip = context?.ip;
  if (typeof ip !== 'string' || !ip || ip.length > 80) return json(503, { error: 'Tijdelijk niet beschikbaar' });
  try {
    const hint = await ipHint(cfg, 'beheer:' + ip);
    const rem = await limiet.reserveren(hint);
    if (!rem.toegestaan) return json(429, { error: 'Te veel pogingen' }, { 'Retry-After': String(rem.wacht) });
    if (!await wachtwoordKlopt(wachtwoord)) return json(401, { error: 'Onjuist wachtwoord' });
    try { await limiet.vrijgeven(hint); } catch { /* vervalt vanzelf */ }
    const h = { 'Set-Cookie': koekje(BEHEER, await maakBeheerSessie(cfg), BEHEER_TTL) };
    return json(200, { ok: true }, h);
  } catch {
    return json(503, { error: 'Tijdelijk niet beschikbaar' });
  }
}

