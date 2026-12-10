// Directe wachtwoordtoegang op het eigen adres, naast de toegang via A.I. 2 Business.
// Staat alleen aan als de geheime configuratie ANHL_SITE_AUTH bestaat en geldig is.
// Zonder die configuratie doet dit niets en geldt het oude gedrag van de poort.
// Dit wachtwoord geeft toegang tot de site, niet tot Beheer: Beheer heeft eigen toegang in de app.
export const SITE_ORIGIN = 'https://autonomie-nhlstenden.netlify.app';
export const SITE_LOGIN = '/api/site-inloggen';
export const SESSIE = '__Host-anhl-site';
export const FORMULIER = '__Host-anhl-site-form';
export const BEHEER = '__Host-anhl-beheer';
export const BEHEER_TTL = 2 * 60 * 60;
export const TTL = 12 * 60 * 60;
export const PORTFOLIO = 'https://edgar-van-gorkum.netlify.app';
export const noCache = {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'Vary': 'Cookie',
};
const enc = new TextEncoder();
const bytes = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
const toHex = a => [...new Uint8Array(a)].map(x => x.toString(16).padStart(2, '0')).join('');
const random = n => toHex(crypto.getRandomValues(new Uint8Array(n)));
const hex64 = a => typeof a === 'string' && /^[a-f0-9]{64}$/.test(a);

export function leesSiteConfig(value) {
  try {
    const { salt, verifier, signingKey } = JSON.parse(value);
    return hex64(salt) && hex64(verifier) && hex64(signingKey) ? { salt, verifier, signingKey } : null;
  } catch { return null; }
}
export function wachtwoordVorm(v) { return typeof v === 'string' && v.length >= 1 && v.length <= 128; }
function gelijk(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function verifierVoor(wachtwoord, salt) {
  if (!wachtwoordVorm(wachtwoord) || !hex64(salt)) throw new TypeError('Ongeldig wachtwoord of salt');
  const key = await crypto.subtle.importKey('raw', enc.encode(wachtwoord.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: bytes(salt), iterations: 600_000, hash: 'SHA-256' }, key, 256));
}
export async function wachtwoordKlopt(wachtwoord, cfg) {
  if (!cfg || !wachtwoordVorm(wachtwoord)) return false;
  return gelijk(await verifierVoor(wachtwoord, cfg.salt), cfg.verifier);
}
export function leesCookie(req, naam) {
  const v = (req.headers.get('cookie') || '').split(';').map(s => s.trim())
    .filter(s => s.startsWith(naam + '=')).map(s => s.slice(naam.length + 1));
  return v.length === 1 ? v[0] : '';
}
export function koekje(naam, waarde, maxAge) {
  if (naam !== SESSIE && naam !== FORMULIER && naam !== BEHEER) throw new TypeError('Ongeldig koekje');
  return naam + '=' + waarde + '; Path=/; Secure; HttpOnly; SameSite=' + (naam === SESSIE ? 'Lax' : 'Strict') + '; Max-Age=' + maxAge;
}
async function mac(cfg, label, waarde, gebruik) {
  const key = await crypto.subtle.importKey('raw', bytes(cfg.signingKey), { name: 'HMAC', hash: 'SHA-256' }, false, [gebruik]);
  return { key, msg: enc.encode([label, SITE_ORIGIN, cfg.verifier, waarde].join(':')) };
}
export async function maakSiteSessie(cfg, nu = Date.now()) {
  const body = '1.' + (Math.floor(nu / 1000) + TTL) + '.' + random(16);
  const { key, msg } = await mac(cfg, 'site', body, 'sign');
  return body + '.' + toHex(await crypto.subtle.sign('HMAC', key, msg));
}
export async function geldigeSiteSessie(req, cfg, nu = Date.now()) {
  if (!cfg || new URL(req.url).origin !== SITE_ORIGIN) return false;
  const m = /^(1\.([0-9]{1,12})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(leesCookie(req, SESSIE));
  if (!m) return false;
  const nuS = Math.floor(nu / 1000), tot = Number(m[2]);
  if (tot <= nuS || tot > nuS + TTL) return false;
  const { key, msg } = await mac(cfg, 'site', m[1], 'verify');
  return crypto.subtle.verify('HMAC', key, bytes(m[3]), msg);
}
export async function ipHint(cfg, ip) {
  const { key, msg } = await mac(cfg, 'pogingen', ip, 'sign');
  return toHex(await crypto.subtle.sign('HMAC', key, msg));
}
export function zelfdePagina(req) {
  if (new URL(req.url).origin !== SITE_ORIGIN) return false;
  const origin = req.headers.get('origin'), fs = req.headers.get('sec-fetch-site');
  return (origin === SITE_ORIGIN || origin === null) && (!fs || fs === 'same-origin');
}
export async function leesKleineBody(req, max) {
  if (Number(req.headers.get('content-length')) > max || !req.body) return null;
  const reader = req.body.getReader(), dec = new TextDecoder('utf-8', { fatal: true });
  let n = 0, tekst = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return tekst + dec.decode();
      n += value.length;
      if (n > max) { await reader.cancel(); return null; }
      tekst += dec.decode(value, { stream: true });
    }
  } catch { return null; }
}
export function nieuweFormuliercode() { return random(16); }

