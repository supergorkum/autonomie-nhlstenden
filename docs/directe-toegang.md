# Toegang met het eigen sitewachtwoord (v3.1, zelfstandig sinds v3.4)

Doel: de site op https://autonomie-nhlstenden.netlify.app is rechtstreeks te openen met het afgesproken wachtwoord. Geen gastrol, geen demo, geen omweg.

## Stand sinds v3.4: open site

De poort, de sitelogin en het inlogscherm zijn verwijderd. Het sitewachtwoordmechanisme uit v3.1 bestaat niet meer; alleen de ondertekening van de beheersessie gebruikt nog het geheim `ANHL_SITE_AUTH` (de `signingKey`). Wie het adres kent, ziet alles en kan scores schrijven.

## Scheiding van beheerrechten (v3.2)

Het token `VITE_API_TOKEN` zit in de bundel en is dus voor iedereen die de pagina ziet zichtbaar. Het is geen bewijs van beheerrechten. Daarom geldt, zodra `ANHL_SITE_AUTH` geldig is en alleen op het productieadres:

- `restore-backup` (ook de voorvertoning) en `force-backup` eisen, op elk adres van de site (ook het permanente adres van een deploy; sinds v3.3), naast `x-api-token` een beheersessie: koek `__Host-anhl-beheer`, 2 uur, ondertekend met dezelfde sleutel, aparte HMAC-context.
- De beheersessie komt alleen uit `POST /api/beheer-inloggen`, dat het beheerwachtwoord server-side controleert tegen dezelfde gezouten hash als `BEHEER_SLOT` in `src/App.jsx` (de test `toets-beheer-scheiding.mjs` bewaakt dat ze gelijk blijven). Het sitewachtwoord geeft nooit een beheersessie. Pogingen zijn begrensd (store `nhl-beheer-pogingen`).
- De Beheer-ingang in de app roept die login aan na de controle in de browser.
- Zonder geldige `ANHL_SITE_AUTH` zijn deze twee functies dicht (403), net als de hele site (v3.4).

Niet gescheiden, bewust: `load-data`, `save-data`, `list-backups` (alleen tijdstippen) en de exporttijdstip-functies blijven op het token, omdat gewone gebruikers scores lezen en opslaan. Wie binnen is kan dus scores schrijven. Wil Edgar ook dat gescheiden hebben, dan is dat een productbesluit (wie mag scores wijzigen).

## Het geheim (blijft nodig voor Beheer)

1. Draai in een kloon van de repo: `node scripts/maak-site-config.mjs`. Het wachtwoord wordt verborgen ingetikt en nergens opgeslagen.
2. De uitvoer is een JSON met `salt`, `verifier` en `signingKey`. Zet die als geheime waarde `ANHL_SITE_AUTH` in Netlify (Project configuration, Environment variables), scopes Functions en Edge Functions, alleen Production, als secret.
3. Publiceer een deploy (of start de laatste opnieuw) zodat de waarde meekomt.

Het wachtwoord zelf komt niet in chat, mail, git of logs. Het wachtwoord wijzigen kan door stap 1 en 2 te herhalen; alle sessies vervallen dan, omdat de sessiesleutel verandert.

## Terugdraaien

Een eerdere versie terugzetten gaat via de vorige commit (v3.3, `b175d98`) in Netlify of GitHub. Verwijder `ANHL_SITE_AUTH` niet: dan weigeren back-up herstellen en forceren alles.

## Toetsen

`node --test scripts/toets-site-toegang.mjs scripts/toets-beheer-scheiding.mjs` (de laatste test van de echte functiebestanden vraagt `npm install`) en `npm run controle`.
