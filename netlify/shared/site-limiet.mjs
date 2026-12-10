// Begrenst inlogpogingen vóór de wachtwoordcontrole: per afzender en samen per tijdvenster.
// Gebruikt voorwaardelijke schrijfacties (onlyIfMatch/onlyIfNew); zonder bevestigde reservering geen sessie.
export const VENSTER = 15 * 60 * 1000;
export const PER_IP = 8, TOTAAL = 40;
const sleutel = 'pogingen-v1';
const geldig = h => /^[a-f0-9]{64}$/.test(h);
function lees(entry, nu) {
  if (entry && !entry.etag) throw new Error('Geen opslagversie');
  const d = entry?.data;
  const actief = Number.isSafeInteger(d?.tot) && d.tot > nu;
  if (actief && (!Number.isSafeInteger(d.aantal) || !d.hints || typeof d.hints !== 'object' || Array.isArray(d.hints))) {
    throw new Error('Ongeldige pogingenstand');
  }
  return actief ? d : { tot: nu + VENSTER, aantal: 0, hints: {} };
}
export async function reserveren(store, hint, nu = Date.now()) {
  if (!geldig(hint)) throw new TypeError('Ongeldige pogingssleutel');
  for (let n = 0; n < 6; n++) {
    const entry = await store.getWithMetadata(sleutel, { type: 'json' });
    const stand = lees(entry, nu);
    const eigen = Number(stand.hints[hint] || 0);
    if (stand.aantal >= TOTAAL || eigen >= PER_IP) return { toegestaan: false, wacht: Math.ceil((stand.tot - nu) / 1000) };
    const volgende = { tot: stand.tot, aantal: stand.aantal + 1, hints: { ...stand.hints, [hint]: eigen + 1 } };
    const r = await store.setJSON(sleutel, volgende, entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
    if (r?.modified === true) return { toegestaan: true };
  }
  throw new Error('Pogingenstand niet bevestigd');
}
// Na een geslaagde login geven we de reservering terug, zodat collega's achter hetzelfde netwerkadres niet worden geblokkeerd.
export async function vrijgeven(store, hint, nu = Date.now()) {
  if (!geldig(hint)) return;
  for (let n = 0; n < 3; n++) {
    const entry = await store.getWithMetadata(sleutel, { type: 'json' });
    if (!entry?.etag) return;
    const d = entry.data;
    if (!(Number.isSafeInteger(d?.tot) && d.tot > nu) || !(d.hints?.[hint] > 0) || !(d.aantal > 0)) return;
    const volgende = { tot: d.tot, aantal: d.aantal - 1, hints: { ...d.hints, [hint]: d.hints[hint] - 1 } };
    const r = await store.setJSON(sleutel, volgende, { onlyIfMatch: entry.etag });
    if (r?.modified === true) return;
  }
}
