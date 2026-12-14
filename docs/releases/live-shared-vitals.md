# LIVE – gemensamma KP och PSY samt initiativ vid omstart

Paketet bygger på main `d255d3641e51192dd145c5aaa9c8bdbd619d16b5`. Det överför berörda delar av DEV #1233, #1234 och #1270. Testarenan och dess återställning ingår inte.

Rollformulärets `characters.data.live` håller aktuella och maximala KP och PSY. Ändringar i en öppen strid och på formuläret sparas i samma transaktion. En äldre sparning som krockar med nya värden läser in den senaste revisionen och bevarar andra lokala ändringar. En placerad SLP eller ett monster behåller värden per kampanj och figur. Framkallade varelser följer sin befintliga koppling. Avslutade strider används inte för att fylla i formulär i efterhand.

Vid Play återställs värdena före initiativet. Startfunktionen tar bara bort nycklar för bekräftat obehöriga deltagare i den aktuella striden, exempelvis nedkämpade figurer och reserver. Den befintliga funktionen för initiativ granskar fortfarande SMI och deltagarlista. Kravet på SL för att starta striden är oförändrat.

## Installation

1. Kontrollera att LIVE-projektet `wbmosmkirsitkonejzpg` har versionerna till och med `20261214113500`. Förkontrollen visade 256 versioner, tre rollformulär, en avslutad strid och inga öppna strider. Kontrollera igen före installation. Om en strid har öppnats, vänta tills den avslutats för att undvika att föra över pågående skador under spel.
2. Kräv gröna kontroller, Daniels beslut och en torrkörning med enbart [20261214115747_live_shared_vitals_initiative.sql](../../supabase/migrations/20261214115747_live_shared_vitals_initiative.sql). SHA-256 är `ded9ebba4628c5625282b7df14321cf709c09e928155f835000f76b6626d3b72`.
3. Kör SQL-filen i ett enda anrop. Den låser strider, deltagare och formulär under installationen. Kontrollera rätt versionsnummer i migrationshistoriken. Verifiera att formulär och avslutade strider är oförändrade, att privata tabeller saknar klientåtkomst och att signaler bara kan läsas för synliga formulär. Signalen innehåller två id:n och en revision. Rättigheterna för befintliga tabeller ändras inte.
4. Merga först efter verifierad installation. Kontrollera publicerad commit och ladda om äldre öppna spelflikar. Prova sparning, skada, återhämtning och omstart i ett isolerat test.

## Tester och återställning

Kör Vitest med `tests/shared-character-vitals.test.mjs`, `tests/live-initiative-vitals.test.mjs` och `tests/live-migration-history-recovery.test.mjs`. Kör `scripts/shared-vitals.cjs` mot den lokala LIVE-byggnaden på port 5187. Webbläsartestet använder simulerad nätverkstrafik. Databastesterna kör PostgreSQL lokalt.

Vid fel i installationsanropet rullas hela SQL-blocket tillbaka. Avbryt då publiceringen. Om ett fel uppstår efter installationen, pausa sparningar och kontrollera revisionerna innan klienten återställs. Behåll tabellerna och aktuella värden. Äldre klienter kan få konflikt vid sparning. Använd en granskad korrigeringsmigrering för att vid behov återställa startfunktionen från `20261214093258_live_player_turns.sql` och koppla bort berörda triggers. Läs aldrig över senare spel med data från `private.vital_cutover`. Tabellen innehåller endast övergångsvärden för pågående strider och ska vara tom vid denna installation.
