# Revolutionen i Kandra

Permanent spelbar referens för ALEA DEV. Lägg till `?campaign=573a14eb-6ffe-4060-967f-f55354ce0495&view=adventure` på en verifierad DEV-preview som innehåller Kandra. När ändringen har godkänts finns samma ingång på development. Identiteten är UUID, aldrig visningsnamnet. Öppna ett separat webbläsarfönster per användare.

## Deltagare

| Inloggning | Ordinarie roll | Rollperson |
| --- | --- | --- |
| daniel@trottoar.net | Kampanjägare och ordinarie SL | Signe Portvakt, krigare |
| kandra-sl@alea-crusaders.test | Kampanj-SL | Leder de fyra rollpersonerna |
| kandra-magiker@alea-crusaders.test | Spelare | Mira Glöd, magiker med HELA och ELD |
| kandra-tjuv@alea-crusaders.test | Spelare | Nattvind, tjuv |
| kandra-anka@alea-crusaders.test | Spelare | Kvack Saltvinge, anka och sjöfarare |

Ägaren använder **Spela min rollperson** och **Återgå till SL** i sidhuvudet. Valet ändrar enbart ägarens medlemsrad för Kandra. Det gäller även andra öppna flikar för samma användare. Sidomladdningen rensar laddade SL-data. Test-SL kan leda spelet medan ägaren styr Signe. Även anrop direkt till API:t går genom ordinarie RLS. Testkontona använder vanlig Supabase-inloggning och saknar global adminroll. Verktyg som förutsätter global administration provas separat.

## Första installation och grundtillstånd

`ops/kandra/install.sql`, `seed.sql` samt `reference-encounter.sql` och `reset.sql` körs i denna ordning via DEV-operatörsanslutningen. De ligger utanför produktens migrationskatalog. Installationen verifierar DEV-klustrets systemidentifierare och kampanjens UUID före ändringar. En flytt av databasen kräver ny verifiering av klusteridentiteten. Upprepade anrop skriver inte över det installerade grundtillståndet. Referenstabeller och funktioner i schemat `kandra` är operatörsprivata. Testlösenorden skapas slumpmässigt vid första installationen och bevaras i DEV Vault. Endast testidentiteternas fyra namngivna värden behöver läsas inför en provkörning.

Tre kartor använder Kartakademins ordinarie privata kartlagring. Barrikadgatan och Den spruckna lyktan har skalenliga provplaner i `ops/kandra/art`. Katakomberna använder den incheckade kryptbilden i `dev-tests/party-panel/scene`. Bildmått är 1100 × 800 och kalibreringen är 40 px/m. Kartfiler ligger på `<kampanj>/<map_id>/map.webp`. Bildbibliotekets tre befintliga motiv ligger i kampanjens `kandra/`-mapp. Varje objektreferens pekar på ett befintligt aktivt objekt i CORE-biblioteket. Dessa filer laddas en gång genom ordinarie Storage med kampanj-SL. Reset behöver enbart ändra speldata.

Grundläget har två spelmöten. **Budet vid porten** är avslutat. **Spannmålsupproret** är aktivt vid Barrikadgatan med fyra RP, en synlig portvakt och en dold skytt. På Katakombernas karta pågår en separat, förberedd strid med två kombattanter. Fri kartvisning öppnar den utan att flytta gruppens aktuella karta. Spåra sigillet från torget till värdshuset och gå vidare genom valven till det hemliga förrådet. Nattvinds privata brev till Mira är läst. Miras brev till Signe är oläst. Gruppinkorgen har brev från både mellanperioden och aktuellt möte. Signe har fått utmärkelser via Troférummets ordinarie tilldelningstrigger.

## Protokoll för provspelning

