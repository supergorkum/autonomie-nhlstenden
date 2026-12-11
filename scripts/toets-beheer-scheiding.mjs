// Toetsen voor de server-side scheiding van beheerrechten. Alleen fictieve gegevens en een nagebootste opslag.
// Draaien: node --test scripts/toets-beheer-scheiding.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SITE_ORIGIN, SESSIE, BEHEER, BEHEER_TTL, verifierVoor, maakSiteSessie, maakBeheerSessie, geldigeBeheerSessie } from '../netlify/shared/site-toegang.mjs';
import { beheerVereist, beheerWachtwoordKlopt, BEHEER_SLOT } from '../netlify/shared/beheer-poort.mjs';
import { verwerkBeheerLogin } from '../netlify/shared/beheer-inlog-handler.mjs';
import { reserveren, vrijgeven, PER_IP } from '../netlify/shared/site-limiet.mjs';

const SALT = 'a'.repeat(64), SLEUTEL = 'b'.repeat(64);
const cfg = { salt: SALT, signingKey: SLEUTEL, verifier: await verifierVoor('fictief-site-ww', SALT) };
const cfgTekst = JSON.stringify(cfg);
const TESTSLOT = (() => { // fictief beheerwachtwoord, snel (weinig rondes)
  return { zout: 'c'.repeat(32), rondes: 1000, hash: '' };
})();
{
  const sleutel = await crypto.subtle.importKey('raw', new TextEncoder().encode('fictief-beheer-ww'), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(TESTSLOT.zout.match(/../g), h => parseInt(h, 16)), iterations: 1000 }, sleutel, 256);
  TESTSLOT.hash = [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const klopt = w => beheerWachtwoordKlopt(w, TESTSLOT);
const verzoek = (pad, o = {}) => new Request(SITE_ORIGIN + pad, o);
const metKoek = (naam, w) => ({ headers: { cookie: naam + '=' + w } });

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
const limiet = st => ({ reserveren: h => reserveren(st, h), vrijgeven: h => vrijgeven(st, h) });
const login = (wachtwoord, o = {}) => verzoek('/api/beheer-inloggen', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: SITE_ORIGIN, 'sec-fetch-site': 'same-origin', ...(o.headers || {}) },
  body: JSON.stringify({ wachtwoord }),
});

