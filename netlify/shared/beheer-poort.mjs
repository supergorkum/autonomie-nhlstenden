// Server-side scheiding van beheerrechten (v3.2).
// Zodra de directe wachtwoordtoegang actief is (ANHL_SITE_AUTH geldig, productieadres), eisen de
// beheerfuncties naast x-api-token ook een beheersessie. Het token zit in de bundel en is dus geen
// beheerbewijs. Zonder ANHL_SITE_AUTH verandert er niets aan bestaande toegang.
import { leesSiteConfig, geldigeBeheerSessie, noCache } from './site-toegang.mjs';

// BEHEER_SLOT: dezelfde gezouten PBKDF2-hash als in src/App.jsx (staat daar al publiek, het wachtwoord niet).
export const BEHEER_SLOT = { zout: '2fcc7506da7d60f6d93382159bb6f73d', rondes: 310000, hash: '083927f03f292504eb22139bf56adec065bdcb5f13302c8527261b5532a799c0' };

export async function beheerWachtwoordKlopt(invoer, slot = BEHEER_SLOT) {
  if (typeof invoer !== 'string' || invoer.length < 1 || invoer.length > 128) return false;
  const zout = Uint8Array.from(slot.zout.match(/../g), h => parseInt(h, 16));
  const sleutel = await crypto.subtle.importKey('raw', new TextEncoder().encode(invoer), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: zout, iterations: slot.rondes }, sleutel, 256);
  const hex = [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
  let d = hex.length ^ slot.hash.length;
  for (let i = 0; i < hex.length && i < slot.hash.length; i++) d |= hex.charCodeAt(i) ^ slot.hash.charCodeAt(i);
  return d === 0;
}

// Geeft null als het verzoek door mag, anders een Response. env: process.env.ANHL_SITE_AUTH.
export async function beheerVereist(req, env = process.env.ANHL_SITE_AUTH) {
  // Niet afhankelijk van het adres (v3.3): ook op het permanente adres van een deploy of op een
  // ander host geldt de eis zodra de configuratie bestaat. Een beheersessie bestaat alleen op het
  // canonieke adres, dus elders weigeren deze functies altijd.
  const cfg = leesSiteConfig(env);
  // Faalt dicht (v3.4): zonder geldige configuratie is er geen beheersessie te maken, dus ook geen toegang.
  if (cfg && await geldigeBeheerSessie(req, cfg)) return null;
  return new Response(JSON.stringify({ error: 'Alleen met de beheerlogin. Open Beheer en voer het beheerwachtwoord in.' }), {
    status: 403, headers: { ...noCache, 'Content-Type': 'application/json' },
  });
}
