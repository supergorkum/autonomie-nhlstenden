# Directe toegang met het sitewachtwoord (v3.1)

Doel: de site op https://autonomie-nhlstenden.netlify.app is rechtstreeks te openen met het afgesproken wachtwoord, naast de toegang via de portfolio van A.I. 2 Business. Geen gastrol, geen demo, geen omweg.

## Hoe het werkt

- `netlify/edge-functions/a2b-poort.js` bewaakt nog steeds alles. De doorgangspas van de portfolio werkt zoals voorheen.
- Is het geheim `ANHL_SITE_AUTH` gezet, dan toont de poort bij een nieuwe bezoeker een eigen inlogpagina in plaats van de omleiding naar de portfolio. Onderaan staat een kleine link naar de portfolio.
- Het formulier gaat naar `POST /api/site-inloggen` (`netlify/functions/site-inloggen.mjs`). Bij het juiste wachtwoord komt een ondertekende sessiekoek (`__Host-anhl-site`, 12 uur, HttpOnly, Secure) en gaat de bezoeker naar `/`.
- Het wachtwoord geeft toegang tot de site. Het is geen beheerrecht: Beheer houdt zijn eigen wachtwoord (`BEHEER_SLOT`). Scores, back-ups en de functies `load-data`, `save-data` en de rest veranderen niet.
- Zonder `ANHL_SITE_AUTH`, of met een ongeldige waarde, werkt alles precies als in v2.9. De wijziging staat dan veilig uit.
- Alleen actief op het productieadres. Op previews en andere adressen doet de code niets.
- Pogingen worden begrensd: 8 per afzender en 40 in totaal per 15 minuten, met voorwaardelijke schrijfacties in de store `nhl-site-pogingen`. Daarvoor gebruikt de nieuwe functie `@netlify/blobs` 11 onder de naam `blobs-nieuw`; de bestaande functies blijven op 8.2.

## Scheiding van beheerrechten (v3.2)

Het token `VITE_API_TOKEN` zit in de bundel en is dus voor iedereen die de pagina ziet zichtbaar. Het is geen bewijs van beheerrechten. Daarom geldt, zodra `ANHL_SITE_AUTH` geldig is en alleen op het productieadres:

- `restore-backup` (ook de voorvertoning) en `force-backup` eisen, op elk adres van de site (ook het permanente adres van een deploy; sinds v3.3), naast `x-api-token` een beheersessie: koek `__Host-anhl-beheer`, 2 uur, ondertekend met dezelfde sleutel, aparte HMAC-context.
- De beheersessie komt alleen uit `POST /api/beheer-inloggen`, dat het beheerwachtwoord server-side controleert tegen dezelfde gezouten hash als `BEHEER_SLOT` in `src/App.jsx` (de test `toets-beheer-scheiding.mjs` bewaakt dat ze gelijk blijven). Het sitewachtwoord geeft nooit een beheersessie. Pogingen zijn begrensd (store `nhl-beheer-pogingen`).
- De Beheer-ingang in de app roept die login aan na de controle in de browser.
- Zonder `ANHL_SITE_AUTH` verandert er niets aan bestaande toegang.

Niet gescheiden, bewust: `load-data`, `save-data`, `list-backups` (alleen tijdstippen) en de exporttijdstip-functies blijven op het token, omdat gewone gebruikers scores lezen en opslaan. Wie binnen is kan dus scores schrijven. Wil Edgar ook dat gescheiden hebben, dan is dat een productbesluit (wie mag scores wijzigen).

## Het geheim aanmaken (door Edgar of een door hem aangewezen persoon)

1. Draai in een kloon van de repo: `node scripts/maak-site-config.mjs`. Het wachtwoord wordt verborgen ingetikt en nergens opgeslagen.
2. De uitvoer is een JSON met `salt`, `verifier` en `signingKey`. Zet die als geheime waarde `ANHL_SITE_AUTH` in Netlify (Project configuration, Environment variables), scopes Functions en Edge Functions, alleen Production, als secret.
3. Publiceer een deploy (of start de laatste opnieuw) zodat de waarde meekomt.

Het wachtwoord zelf komt niet in chat, mail, git of logs. Het wachtwoord wijzigen kan door stap 1 en 2 te herhalen; alle sessies vervallen dan, omdat de sessiesleutel verandert.

## Terugdraaien

Verwijder `ANHL_SITE_AUTH` en publiceer opnieuw: de poort gedraagt zich weer als in v2.9.

## Toetsen

`node --test scripts/toets-site-toegang.mjs scripts/toets-beheer-scheiding.mjs` (de laatste test van de echte functiebestanden vraagt `npm install`) en `npm run controle`.