test('de hash in de server is dezelfde als in src/App.jsx', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const m = /const BEHEER_SLOT = \{ zout: "([a-f0-9]+)", rondes: (\d+), hash: "([a-f0-9]+)" \}/.exec(app);
  assert.deepEqual({ zout: m[1], rondes: Number(m[2]), hash: m[3] }, BEHEER_SLOT);
});
test('zonder geldige ANHL_SITE_AUTH faalt dicht: geen beheersessie, dus 403', async () => {
  for (const env of [undefined, 'ongeldig', '{}']) {
    const r = await beheerVereist(verzoek('/api/restore-backup', { method: 'POST', headers: { 'x-api-token': 'iets' } }), env);
    assert.equal(r.status, 403);
  }
});
test('met ANHL_SITE_AUTH: token of siteSessie alleen geeft geen beheer (403)', async () => {
  const zonder = await beheerVereist(verzoek('/api/restore-backup', { method: 'POST', headers: { 'x-api-token': 'iets' } }), cfgTekst);
  assert.equal(zonder.status, 403);
  const site = await maakSiteSessie(cfg);
  const metSite = await beheerVereist(verzoek('/api/force-backup', metKoek(SESSIE, site)), cfgTekst);
  assert.equal(metSite.status, 403);
  // een siteSessie in het beheerkoekje telt ook niet
  const verkeerd = await beheerVereist(verzoek('/api/force-backup', metKoek(BEHEER, site)), cfgTekst);
  assert.equal(verkeerd.status, 403);
});
test('met een geldige beheersessie mag het wel; verlopen, geknoeid of andere sleutel niet', async () => {
  const nu = Date.now(), b = await maakBeheerSessie(cfg, nu);
  assert.equal(await beheerVereist(verzoek('/x', metKoek(BEHEER, b)), cfgTekst), null);
  const geld = (w, c = cfg, t = nu) => geldigeBeheerSessie(verzoek('/x', metKoek(BEHEER, w)), c, t);
  assert.equal(await geld(b, cfg, nu + (BEHEER_TTL + 5) * 1000), false);
  assert.equal(await geld(b.slice(0, -1) + (b.endsWith('0') ? '1' : '0')), false);
  assert.equal(await geld(b, { ...cfg, signingKey: 'd'.repeat(64) }), false);
  assert.equal(await geld(b, { ...cfg, verifier: 'e'.repeat(64) }), false);
});
test('beheerwachtwoord: juiste wel, rest niet', async () => {
  assert.equal(await klopt('fictief-beheer-ww'), true);
  assert.equal(await klopt('fictief-site-ww'), false);
  assert.equal(await klopt(''), false);
  assert.equal(await klopt(undefined), false);
});
test('beheerlogin: juist wachtwoord geeft beheerkoek, verder niets; sitewachtwoord geeft het niet', async () => {
  const st = opslag(), ctx = { ip: '203.0.113.9' };
  const ok = await verwerkBeheerLogin(login('fictief-beheer-ww'), ctx, { cfg, limiet: limiet(st), wachtwoordKlopt: klopt });
  assert.equal(ok.status, 200);
  const koek = ok.headers.get('set-cookie');
  assert.match(koek, /^__Host-anhl-beheer=1\./); assert.match(koek, /HttpOnly/); assert.match(koek, /Secure/); assert.match(koek, /SameSite=Strict/);
  const w = /__Host-anhl-beheer=([^;]+)/.exec(koek)[1];
  assert.equal(await beheerVereist(verzoek('/x', metKoek(BEHEER, w)), cfgTekst), null);
  const fout = await verwerkBeheerLogin(login('fictief-site-ww'), ctx, { cfg, limiet: limiet(st), wachtwoordKlopt: klopt });
  assert.equal(fout.status, 401); assert.equal(fout.headers.get('set-cookie'), null);
});
test('beheerlogin: verkeerde herkomst, geen JSON, geen config, geen ip, opslagfout en te veel pogingen', async () => {
  const st = opslag(), ctx = { ip: '203.0.113.9' }, o = { cfg, limiet: limiet(st), wachtwoordKlopt: klopt };
  assert.equal((await verwerkBeheerLogin(login('x', { headers: { origin: 'https://kwaad.example' } }), ctx, o)).status, 403);
  assert.equal((await verwerkBeheerLogin(login('x', { headers: { 'sec-fetch-site': 'cross-site' } }), ctx, o)).status, 403);
  assert.equal((await verwerkBeheerLogin(login('x', { headers: { 'content-type': 'text/plain' } }), ctx, o)).status, 400);
  assert.equal((await verwerkBeheerLogin(verzoek('/api/beheer-inloggen'), ctx, o)).status, 405);
  assert.equal((await verwerkBeheerLogin(login('x'), ctx, { ...o, cfg: null })).status, 404);
  assert.equal((await verwerkBeheerLogin(login('fictief-beheer-ww'), {}, o)).status, 503);
  const stuk = { reserveren: async () => { throw new Error('storing'); }, vrijgeven: async () => {} };
  const r503 = await verwerkBeheerLogin(login('fictief-beheer-ww'), ctx, { ...o, limiet: stuk });
  assert.equal(r503.status, 503); assert.equal(r503.headers.get('set-cookie'), null);
  let laatste;
  for (let i = 0; i <= PER_IP; i++) laatste = await verwerkBeheerLogin(login('fout'), ctx, o);
  assert.equal(laatste.status, 429);
});