| Område | Utgångsläge och handling | Godkänt utfall |
| --- | --- | --- |
| Utforskning och kamera | Test-SL och Mira på torget. Flytta en RP en hex, panorera, zooma, växla till värdshuset och samla spelarna. Utforska nästa område. | Samma karta och gemensam upptäckt. Dolda ytor, vaktens hemlighet och SL-verktyg förblir skyddade. |
| Ljus, dörrar och objekt | Öppna Kartakademins och SLCB:s objektverktyg. Placera en stol, rotera bordet, ändra skala och soliditet. Flytta lyktan och visa kistan. | Aktuell instans och dess egenskaper kan läsas efter omladdning. Provplanens dörr är ett kartobjekt. Separat öppna/stäng-kommando kräver stöd i den testade versionen. |
| HEXAGONIA och strid | Starta strid på Barrikadgatan med de placerade figurerna. Kontrollera initiativ, attack/parad, skada och Miras magi. Pausa, återuppta och avsluta. | Positionerna bevaras, stridspanelerna växlar in, spelvärden ändras och kartkameran går att använda i båda lägena. |
| Rollpersoner och poser | Mira väljer eget blad, öppnar utrustning och granskar sedan Signe. Byt vapen på den egna RP:n och kontrollera kartfiguren. | Eget blad kan redigeras, andras kan granskas. Kontrollera Pose Resolver och grafisk reserv för vald ras och utrustning. |
| Galleriet | Öppna torget i SL- och spelarvy. Dela Kaptenens kontakt för första gången och öppna sedan en redan delad bild. | Bara tillåtna bilder syns för spelaren. Första delningen kan öppna helskärm. Native Gallery sparar delningsstatus. Spelaren får inget privat bildnamn i förväg. |
| Party Panel och Messenger | Logga in som Mira och Nattvind samtidigt. Dra listen genom DOLD, PORTRÄTT och FULL. Öppna brev via porträtt, byt mottagare, skriv ett utkast och scrolla porträtten. | Närvarolampor, kuvert, lässtatus och adressering följer rätt person. Kontrollera eget/grupp/system och mötesavsnitt. På fysisk mobil, öppna tangentbordet och kontrollera kompositör och scroll. |
| Hedersbetygelser | Öppna Signe, Mira och Kvack i Troférummet. Inspektera badgens 1–3 stjärnor och Signes brons-, silver- och guldexempel. Tilldela och upprepa samma tilldelning. | Referensen innehåller tre stjärnnivåer, tre utmärkelser, en medalj och tilldelningshistorik. Ny utmärkelse ger ett adresserat guldmeddelande. Dublett ska stoppas. |
| Spelmöten | Läs historiken. Stäng aktivt möte och skicka ett gruppbrev, starta nytt möte. | Brevet finns kvar i mellanperioden. Nytt möte har egna deltagare och rätt tidsavsnitt. |
| Behörigheter | Byt ägarperspektiv och jämför Signe med Mira. Låt testspelaren begära dold bild, SL-anteckning och rollbyte via API. | Dold data nekas, privat DM syns bara för parterna, rätt användare kan ändra sin egen RP. |
| Chronicle och grafik | Öppna framsidan och jämför samma release, identitet och skärmstorlek. | Den ordinarie krönikan och grafiken laddas. Globalt redaktionellt innehåll hör inte till kampanjens reset. |

## KANDRA RESET

`ops/kandra/verify.sql` kör ett komplett återställningsprov i en serialiserbar transaktion med **ROLLBACK**. Kör det även när Zeus provspelar. Kort låstimeout gör att provet kan avbrytas vid samtidig redigering. En ny körning får ett nytt nuläge. Detta är normalmetoden för muterande verifiering. Klienten registrerar ordinarie närvaro, leveranskvitton för testkontot och kan initiera kartans egna visningstillstånd. Klienttester läser det permanenta läget och rapporterar en avvikelse om någon spelar och utgångsläget har ändrats.

En bestående återställning kräver ett medvetet operatörsbeslut. Läs först fingerprint med `select kandra.fingerprint(kandra.campaign(),'objects');` och granska vad som spelas innan bekräftelse. Använd det **redan granskade** värdet som parametern `observed`:

```sql
begin isolation level serializable;
set local lock_timeout='3s';
select kandra.reset(kandra.campaign(),'objects', :'observed','ÅTERSTÄLL KANDRA');
commit;
```

Om det granskade värdet blivit inaktuellt avbryts transaktionen. Delområden är `characters`, `maps`, `objects`, `sessions`, `figures`, `combat`, `messages`, `gallery` och `honors`. `all` återställer de 33 referenstabellerna. Referensen behåller databasnycklar, lässtatus och spelvärden. Operativa tidsstämplar, signaler och revisionsräknare kan öka. Om en ny eller kvarvarande referens hindrar säker borttagning avbryts hela transaktionen. Databasen får aldrig kringgå FK, triggers eller RLS för att slutföra ett prov. Konto, medlemskap, lagrade bildfiler och manuellt skapade platsbeskrivningar ingår inte i återställningen.

## KANDRA TEST RUNNER

På betrodd development kör `.github/workflows/kandra-dev.yml` SQL-provet, riktiga Auth/API-prov och Playwright mot exakt publicerad SHA. Den använder den befintliga DEV-databashemligheten i ett separat operatörssteg. Webbläsaren får bara dedikerade testidentiteter. Jobbet är frivilligt för OLYMPIA och tillför inget obligatoriskt mergevillkor. Lokalt kan en operatör sätta `KANDRA_AUTH_FILE` till en fil utanför arbetskopian (läge 0600, nycklar `sl`, `magiker`, `tjuv`, `anka`) och köra:

```sh
node scripts/kandra/api.mjs "$RESULTS"
node scripts/kandra/runner.cjs "$VERIFIED_DEV_PREVIEW" "$RESULTS"
```

Använd projektets Playwright-version 1.56.1 och tillhörande Chromium. `CHROME_BIN` kan ange den installerade binären. `api.json`, `result.json`, databasresultat och PNG-filer går till resultatkatalogen. Rapporten skiljer godkända observationer från fel och anger vilken vy som nåddes. Ladda aldrig upp inloggningsfil, browser storage, tokens, HAR eller osanerade nätverkssvar.

Visuella mått är 1440×960, 390×844 och 844×390 CSS-pixlar. Mobilmåtten testar en Chromium-viewport. För verkligt tangentbord, minnestryck och mobil GPU behövs en faktisk telefon. Mät efter samma inloggning och efter att kartbilden avkodats. Jämför browser, SHA, cache, skärmstorlek och nätväg innan slutsatser dras från millisekunder, heap eller antal anrop. Sockets är anslutningar, inte antal Realtime-kanaler. Använd flera körningar för percentiler.

## Godkännanden

| Moment | Vad som händer |
| --- | --- |
| GitHub | Gren, samlad commit, PR och ordinarie CI. Plattformen kan kräva bekräftelse för skrivningar. En grön PR går till Zeus för merge. |
| DEV-etablering | Konton, Vault och privata tabeller skapas en gång. Extern SQL med återställningskod kan kräva separat bekräftelse. |
| Rutinmässig kontroll | Normal Auth och stabila fixtures. SQL körs som en transaktion och godkänd CI använder etablerade hemligheter. Inga externa skapande-/raderingsanrop för varje scenario. |
| Visuell verifiering | Samma registrerade testroller och fasta viewportar. Skärmbilder behöver inga databasmigrationsanrop. |
| Manuell reset | Operatören väljer område och godkänner dess observerade tillstånd. Automatik får endast öva med rollback. |
| Release | OLYMPIA och Zeus behåller godkännandet. Kandra-data, konton och Vault-hemligheter följer aldrig Pages-bygget. |

När ett nytt subsystem tillkommer, lägg till fixturedata i en ny versionsmärkt installation, utöka allowlisten explicit, granska återställningsordning och lägg till ett förväntat utfall. Dokumentera fristående framtidsområden som enhetsspecifikt tangentbord, eventuell framtida dörranimation och beständig galleri-presentationshistorik när produkten har stöd för dem.
