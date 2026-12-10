// Toetsen voor de directe wachtwoordtoegang. Alleen fictieve gegevens en een gesimuleerde opslag.
// Draaien: node --test scripts/toets-site-toegang.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SITE_ORIGIN, SITE_LOGIN, SESSIE, FORMULIER, TTL, leesSiteConfig, verifierVoor, wachtwoordKlopt,
  maakSiteSessie, geldigeSiteSessie, ipHint, koekje,
} from '../netlify/shared/site-toegang.mjs';
import { reserveren, vrijgeven, PER_IP, VENSTER } from '../netlify/shared/site-limiet.mjs';
import { verwerkInloggen } from '../netlify/shared/site-inlog-handler.mjs';

const SALT = 'a'.repeat(64), SLEUTEL = 'b'.repeat(64), WW = 'fictief-testwachtwoord';
const cfg = { salt: SALT, signingKey: SLEUTEL, verifier: await verifierVoor(WW, SALT) };
const cfgTekst = JSON.stringify(cfg);

function opslag() {
  let data = null, etag = 0;
  return {
    async getWithMetadata() { return data ? { data: JSON.parse(data), etag: String(etag) } : null; },
    async setJSON(k, w, o = {}) {
      if (o.onlyIfNew && data) return { modified: false };
      if (o.onlyIfMatch && (!data || o.onlyIfMatch !== String(etag))) return { modified: false };
      data = JSON.stringify(w); etag++; return { modified: true };
    },
  };
}
const verzoek = (pad, o = {}) => new Request(SITE_ORIGIN + pad, o);
const formulierVerzoek = (wachtwoord, { token = 'c'.repeat(32), origin = SITE_ORIGIN } = {}) => verzoek(SITE_LOGIN, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', origin, 'sec-fetch-site': 'same-origin', cookie: FORMULIER + '=' + token },
  body: new URLSearchParams({ formulier: token, wachtzin: wachtwoord }).toString(),
});
const ctx = { ip: '203.0.113.7' };
const limiet = st => ({ reserveren: h => reserveren(st, h), vrijgeven: h => vrijgeven(st, h) });

test('configuratie: alleen geldige hexwaarden', () => {
  assert.deepEqual(leesSiteConfig(cfgTekst), cfg);
  assert.equal(leesSiteConfig(undefined), null);
  assert.equal(leesSiteConfig('{}'), null);
  assert.equal(leesSiteConfig(JSON.stringify({ ...cfg, salt: 'kort' })), null);
});
test('wachtwoord klopt alleen met de juiste waarde', async () => {
  assert.equal(await wachtwoordKlopt(WW, cfg), true);
  assert.equal(await wachtwoordKlopt(WW + 'x', cfg), false);
  assert.equal(await wachtwoordKlopt('', cfg), false);
  assert.equal(await wachtwoordKlopt('x'.repeat(129), cfg), false);
});
test('sessie: geldig, vervalt, wordt niet geaccepteerd bij knoeien of andere configuratie', async () => {
  const nu = Date.now(), s = await maakSiteSessie(cfg, nu);
  const met = (w, c = cfg, tijd = nu) => geldigeSiteSessie(verzoek('/', { headers: { cookie: SESSIE + '=' + w } }), c, tijd);
  assert.equal(await met(s), true);
  assert.equal(await met(s, cfg, nu + (TTL + 5) * 1000), false);
  assert.equal(await met(s.slice(0, -1) + (s.endsWith('0') ? '1' : '0')), false);
  assert.equal(await met(s, { ...cfg, verifier: 'd'.repeat(64) }), false);
  assert.equal(await met(s, { ...cfg, signingKey: 'e'.repeat(64) }), false);
  assert.equal(await geldigeSiteSessie(verzoek('/'), cfg, nu), false);
  assert.equal(await geldigeSiteSessie(new Request('https://ander.netlify.app/', { headers: { cookie: SESSIE + '=' + s } }), cfg, nu), false);
});
test('koekjes: vaste namen, Secure en HttpOnly', () => {
  assert.match(koekje(SESSIE, 'x', 5), /^__Host-anhl-site=x; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=5$/);
  assert.throws(() => koekje('a2b', 'x', 5));
});
test('limiet: begrenst per afzender, geeft terug en reset na het venster', async () => {
  const st = opslag(), h = await ipHint(cfg, '203.0.113.7'), nu = 1_000_000;
  for (let i = 0; i < PER_IP; i++) assert.equal((await reserveren(st, h, nu)).toegestaan, true);
  const nee = await reserveren(st, h, nu);
  assert.equal(nee.toegestaan, false); assert.ok(nee.wacht > 0);
  await vrijgeven(st, h, nu);
  assert.equal((await reserveren(st, h, nu)).toegestaan, true);
  assert.equal((await reserveren(st, h, nu + VENSTER + 1)).toegestaan, true);
});
test('inloggen: juiste wachtwoord geeft sessie en stuurt naar de startpagina', async () => {
  const r = await verwerkInloggen(formulierVerzoek(WW), ctx, { cfg, limiet: limiet(opslag()) });
  assert.equal(r.status, 303); assert.equal(r.headers.get('location'), '/');
  const koekjes = r.headers.getSetCookie().join('|');
  assert.match(koekjes, /__Host-anhl-site=1\./); assert.match(koekjes, /HttpOnly/);
  const sessie = /__Host-anhl-site=([^;]+)/.exec(koekjes)[1];
  assert.equal(await geldigeSiteSessie(verzoek('/', { headers: { cookie: SESSIE + '=' + sessie } }), cfg), true);
});
test('inloggen: fout wachtwoord, ontbrekende vorm of verkeerde herkomst geven geen sessie', async () => {
  const st = opslag();
  for (const v of [formulierVerzoek('fout'), formulierVerzoek(WW, { origin: 'https://kwaad.example' }),
    verzoek(SITE_LOGIN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE_ORIGIN }, body: 'wachtzin=' + WW }),
    verzoek(SITE_LOGIN)]) {
    const r = await verwerkInloggen(v, ctx, { cfg, limiet: limiet(st) });
    assert.ok([403, 405].includes(r.status), String(r.status));
    assert.doesNotMatch(r.headers.getSetCookie().join('|'), /__Host-anhl-site=1\./);
  }
});
test('inloggen: te veel pogingen geeft 429 met Retry-After en opslagfout geeft 503 zonder sessie', async () => {
  const st = opslag(); let laatste;
  for (let i = 0; i <= PER_IP; i++) laatste = await verwerkInloggen(formulierVerzoek('fout'), ctx, { cfg, limiet: limiet(st) });
  assert.equal(laatste.status, 429); assert.ok(Number(laatste.headers.get('retry-after')) > 0);
  const stuk = { reserveren: async () => { throw new Error('storing'); }, vrijgeven: async () => {} };
  const r = await verwerkInloggen(formulierVerzoek(WW), ctx, { cfg, limiet: stuk });
  assert.equal(r.status, 503); assert.doesNotMatch(r.headers.getSetCookie().join('|'), /__Host-anhl-site=1\./);
  const zonderIp = await verwerkInloggen(formulierVerzoek(WW), {}, { cfg, limiet: limiet(opslag()) });
  assert.equal(zonderIp.status, 503);
});
test('inloggen: zonder configuratie bestaat het pad niet', async () => {
  const r = await verwerkInloggen(formulierVerzoek(WW), ctx, { cfg: null, limiet: limiet(opslag()) });
  assert.equal(r.status, 404);
});

