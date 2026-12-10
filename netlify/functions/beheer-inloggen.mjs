// Beheerlogin op de server: controleert het beheerwachtwoord en geeft een aparte beheersessie (2 uur).
// Doet niets zonder geldige ANHL_SITE_AUTH. Raakt scores en back-ups niet aan.
import { getStore } from 'blobs-nieuw';
import { SITE_ORIGIN, leesSiteConfig } from '../shared/site-toegang.mjs';
import { verwerkBeheerLogin } from '../shared/beheer-inlog-handler.mjs';
import { reserveren, vrijgeven } from '../shared/site-limiet.mjs';

export default async (req, context) => {
  const cfg = new URL(req.url).origin === SITE_ORIGIN ? leesSiteConfig(process.env.ANHL_SITE_AUTH) : null;
  const winkel = () => getStore({ name: 'nhl-beheer-pogingen', consistency: 'strong' });
  return verwerkBeheerLogin(req, context, {
    cfg, limiet: { reserveren: hint => reserveren(winkel(), hint), vrijgeven: hint => vrijgeven(winkel(), hint) },
  });
};

export const config = { path: '/api/beheer-inloggen' };
