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

`ops/kandra/install.sql`, `seed.sql` samt `reference-encounter.sql`, `reset.sql` och `fixture-keys.sql` körs i denna ordning via DEV-operatörsanslutningen. De ligger utanför produktens migrationskatalog. Installationen verifierar DEV-klustrets systemidentifierare och kampanjens UUID före ändringar. En flytt av databasen kräver ny verifiering av klusteridentiteten. Upprepade anrop skriver inte över det installerade grundtillståndet. Referenstabeller och funktioner i schemat `kandra` är operatörsprivata. Testlösenorden skapas slumpmässigt vid första installationen och bevaras i DEV Vault. Endast testidentiteternas fyra namngivna värden behöver läsas inför en provkörning.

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

En bestående återställning är ett operatörsbeslut. V3 matchar kampanj, referenstabell och samtliga primärnyckelkolumner i varje registrerad rad. Nya brev, motståndare och manuella strider ligger utanför referensen. Saknade referensrader får återställas. Beroenden som skulle ge kaskadradering avbryter transaktionen. Pågående spelmöte blockerar bestående återställning. Att byta till spelarvy eller logga ut avslutar inte mötet.

För ett uttryckligen beställt operatörsingrepp efter avslutat spelmöte, välj `characters`, `maps`, `objects`, `sessions`, `figures`, `combat`, `messages`, `gallery`, `honors` eller `all`. Läs först fingeravtrycket för det valda området med exempelvis `select kandra.fingerprint(kandra.campaign(),'objects');`. Ange **det granskade värdet** i kommandot nedan. Vid samtidiga ändringar eller låskonflikt avbryter operatören och granskar läget igen.

```sh
psql -X "$DEVELOPMENT_DATABASE_URL" -v area=objects -v observed="$REVIEWED_DIGEST" -f ops/kandra/manual-reset.sql
```

Konto, medlemskap, kartfiler och platsbeskrivningar ligger utanför återställningen. Registreringen av V3 ändrar privat referensmetadata. Den hämtar de befintliga snapshots som togs vid installationen. Tre neutrala hexlägen för referensmötet kompletterar den ursprungligen tomma hextabellen. Upprepade installationer behåller registrerade nycklar och utgångsvärden.

## KANDRA TEST RUNNER

På betrodd `development` kör **Kandra DEV acceptance** tre separata SQL-transaktioner med rollback och tre omgångar med nya Auth-sessioner och Chromium-kontexter. Jobbet verifierar vilken commit Pages serverar och loggar bara in på den versionsbundna DEV-adressen. Det installerar operatörsfilerna utanför produktmigrationsflödet. Workflow-dispatch på development eller en ändring i Kandra-filerna startar jobbet. OLYMPIAs mergebeslut använder ordinarie CI.

| Bevis | Vad som kontrolleras |
| --- | --- |
| Funktionstest i PostgreSQL | Rollbyte för ägaren, delad respektive privat information, hexkommando och förflyttning, paus/återuppta, sparat initiativ, KP, delåterställning, dubblett av utmärkelse, bevarat oregistrerat brev och två hela återställningar. Varje transaktion lämnar manuell speldata kvar. |
| Normala Auth- och API-anrop | Fyra inloggningar, ägarskap, utrustad hand, magikerns regelreferenser, dörr och ljuskälla, stridens aktörer och initiativ, badges och utmärkelser, privat konversation och galleriets målgrupp. |
| Speltest i DEV-webbläsaren | SL öppnar objektverktyget. SL och Mira använder gruppkamera och helkarta, ser olika utforskningsytor, öppnar galleriets helskärm och väljer den förberedda striden i kartväljaren. På mobil öppnas porträtt, Meddelanden och ett känt gruppbrev. Klientens fria kartnavigering används för återvägen från striden. |
| Visuell kontroll | Roll- och vynamngivna PNG från 1440×960, 390×844 och 844×390 CSS-pixlar. Granska bildinnehållet separat. En fullständig PNG visar att bilden skapades. Designgodkännande, fysisk mobil och dess systemtangentbord kräver egen observation. |
| Isolerade regressioner | Kör `npx vitest run tests/kandra-reset.test.mjs tests/universal-pose-resolver.test.js tests/combat-reserves-initiative.test.js tests/combat-magic-interactions.test.js tests/adventure-route.test.js tests/living-map-objects.test.js tests/kartakademin-light-mask.test.js`. De provar bland annat magi, poser och dörrblockering utan att ändra spelarnas kampanj. |

Varje katalog `cycle-1` till `cycle-3` får `database.json`, `api.json`, `result.json` och bilder. `scripts/kandra/compare.mjs` jämför återställt databasfingeravtryck, spelarens observerade startläge, SHA, browser, roller, genomförda handlingar och bildlista. Tidsmätningar varierar med nät, cache och bildavkodning. Sammanfattningen finns i Actions och i `summary.json`. Ett saknat delresultat gör att acceptansen misslyckas.

### Arbetsgång för nästa agent

1. Börja med ordinarie regressionstester. Verifiera DEV-kampanjens UUID och välj en versionsbunden Pages-adress vars manifest anger rätt SHA.
2. För en läsande spelrunda före merge, använd de fyra permanenta testkontona i `KANDRA_AUTH_FILE` utanför arbetskopian (0600, nycklar `sl`, `magiker`, `tjuv`, `anka`). Ange `KANDRA_SHA` och, för en granskad PR-preview, `KANDRA_PREVIEW_BRANCH` med exakt grennamn. Kör `node scripts/kandra/api.mjs "$RESULTS"` och `node scripts/kandra/runner.cjs "$VERIFIED_DEV_PREVIEW" "$RESULTS"`. Använd Playwright 1.56.1. `CHROME_BIN` kan ange Chrome.
3. Låt det betrodda jobbet öva muterande scenarier med rollback. En klient kan registrera närvaro och testkontots läskvitton. Om den synliga kampanjen avviker från referensen ska agenten rapportera avvikelsen och lämna spelmötet ifred.
4. Läs rapporterna och granska bilderna. Ange om varje resultat kommer från ett isolerat funktionstest, ett API-anrop, en synlig spelhandling eller en visuell granskning. Att läsa magikerns besvärjelser är ett separat prov från att kasta en besvärjelse i spelklienten. Ladda bara upp resultat från testidentiteter. Håll lösenord, tokens, browser storage, HAR och råa svar utanför alla artefakter.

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

### Kör om en enskild strid

Starta en **ny** kartstrid i Revolutionen i Kandra efter att funktionen publicerats.
I stridsvyn väljer SL **Starta om teststrid** vid **Avsluta strid**. Efter
bekräftelse får du samma startuppställning, rörelsevärden, KP, PSY, hjältepoäng,
projektiler och föremålsladdningar för matchande föremål. Välj **Play** för att
slå nytt initiativ. Det går att upprepa från samma startläge. En strid som är
pausad måste först återupptas; redan avslutade strider och strider från före
publiceringen har inget tillgängligt startläge.

Omstarten ersätter bara stridsförsöket. Den gamla stridsloggen bevaras men de
ersatta stridshändelserna räknas inte i Chronicle-statistiken. Den återställer
inte hela spelmötet, kartobjekten, utmärkelser eller karaktärsredigeringar.
Redigera inte samma rollperson i andra flikar under ett återställningsprov.
På en separat stridskarta ändras inte rollpersonernas utforskningspositioner.
Funktionen är spärrad utanför den installerade Kandra-kampanjen i DEV.
