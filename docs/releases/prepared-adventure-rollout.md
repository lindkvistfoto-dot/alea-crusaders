# Strid i äventyrsvyn

Använd endast PR #1179 mot `main`. Den innehåller klient, databas, karttjänst och verifiering. #1171 har ersatts. Merge till `main` startar webbpubliceringen. Nya stridsvyn kräver dessutom installation i Supabase och ett aktivt val per kampanj.

## Underlag den 8 december 2026

| Del | Granskad revision |
| --- | --- |
| LIVE-bas | `63a5333fad7a5d7e50d71f0bae8317d2d359d430` |
| Klient före samordning, #1179 | `453a35b1ace945d75dc5d5874cafe894ba1a74dd` |
| Karttjänst och prov före anpassning, #1171 | `6a8b0d991aba373a36d4dcf697de51095d22c9df` |
| Källa för 15 oförändrade SQL-filer | `c5180d43e237c9a80f319832ace92d6573d19235` |

[Kontrollsummorna](../../ops/ares/SHA256SUMS) anger exakt ordning. Först tillkommer tre kolumner för kartobjekt och en kontroll av skalan. Sedan följer 15 befintliga migreringar, begränsad spelarläsning och kampanjval. Sist i filen står de tre källfilerna för `adventure-player-map`.

Kampanjvalet styr vilken vy klienten öppnar. Databasreglerna gäller direkt vid installation. Bland annat kan en RP bara delta i en öppen strid per kampanj, även i den klassiska vyn. SL behåller hela stridsposten. Spelaren läser en begränsad vy utan SL:s ångrahistorik. Karttjänsten kontrollerar både karta och strid före leverans av en separat stridskarta.

## Komplettering vid driftsättning, #1180

Ett läsprov med karttjänstens databasroll i LIVE gav nekad åtkomst till underlaget för den vanliga kartan. Båda kartfunktionerna körs med anroparens behörigheter. Efter de 18 ursprungliga filerna tillkommer därför [en separat migrering](../../supabase/migrations/20261208063031_adventure_raster_service_columns.sql) som ger `service_role` läsrätt till de kolumner som funktionerna använder. Spelarnas rättigheter är oförändrade. Kontrollsumman finns även i [publiceringsjobbet](../../.github/workflows/olympia-live-combat-1179.yml).

Verifiera båda funktionerna som `service_role` före aktivering. Kontrollera att en synlig översiktskarta ger en plan, att en felaktig stridsreferens ger tomt svar och att vanliga klienter saknar direkt körbehörighet.

## Spelprov i DEV

Två separata Chromium-sessioner loggade in som SL och spelare i ett lokalt produktionsbygge mot riktig DEV-inloggning, databas och karttjänst (`wkiuyklzzroavclnsxna`). Provet använde en egen DEV-kampanj för att bevara den pågående striden i Kandra.

- Första striden avslöjade att spelaren kunde läsa privata ögonblicksbilder genom ett direktanrop. Den åtkomsten spärrades före omprovet.
- I omprovet `7885f970-dd5f-4ade-b530-9b31bdbdcc35` startade SL striden, hanterade initiativ och flyttade Mira från (3,4) till (3,5). Efter paus, omladdning på båda sidor och återupptagning fanns samma strid och 9 av 10 förflyttningspoäng kvar. Båda såg runda två. Bara SL såg kontrollfiguren.
- Spelaren nekades SL-kommandona och fick inga privata stridsposter ens med eget klienthuvud. Aktuell stridskarta gav bild. Föregående avslutade strid på samma karta gav HTTP 403 utan bild.
- SL avslutade. Båda återgick till utforskning. Databasen sparade två rundor och sammanfattning. Inga RP-reservationer återstod i provkampanjen.

DEV har karttjänst version 9 med JWT och samma tre källfiler som paketet. Den nya begränsningen av spelarläsning i DEV gäller provkampanjen så att befintlig DEV-klient kan fortsätta i övriga kampanjer. Paketets regler gäller alla äventyrsstrider. Bevara den kompatibla karttjänsten vid ny DEV-publicering.

