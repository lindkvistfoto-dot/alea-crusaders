# ALEA BACKUP

Drift och återställning för Supabase LIVE. Spelappen, DEV och OLYMPIA används inte.
Körningen kräver ingen egen dator. Arbetsflödet finns under [Actions](https://github.com/lindkvistfoto-dot/alea-crusaders/actions/workflows/alea-backup.yml).

## Första gången

1. Kör **Run workflow → main → check**. Testet förnyar Google-token, skriver, läser och raderar en slumpfil i den låsta mappen, bedömer Drive-utrymmet, provar en logisk export i minnet och hämtar en privat provfil. Samma kontroll startar vid installation på main utan nyckel. Kontrollera att den lyckats.
2. Välj exakt ett av alternativen nedan. Förvara även en oberoende kopia av återställningsuppgiften. Skicka aldrig lösenord eller privat nyckel till chatten, en issue eller repot.
3. Kör **extra** för första riktiga kopian. Nyckeln gör också att nästa schematid kan skapa en kopia automatiskt. Utan nyckel är schemat vilande. Kontrollera alltid steget **Verified recovery point**. Ett grönt kontrolljobb räcker inte.
4. Läs tillbaka den första kopian med reservnyckeln. Upprepa efter nyckelbyte och regelbundet. Behåll tidigare nycklar så länge motsvarande kopior finns. Ett nyckelbyte hämtar alla aktuella objekt igen.
5. Slå på GitHub Actions-felaviseringar för den ansvariga användaren. Välj **test-alert** och bekräfta att den avsiktligt röda körningen aviseras. Ett separat morgonlarm behöver bevaka uteblivna körningar. GitHub kan fördröja, tappa eller efter inaktivitet avaktivera scheman.

### Alternativ A · Publik age-mottagare

Lägg bara den publika age1-strängen i repository variable ALEA_BACKUP_RECIPIENT eller i config.json under recipient. Förvara den privata nyckelfilen utanför GitHub. Jobbet kan då enbart kryptera. Kontrollera publicerad mottagare efter varje ändring.

### Alternativ B · Lösenord utan lokal nyckelgenerering

Generera exempelvis 48 slumpmässiga bokstäver och siffror i en lösenordshanterare. Spara en oberoende reservkopia. Lägg värdet i repository **Secret** ALEA_BACKUP_PASSPHRASE. Använd aldrig en vanlig variabel för lösenordet. Tillåtet format är 32–128 utskrivbara ASCII-tecken, minst 12 olika, inga inledande eller avslutande mellanslag. GitHub kan då också dekryptera. Granska vilka som får ändra arbetsflöden och skydda main. En sparad Secret kan ersättas men inte visas igen i gränssnittet.

## Drift

- 04.00 Europe/Stockholm. Reservförsök 06.17, 12.17 och 19.17 kontrollerar om en komplett punkt redan finns sedan 04 lokal tid. Extra skapar alltid en ny punkt. Körningarna delar lås. GitHub kan ersätta ett väntande jobb om flera köas samtidigt.
- Driftstopp för schemat kan göras med nightly=false i scripts/alea_backup/config.json. En push med nyckel till konfigurationsfilen eller workflowfilen startar en extra kopia. Avaktivera hela workflowet i Actions för omedelbart stopp. Avbryt pågående jobb separat om det behövs.
- Återanvänder ALEA_PRODUCTION_DATABASE_URL (direkt eller session pooler på 5432), HERMES_SUPABASE_SERVICE_ROLE_KEY och HERMES_OAUTH_CLIENT_ID, HERMES_OAUTH_CLIENT_SECRET, HERMES_OAUTH_REFRESH_TOKEN. Endast läsning i LIVE. Använd helst en separat begränsad läsidentitet när en sådan finns. Skydda alla repohemligheter. Kör aldrig på främmande kod.
- Målet hittas med mappnamnet ALEA LIVE – krypterad backup och verifieras mot förväntat ID. Vid namnbyte kan ALEA_BACKUP_FOLDER_ID anges som variabel. Fel ID avvisas. Kontrollera Drive-delning och använd minsta möjliga OAuth-behörighet. Byt inte gemensam HERMES-token utan konsekvensanalys. Vid byte av OAuth-klient kan appProperties bli osynliga. Pausa då och inventera arkivet.
- PostgreSQL 17 pg_dump används direkt så att databas och objektkatalog kan dela exporterad transaktionsbild. Exporten ligger i arbetsminnet och överförs endast krypterad. Granska schemascope i source.py vid nya tjänster. Objektkatalogen jämförs igen efter filhämtning. Avvikelse stoppar publicering och gallring. Ingen atomär garanti mellan tjänsterna.
- Varje objektversion sparas som en separat autentiserad age-fil. Den innehåller 32 byte SHA-256 följt av filen. Samma version kan återanvändas för många nätter. Databasen, register med namn och ägare, källversion och återläsningsverktyg finns i en krypterad tar.gz per punkt. Källkod från repot är ingen garanti för att driftsatta Edge Functions har identisk version.
- done-*.json publiceras sist. Kvittot innehåller tid, typ, nyckelgenerations-ID, ogenomskinliga filnamn och chiffertexthashar. Denna driftmetadata är läsbar i Drive. Databas och objektinnehåll är krypterade. Kvittot är ingen oberoende signatur. En angripare med skrivåtkomst kan radera eller ersätta arkivet. Skydda Drive-kontot och överväg separat offlinekopia.
- Endast filer med jobbets appProperties hanteras. Efter verifierad ny punkt flyttas kvitton äldre än 30 dygn till papperskorgen, sedan gamla filer utan kvarvarande referens. Senaste punkten skyddas. Ofullständiga uppladdningar kan ligga kvar till nästa godkända gallring. Jobbet tömmer aldrig papperskorgen. Den kan fortsätta belasta kvoten. Endast kontrollens egen slumpfil raderas omedelbart.
- Kontrollera organisationens Supabase Usage inklusive DEV, både cached och uncached egress. Komprimering efter export minskar inte trafiken ut från Supabase. Jämför före och efter första körningen och efter en vecka. Jobbet känner inte till Supabases kvarvarande kvot. Det stoppar vid mer än 500 MB nya objekt per körning eller mindre ledigt Drive-utrymme än uppskattad överföring plus 100 MB marginal. Gränserna är försiktighetsmått. Inga köp görs.
- Vid fel, läs stegnamn och sanerad felkod, rätta åtkomst eller kvot, kör check och sedan extra. Äldre giltiga punkter påverkas inte av en misslyckad export. Vid skadad historik stoppas jobbet för manuell kontroll. Radera aldrig en delad blob på chans.

## Läs tillbaka utanför GitHub

Använd en betrodd maskin med krypterad disk, utan molnsynk av arbetsmappen. Hämta önskat done-kvitto och alla filer i dess files-lista till samma katalog. Behåll exakt filnamn. Vid Drive-export i flera zip-filer, samla ihop delarna. Kontrollera datum i kvittot. Spara även en betrodd kopia av scripts/alea_backup/restore.py separat.

Med privat nyckelfil behövs Python 3.11+ och age i PATH.

```
python restore.py done-HELA_HASHEN.json ny-tom-katalog --identity alea.key
```

Med lösenord behövs Python 3.11+ och pyrage 1.4.0. Verktyget frågar lokalt efter lösenordet med dold inmatning.

```
python -m pip install pyrage==1.4.0
python restore.py done-HELA_HASHEN.json ny-tom-katalog
```

Om GitHub är borta kan även standardverktyget age öppna point-filen. Använd age -d -o punkt.tar.gz och ange filnamnet sist. Lägg till -i alea.key före filnamnet för nyckelpar. Packa upp i skyddad katalog och granska den medföljande koden före användning. Enstaka filer identifieras via storage.json och references.json. Ta bort de 32 inledande kontrollbytes först efter verifiering. restore.py gör detta automatiskt.

Verktyget skriver endast lokalt i en ny katalog. INCOMPLETE betyder avbruten återläsning. Hantera all utdata som hemlig. database.dump kan innehålla personuppgifter, lösenordshashar och tokens.

## Återskapa tjänsterna

1. Arbeta i ett isolerat kompatibelt testmål med blockerad utgående trafik, egna testnycklar, avstängda utskick och inga LIVE- eller DEV-adresser. Provkör aldrig import mot de ordinarie projekten. Granska SQL som körbar kod.
2. Läs database.json, contents.txt och pg_restore --list database.dump. Återskapa egna roller, medlemskap, tillägg och privilegier. Rollösenord ingår inte. Plattformens roller och basscheman måste finnas i matchande versioner. Granska poster för ägare och grants innan import.
3. För en tom PostgreSQL-testdatabas visar test_postgres.sh hur ett granskat urval importeras med pg_restore -e -L. Undanta skapandet av befintligt public. En hanterad Supabase kräver ett eget urval. Importera egna scheman, tabeller, sekvenser och data. Återskapa bara egna anpassningar i hanterade scheman. Importera kompatibla Auth-data med bevarade UUID:n och identiteter före profiltriggers. Undvik dubbla profiler, plattformsintern migrationshistorik och gamla sessioner. Verifiera MFA eller ordna omregistrering.
4. Återskapa buckets inklusive tomma, storleksgränser, MIME-regler och åtkomst från storage.json. Undanta plattformens Storage-tabeller från direkt SQL-import. Ladda objects/UUID via Storage-API till exakt bucket och sökväg med rätt innehållstyp, cache, metadata och ägaridentitet. Använd ägarhantering och kontroller i scripts/supabase_storage_seed_dev.py som referens. Kör aldrig det DEV-riktade skriptet direkt. Verifiera alla bytes, ägare, policyer och åtkomst både som rätt och fel användare.
5. Återskapa triggers, RLS, Realtime-publiceringar och migrationshistorik. Jämför rader, sekvenser, identiteter och filantal. Testa inloggning, kampanj, bilder och nekad privat åtkomst. Dokumentera målversioner, avvikelser och återställningstid. Rensa testmiljön säkert.
6. Förvara en separat, skyddad förteckning över Auth-leverantörer, SMTP, redirect-adresser, mallar, webhooks, signerande nycklar, externa lösenord, Cloudflare, HERMES-original, driftsatt funktionskod och Edge Secrets. De kan behöva återställas eller roteras utanför dumpen. Uppdatera projektreferenser och klienter vid flytt. Kontrollera externa beroenden innan trafik släpps på.

Det syntetiska provet täcker PostgreSQL, kryptering, filer och återläsning. En verklig Supabase-återställning kräver ovanstående kontroller och separat beslut om produktionsmål.

## Kompletterande molnkonfiguration

Om befintlig SUPABASE_ACCESS_TOKEN är tillgänglig hämtar jobbet även driftsatta funktionspaket, versionslista, Auth-, Storage- och Realtime-inställningar samt namn på externa hemligheter via läsningar av LIVE-projektets Management API. Allt hamnar inuti den krypterade punkten. Läs management/coverage.json efter dekryptering. Saknad eller delvis misslyckad komplettering ger varning och stoppar inte databasen och filerna. Räkna inte maskerade värden som återställningsbara. Behåll separata original till externa hemligheter. En funktionsbundle kan behöva packas upp med kompatibelt Supabase- eller Deno-verktyg. Kontrollera versionslistan mot det som återställs.
