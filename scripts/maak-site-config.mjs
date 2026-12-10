#!/usr/bin/env node
// Maakt de geheime configuratie ANHL_SITE_AUTH voor de directe wachtwoordtoegang.
// Het wachtwoord wordt verborgen ingetikt in dit venster (of via stdin) en gaat nergens heen:
// niet naar het scherm, niet in een bestand, niet in git. Uitvoer op stdout is alleen de JSON
// met salt, verifier en signingKey. Zet die als geheime waarde in Netlify (zie docs/directe-toegang.md).
import { randomBytes } from 'node:crypto';
import { verifierVoor, wachtwoordVorm } from '../netlify/shared/site-toegang.mjs';

function leesVerborgen(vraag) {
  return new Promise((klaar, fout) => {
    if (!process.stdin.isTTY) {
      let s = '';
      process.stdin.setEncoding('utf8').on('data', d => (s += d)).on('end', () => klaar(s.replace(/\r?\n$/, '')));
      return;
    }
    process.stderr.write(vraag);
    let tekst = '';
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    const stop = () => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', op); process.stderr.write('\n'); };
    const op = c => {
      for (const ch of c) {
        if (ch === '\u0003') { stop(); return fout(new Error('Afgebroken')); }
        if (ch === '\r' || ch === '\n') { stop(); return klaar(tekst); }
        if (ch === '\u007f' || ch === '\b') tekst = tekst.slice(0, -1); else tekst += ch;
      }
    };
    process.stdin.on('data', op);
  });
}

const eerste = await leesVerborgen('Wachtwoord voor de site (blijft onzichtbaar): ');
if (process.stdin.isTTY) {
  const tweede = await leesVerborgen('Nog een keer: ');
  if (eerste !== tweede) { console.error('De twee invoeren zijn niet gelijk. Er is niets gemaakt.'); process.exit(1); }
}
if (!wachtwoordVorm(eerste)) { console.error('Het wachtwoord moet 1 tot 128 tekens zijn. Er is niets gemaakt.'); process.exit(1); }
const salt = randomBytes(32).toString('hex'), signingKey = randomBytes(32).toString('hex');
const verifier = await verifierVoor(eerste, salt);
process.stdout.write(JSON.stringify({ salt, verifier, signingKey }) + '\n');
console.error('Klaar. Zet bovenstaande JSON als geheime waarde ANHL_SITE_AUTH (scopes Functions en Edge Functions, alleen Production).');