Samtliga 18 SQL-filer provades också lokalt med relevanta tabeller och funktioner från LIVE-schemat och syntetiska rader. Provet täcker delar av schemat. Det omfattar varken en fullständig återställning av LIVE, varje stridsregel eller alla enheter. Spelprovet kräver inga testkonton eller testdata i LIVE.

## Upprepa kontrollerna

Kör CI enligt `.github/workflows/ci.yml` med Node 24. För webbläsarproven behövs dessutom Chromium och provberoenden. Kör från projektroten efter `npm ci`. Sätt `CHROMIUM_PATH` till Chromium om det behövs.

```sh
sha256sum -c ops/ares/SHA256SUMS
npm install --no-save --package-lock=false playwright pngjs@7 fflate@0.8.2 @cwasm/webp@0.1.5
node --test scripts/test-live-adventure-raster-contract.mjs scripts/live-combat-rehearsal/*probe.mjs
npm run build
# Starta i en separat terminal
python3 -m http.server 4728 -b 127.0.0.1 -d dist
# Kör medan servern är igång
node scripts/live-prepared-adventure-entry-smoke.mjs
```

Dessa automatiska prov använder isolerade data. Upprepa spelprovet med två riktiga inloggningar i DEV när behörigheterna eller spelkedjan ändras.

## Efter beslut om publicering

1. Kontrollera aktuell bas, exakt godkänd revision, CI och kontrollsummor. Planera utanför pågående spel. Verifiera en färsk extra backup och återställningsunderlag för LIVE `wbmosmkirsitkonejzpg` före databasändring. Bevara befintliga sparade strider och kontrollera vilka RP som redan deltar.
2. Jämför schema och migrationshistorik på nytt. Vid läskontrollen hade LIVE 208 versioner till och med `20261207193100`. För #1180 ska planen innehålla de 18 ursprungliga versionerna följda av rättningen för karttjänsten. Flera har äldre tidsstämplar. Granska en torrkörning med äldre versioner inkluderade. Stoppa vid avvikelse eller orelaterade filer. Ändra aldrig historiken för att få planen att stämma.
3. Installera endast dessa 19 SQL-filer i angiven ordning med ordinarie versionsregistrering. Kontrollera varje resultat, rättigheterna och att `private.prepared_adventure_campaigns` är tom. Driftsätt de tre verifierade filerna för `adventure-player-map` tillsammans med JWT-kontroll påslagen. Kontrollera ordinarie kartläsning och att obehöriga anrop nekas.
4. Kontrollera att Pages kör den godkända klienten från #1179 och att befintlig vy fungerar. Om klienten publiceras först väljer den klassisk karta när kampanjbeskedet saknas. Öppna befintliga sparningar varsamt. Skapa inga provmöten i LIVE.
5. Aktivera bara beslutad kampanj. Bind `$1` till kontrollerat kampanj-ID i operatörens parameteriserade SQL. Ladda om klienterna. Verifiera med normal medlemsåtkomst att `read_prepared_adventure_capability` svarar för rätt kampanj och att övriga behåller ordinarie vy.

```sql
insert into private.prepared_adventure_campaigns(campaign_id)
values ($1::uuid) on conflict do nothing returning campaign_id;
```

## Återgång

Samordna med SL om en strid är öppen. Avsluta normalt om möjligt och bevara annars sparningen för återupptagning. Ta bort enbart den aktuella kampanjens aktivering och ladda om alla klienter. Kontrollera att klassisk karta öppnas. Behåll karttjänst, schema och speldata. Att stänga vyn återställer inte databasreglerna. Eventuella schemaändringar kräver en separat granskad migrering.

```sql
delete from private.prepared_adventure_campaigns
where campaign_id = $1::uuid returning campaign_id;
```
