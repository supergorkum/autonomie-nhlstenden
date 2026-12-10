// Directe wachtwoordlogin op het eigen adres. Doet niets zonder geldige ANHL_SITE_AUTH.
// Raakt de gegevensopslag (nhl-assessment) en de back-ups niet aan: alleen de eigen pogingenstore.
// De alias blobs-nieuw (@netlify/blobs 11) is nodig voor voorwaardelijke schrijfacties; de andere functies houden versie 8.
import { getStore } from 'blobs-nieuw';
import { SITE_LOGIN, SITE_ORIGIN, leesSiteConfig } from '../shared/site-toegang.mjs';
import { verwerkInloggen } from '../shared/site-inlog-handler.mjs';
import { reserveren, vrijgeven } from '../shared/site-limiet.mjs';

export default async (req, context) => {
  const cfg = new URL(req.url).origin === SITE_ORIGIN ? leesSiteConfig(process.env.ANHL_SITE_AUTH) : null;
  const winkel = () => getStore({ name: 'nhl-site-pogingen', consistency: 'strong' });
  return verwerkInloggen(req, context, {
    cfg,
    limiet: { reserveren: hint => reserveren(winkel(), hint), vrijgeven: hint => vrijgeven(winkel(), hint) },
  });
};

export const config = { path: SITE_LOGIN };