// De poort (edge function), met een nagebootste Netlify-omgeving.
async function poort(omgeving, fetchPas = async () => ({ ok: false })) {
  globalThis.Netlify = { env: { get: k => omgeving[k] } };
  const echteFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: (await fetchPas()).ok }) });
  const mod = await import('../netlify/edge-functions/a2b-poort.js?x=' + Math.random());
  return { handler: mod.default, herstel: () => { globalThis.fetch = echteFetch; } };
}
const pagina = (pad, extra = {}) => verzoek(pad, { headers: { accept: 'text/html', ...extra } });
const koekjes = (o = {}) => ({ cookies: { get: k => o[k] } });

test('poort zonder configuratie: gedrag blijft zoals voor v3.1', async () => {
  const { handler, herstel } = await poort({});
  try {
    const html = await handler(pagina('/'), koekjes());
    assert.equal(html.status, 302); assert.match(html.headers.get('location'), /^https:\/\/edgar-van-gorkum\.netlify\.app\/api\/doorgang/);
    assert.equal((await handler(verzoek('/app.js'), koekjes())).status, 401);
    assert.equal((await handler(verzoek(SITE_LOGIN), koekjes())).status, 401);
  } finally { herstel(); }
});
test('poort met configuratie: loginpagina in plaats van omleiding, bestaande passen blijven werken', async () => {
  const { handler, herstel } = await poort({ ANHL_SITE_AUTH: cfgTekst }, async () => ({ ok: true }));
  try {
    const html = await handler(pagina('/'), koekjes());
    assert.equal(html.status, 200); assert.match(await html.text(), /name="wachtzin"/);
    assert.equal((await handler(verzoek('/app.js'), koekjes())).status, 401);
    assert.equal(await handler(verzoek(SITE_LOGIN, { method: 'POST' }), koekjes()), undefined);
    assert.equal(await handler(pagina('/'), koekjes({ a2b: 'pas' })), undefined);
    const nieuw = await handler(pagina('/?a2b=pas'), koekjes());
    assert.equal(nieuw.status, 302); assert.match(nieuw.headers.get('set-cookie'), /a2b=pas/);
    const s = await maakSiteSessie(cfg);
    assert.equal(await handler(pagina('/', { cookie: SESSIE + '=' + s }), koekjes()), undefined);
    assert.equal(await handler(verzoek('/api/load-data', { headers: { cookie: SESSIE + '=' + s } }), koekjes()), undefined);
    const vals = await handler(pagina('/', { cookie: SESSIE + '=' + s.slice(0, -2) + '00' }), koekjes());
    assert.equal(vals.status, 200);
  } finally { herstel(); }
});
test('poort op een ander adres (preview) negeert de directe toegang', async () => {
  const { handler, herstel } = await poort({ ANHL_SITE_AUTH: cfgTekst });
  try {
    const r = await handler(new Request('https://deploy-preview--autonomie-nhlstenden.netlify.app/', { headers: { accept: 'text/html' } }), koekjes());
    assert.equal(r.status, 302);
  } finally { herstel(); }
});