// De echte functiebestanden, met fictieve opslag: hier gaat het om wie erdoor komt.
async function functie(naam, omgeving) {
  Object.assign(process.env, omgeving);
  return (await import('../netlify/functions/' + naam + '.mjs?x=' + Math.random())).default;
}
const bestaat = () => import('@netlify/blobs').then(() => true, () => false);
test('functiebestanden: restore- en force-backup weigeren zonder beheersessie, vóór elke opslagactie', async t => {
  if (!await bestaat()) return t.skip('@netlify/blobs niet geïnstalleerd in deze map');
  const omg = { APP_API_TOKEN: 'fictief-token', ANHL_SITE_AUTH: cfgTekst };
  const tokenKop = { 'x-api-token': 'fictief-token' };
  for (const [naam, methode] of [['restore-backup', 'POST'], ['force-backup', 'POST']]) {
    const f = await functie(naam, omg);
    const zonder = await f(verzoek('/api/' + naam, { method: methode, headers: tokenKop, body: methode === 'POST' ? JSON.stringify({ key: 'backup:x' }) : undefined }));
    assert.equal(zonder.status, 403, naam);
    const site = await maakSiteSessie(cfg);
    const metSite = await f(verzoek('/api/' + naam, { method: methode, headers: { ...tokenKop, cookie: SESSIE + '=' + site }, body: JSON.stringify({ key: 'backup:x' }) }));
    assert.equal(metSite.status, 403, naam + ' met sitesessie');
    const nietToken = await f(verzoek('/api/' + naam, { method: methode, headers: { cookie: BEHEER + '=' + await maakBeheerSessie(cfg) }, body: '{}' }));
    assert.equal(nietToken.status, 401, naam + ' beheersessie zonder token');
  }
});

test('onafhankelijk van het adres: ook permanente deployadressen, branchadres en http eisen een beheersessie', async () => {
  const b = await maakBeheerSessie(cfg);
  const adressen = [
    'https://main--autonomie-nhlstenden.netlify.app', 'https://6b1ae39ea4953c0c0380ff64--autonomie-nhlstenden.netlify.app',
    'https://deploy-preview-3--autonomie-nhlstenden.netlify.app', 'http://autonomie-nhlstenden.netlify.app',
    'https://AUTONOMIE-NHLSTENDEN.netlify.app.evil.example', 'https://autonomie-nhlstenden.netlify.app:8443',
  ];
  for (const a of adressen) {
    for (const pad of ['/api/restore-backup', '/.netlify/functions/restore-backup', '/api/force-backup', '/.netlify/functions/force-backup']) {
      const zonder = await beheerVereist(new Request(a + pad, { method: 'POST' }), cfgTekst);
      assert.equal(zonder?.status, 403, a + pad);
      // zelfs een geldig koekje van het canonieke adres telt hier niet
      const met = await beheerVereist(new Request(a + pad, { method: 'POST', ...metKoek(BEHEER, b) }), cfgTekst);
      assert.equal(met?.status, 403, a + pad + ' met koek');
    }
  }
  // canoniek adres blijft werken met beheersessie
  assert.equal(await beheerVereist(verzoek('/api/restore-backup', { method: 'POST', ...metKoek(BEHEER, b) }), cfgTekst), null);
});
test('beheerlogin wordt buiten het canonieke adres niet uitgegeven', async () => {
  const st = opslag();
  const r = await verwerkBeheerLogin(new Request('https://main--autonomie-nhlstenden.netlify.app/api/beheer-inloggen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wachtwoord: 'fictief-beheer-ww' }) }),
    { ip: '203.0.113.9' }, { cfg: null, limiet: limiet(st), wachtwoordKlopt: klopt });
  assert.equal(r.status, 404);
  const bron = readFileSync(new URL('../netlify/functions/beheer-inloggen.mjs', import.meta.url), 'utf8');
  assert.match(bron, /origin === SITE_ORIGIN \? leesSiteConfig/);
});
test('scorefuncties blijven buiten de beheerscheiding', () => {
  for (const f of ['load-data', 'save-data', 'list-backups', 'load-export-timestamp', 'save-export-timestamp', 'scheduled-backup']) {
    assert.doesNotMatch(readFileSync(new URL('../netlify/functions/' + f + '.mjs', import.meta.url), 'utf8'), /beheer/i, f);
  }
  for (const f of ['restore-backup', 'force-backup']) {
    assert.match(readFileSync(new URL('../netlify/functions/' + f + '.mjs', import.meta.url), 'utf8'), /beheerVereist\(request\)/, f);
  }
});
