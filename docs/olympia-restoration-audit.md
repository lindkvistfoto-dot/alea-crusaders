# OLYMPIA V3 – inventering och beslutsunderlag den 29 november 2026

## Faktiskt publicerad kod

| Miljö | Gren och publiceringsmanifest | Paketversion | Publicerare |
|---|---|---|---|
| DEV | `d1479395fd501b6d50932019095c9b7547e1426a` | 0.35.239 | Cloudflare Pages, immutable deployment `4d4cb292` |
| LIVE | `8c6fe131c8fbb3fa8ebf85e912baa55168b53d91` | 0.35.239 | GitHub Pages efter #990 |
| Tidigare LIVE-bas | `9b8c9cebbd946ee69216ae1b2bf33cc28d4d9998` | – | Konvergensbasen före #990 |

Båda auktoritativa HTTP-manifesten returnerade respektive fullständiga gren-SHA. Den äldre publicerarens /dev-manifest svarade också vid inventeringen. Det kan tillfälligt matcha development och senare bli inaktuellt. Den lokala nattkorrigeringens beteende återfanns i tidigare körresultat. V3 inför det på GitHub och testar de ännu en gång förändrade SHA-värdena oberoende av nattens ZIP.

DEV-bryggans driftsatta index och delade CI-fil var byteidentiska med källorna på den angivna development-committen. Gateway-prechecken var avstängd enligt supabase/config.toml. Bryggan verifierar i stället aktuell användare via Auth getUser och bekräftad Zeus-adress. Candidate-bridge använder GitHub Actions OIDC. De separata GitHub-apparna används för beslut respektive isolerat releasegrenarbete. Serverhemligheter har inte lästs ut. De tidigare 422-rättningarna, sessionsbryggan och Appens etablerade tokenprofiler behålls. V3 kontrollerar också den returnerade behörigheten.

## Samtliga öppna förslag mot main