const stijl = ':root{color:#162d6e;background:#f8f9fb;font:1rem system-ui,sans-serif}body{margin:0}'
  + 'header{background:#162d6e;color:#fff;padding:1rem 5%}header h1{font-size:1.15rem;margin:0}header p{margin:0;color:#dbeafe;font-size:.85rem}'
  + 'main{max-width:27rem;margin:2.5rem auto;padding:0 1rem}section{background:#fff;border:1px solid #dfe9f8;border-radius:.75rem;padding:1rem}'
  + 'label{display:block}input{font:inherit;margin:.25rem 0 .65rem;padding:.45rem;max-width:100%}'
  + 'button{font:inherit;border:0;border-radius:.35rem;background:#1e3a8a;color:#fff;padding:.55rem .85rem;cursor:pointer}a{color:#172e83}small{color:#475569}';
export function siteInlogpagina(melding = '', status = 200, extra = {}) {
  const code = nieuweFormuliercode();
  const veilig = melding.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const html = '<!DOCTYPE html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Inloggen | Digitale Autonomie-assessment</title><style>' + stijl + '</style>'
    + '<header><h1>Digitale Autonomie-assessment</h1><p>NHL Stenden, prototype</p></header>'
    + '<main><section><h2>Inloggen</h2><p>Met het wachtwoord voor deze site open je de Autonomietool.</p>'
    + (veilig ? '<p role="alert">' + veilig + '</p>' : '')
    + '<form method="post" action="' + SITE_LOGIN + '"><input type="hidden" name="formulier" value="' + code + '">'
    + '<label for="wachtwoord">Wachtwoord</label><input id="wachtwoord" name="wachtzin" type="password" maxlength="128" required autocomplete="current-password">'
    + '<div><button type="submit">Inloggen</button></div></form><hr>'
    + '<p><small>Toegang via A.I. 2 Business blijft werken: <a href="' + PORTFOLIO + '/api/doorgang?naar=autonomie&amp;pad=%2F">inloggen via de portfolio</a>.</small></p></section></main></html>';
  const h = new Headers({
    ...noCache, ...extra, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  h.append('Set-Cookie', koekje(FORMULIER, code, 600));
  return new Response(html, { status, headers: h });
}

// Beheersessie: aparte ondertekende koek (label 'beheer'), alleen uit te geven na het beheerwachtwoord.
// Een siteSessie of doorgangspas geeft dit nooit.
export async function maakBeheerSessie(cfg, nu = Date.now()) {
  const body = '1.' + (Math.floor(nu / 1000) + BEHEER_TTL) + '.' + random(16);
  const { key, msg } = await mac(cfg, 'beheer', body, 'sign');
  return body + '.' + toHex(await crypto.subtle.sign('HMAC', key, msg));
}
export async function geldigeBeheerSessie(req, cfg, nu = Date.now()) {
  if (!cfg || new URL(req.url).origin !== SITE_ORIGIN) return false;
  const m = /^(1\.([0-9]{1,12})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(leesCookie(req, BEHEER));
  if (!m) return false;
  const nuS = Math.floor(nu / 1000), tot = Number(m[2]);
  if (tot <= nuS || tot > nuS + BEHEER_TTL) return false;
  const { key, msg } = await mac(cfg, 'beheer', m[1], 'verify');
  return crypto.subtle.verify('HMAC', key, bytes(m[3]), msg);
}