GitHub listade 13 öppna PR mot main. Nio var OLYMPIA-kandidater. Ytterligare tre äldre funktionsförslag (#215, #231 och #269) låg utanför kandidatjournalerna. #988 var ett utkast för granskning av en migration. #987 riktade sig till development.

| PR | Granskat underlag | Bedömning och nästa åtgärd |
|---|---|---|
| #930 | DEV #927, journal #929, bas `9b8c9ceb` | Inaktuell bas. Den isolerade ändringen är CSS för aktivitetsflödet. Den aktuella LIVE-filen skiljer sig. Bygg om och prova Admin → Platser. |
| #943 | DEV #940, journal #942, bas `9b8c9ceb` | Inaktuell och saknar grundfunktion. På kandidatens faktiska Git-index stoppade kontrollen vid kartakademin.js → polygon-studio.js. Alla tre ändrade källfiler saknades på aktuell main. |
| #954 | DEV #951, journal #953, bas `9b8c9ceb` | Inaktuell och saknar grundfunktion. Samma importfel reproducerades. Kandidaten saknar också adventure-hex.js. Elva av 19 filer från källförslaget saknades på main, övriga åtta hade annat innehåll. |
| #700 | DEV #697, journal #699, bas `6f82a31f` | Äldre försök för samma ändring och beslut som #814. Bevara som historik. |
| #814 | DEV #697, journal #699, bas `cdc16a86` | Även det senare försöket är inaktuellt. Nuvarande honors-admin.js har annan Git-blob. Kontrollera dagens vägg och detaljvy före eventuell ny kandidat. |
| #863 | DEV #857, journal #862, bas `ace22581` | Äldre verifieringsprov av DEV-godkännande. Källans ändring var dokumentationen för testprovet. Separera från spelreleasen. |
| #580 | DEV #575, journal #577, bas `e606e4bf` | DEV-riktad HERMES-distribution. En av två källfiler matchade main, DEV-workflowet saknades. Granska miljötillhörigheten före en eventuell ersättning. |
| #582 | DEV #557, journal #579, bas `e606e4bf` | HERMES CORE har utvecklats vidare. En av sju granskade filer matchade, sex hade annat innehåll. Verifiera aktuella måladaptrar före återanvändning. |
| #613 | DEV #610, journal #612, bas `e606e4bf` | Ändring i den äldre HERMES 4.1-kedjan. Arbetsflödet på main har annat innehåll. Utred fortsatt behov separat. |
| #987 | Mergad DEV-PR | Troférumsåterställning. #990 tog endast med en köfil för Förödande slag. Hela #987 saknar publiceringsbevis i LIVE. |
| #988 | Öppet utkast mot main | SQL-filen är identisk med DEV, Git-blob `c880b7b73b742ecac1c9db0ce39d71583dd24105`. Den saknas i LIVE-registret. Separat databasbeslut behövs. |

Filsiffrorna jämför käll-PR:s granskade head med main. En ändrad blob kan innehålla både den äldre funktionen och senare utveckling. Därför har dessa fall ingen automatisk klassning som publicerade. Ingen äldre PR eller gren stängdes. #930, #943 och #954 rapporterades mergeable/clean av GitHub trots den äldre beredda basen.

## Databas, HERMES och Kandra

| Kontroll | DEV | LIVE |
|---|---:|---:|
| Aktiva SQL-filer i grenen | 55 | 186 |
| Applicerade versionsnummer i databasen | 54 | 186 |
| Grenversioner som saknas under exakt samma nummer i databasen | 5 | 0 |
| Databasversioner som saknas under exakt samma nummer i grenen | 4 | 0 |
| Observerade Edge-versioner för HERMES ALEA | 11 | 2 |

Sex versionsnummer fanns i båda grenarna och hade samma Git-blob. DEV-avvikelserna är fem filversioner (`20261116142344`, `20261116150000`, `20261117070000`, `20261117225000`, `20261121143000`) och fyra registerversioner (`20261116143337`, `20261116150313`, `20261118044459`, `20261124223537`). Utred om varje par motsvarar omregistrering, ersättning eller saknad SQL. Ett gemensamt namn räcker inte för att verkställa en migration. LIVE:s register innehåller 178 historiska markörer plus de åtta konvergensmigrationerna. För 54 historiska markörer saknas ursprunglig SQL enligt återställningsmanifestet. Antalsmatchningen bevisar enbart versionsmängden.

Katalogfrågor visade campaign_map_academy och adventure_map_figures med RLS i DEV. Båda saknades i LIVE. arcane_system_assets, hermes_alea_jobs, honor_definitions och honor_relief_variants hade RLS, policyer och index i båda projekten. Kandra hade sina privata installationstabeller i DEV och en lyckad [Kandra-körning](https://github.com/lindkvistfoto-dot/alea-crusaders/actions/runs/46248602671). Kandra-kontona tilldelades ingen Zeus-behörighet.

Migration `20261129105521_trophy_room_art_recovery.sql` fanns i DEV-registret och saknades i LIVE. Källfilens SHA-256 var `ec113099030ef8493ffefde6394f65164b06dcdb66e31dd02f991cbfcc38ca8f`. Historiska SQL-filer och databaser lämnades orörda.

| Bildgrupp | Observation |
|---|---|
| ARCANE GALLERY | 37 registrerade Gallery-nycklar i DEV, ingen motsvarande nyckel i LIVE. CORE-original hittades i Drive. |
| Hero Class | Tre matchande systemnycklar i DEV, ingen i LIVE. Ett Evalin-original hittades i Drive. |
| Party Panel och Messenger | 24 Party-nycklar i DEV, inga i LIVE. DEV omfattade kuvert och meddelanderäknare. Ingen separat Messenger-serie bekräftades. Kontrollera komponentmanifestets fasta DEV-adresser vid konvergens. |
| Troférum, utmärkelser och badges | Troférumsbakgrunden och 41 badge-relaterade nycklar hade gemensamma versionshashar. Urvalet av honor-nycklar överensstämde delvis. Identiteten hos motivet som en viss vägg faktiskt pekar på måste verifieras separat. |
| ARCANE GEMS | 30 gem-nycklar med samma registrerade hash i båda miljöerna. |
| ARCANE GOLDEN MESSAGE | Ett original hittades i Drive. En publicerad systemnyckel för den exakta bilden kunde inte styrkas. |

Elva faktiska HTTP-hämtningar, sju från DEV och fyra från LIVE, gav WebP och matchande registrerad SHA-256. Urvalet omfattade Hero Class, Gallery, Party, troférum, utmärkelse, badge och gem. Övriga gruppantal ovan kommer från registret. [Senaste verifierade CORE-körning i DEV](https://github.com/lindkvistfoto-dot/alea-crusaders/actions/runs/46265068445) och [motsvarande i LIVE](https://github.com/lindkvistfoto-dot/alea-crusaders/actions/runs/46275174596) var lyckade.

## Provning och beslut

Den lokala testsviten använder produktionskod och isolerade tjänstesvar. Tre reproducerbara cykler omfattar godkännbar release, blockerad release och en korrigering som åter blir godkännbar. Den provar även exakta SHA, felaktigt träd, saknad eller röd CI, överhoppad kontroll, fel utgivare, gammal bas, konflikt, saknad migration, avvikande hash, bild som saknas, nekad behörighet, fel miljö, sessionsbortfall, upprepat beslut, timeout och fördröjd publicering. En särskild GitHub/Pages-fixture provar nekad merge och misslyckad efterföljande journaluppdatering.

Chromium körde V2 i 390×844, 844×390 och 1440×900. Varje storlek kördes med blockerad respektive godkännbar status. Båda korttyperna, publiceringspanelen, historiken, horisontell bredd och ett **simulerat** LIVE-klick ingick. Serverns bearer kontrollerades i testdubbeln. Inget autentiserat Zeus-beslut skickades till ett verkligt releaseobjekt.

Kontroll av driftsatta manifest, GitHub, registrerade migrationer, schemakataloger, Edge-versioner, Drive och de elva bildfilerna var verkliga läsningar. Grön CI på reparations-PR verifieras separat mot dess slutliga head. Godkännande av reparations-PR:n hör till DEV. Det driftsätter den granskade bryggan via befintligt DEV-workflow. Kontrollera efteråt dess version, den publicerade DEV-committen och att OLYMPIA låser en ofullständig kandidat.

LIVE kräver därefter en verifierad serverregel som stoppar merge på förändrad bas. Regelläsningen för main visade regler för radering och icke-fast-forward. Det tillgängliga grenunderlaget visade inga obligatoriska klassiska statuskontroller. Detaljläsning av branch protection nekades med 403. En tvingande strict-regel för OLYMPIA kunde därmed inte styrkas. För kandidater med databas- eller bildkrav behöver den nya bryggans läsåtkomst verifieras efter DEV-driftsättning. En publiceringsplan för #943/#954 behöver först leverera Kartakademin respektive Äventyrsvyn med nödvändigt schema och bildmaterial. Därefter kan #930 byggas om selektivt och de större grupperna granskas var för sig.
