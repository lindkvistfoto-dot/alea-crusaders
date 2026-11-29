# OLYMPIA V3 – drift, verifiering och återställning

## Hur ett beslut går genom systemet

Den ordinarie arbetsytan är Admin → OLYMPIA i ALEA DEV, `olympia-v2/index.html`. Gamla `olympia/zeus-control.html` använder delar av samma brygga. `olympia-mini`, pilotkön och den statiska baslinjen beskriver äldre arbetssätt. V2 använder GitHubs öppna PR, beslutsärenden och aktuella utgåvor. UPPSLAG och webbläsarcache kan påverka presentationen men kan aldrig auktorisera en merge.

| Uppgift | Auktoritativ källa |
|---|---|
| Latest development och main | GitHubs gren-ref, hämtad vid kontroll. En PR:s base.sha kan ligga efter. |
| PR och granskad preview | PR head, Actions och Cloudflare-kontroller på samma SHA, immutable åttasiffrig Cloudflare-host med exakt preview-manifest |
| Publicerad DEV | https://development.alea-crusaders.pages.dev/deployment-manifest.json med environment och branch development |
| Publicerad LIVE | https://lindkvistfoto-dot.github.io/alea-crusaders/deployment-manifest.json med environment main |
| Version | package.json på manifestets fullständiga SHA. Git-trädet, preview-SHA och merge-SHA har skilda roller. |
| Beslut | Supabase Auth verifierar Zeus på DEV. OLYMPIA-appen skapar en annoterad Git-tagg under olympia-decisions och det läsbara beslutsärendet. |
| Kandidat | Selektivt förslag från godkänd DEV-utveckling på exakt LIVE-bas, med head och tree i Actions-rapporten. PR kan vara öppnad utan att vara godkännbar. |
| Databas | Registren i de två Supabase-projekten och deras faktiska scheman. Historiska markörfiler i main är återställningsunderlag. |
| Bilder | Drive-original, CORE- eller ALEA-publicerarens aktiverade referens, derivat och Storage. Ett original i Drive räcker aldrig som publiceringsbevis. |

DEV-projektet är `wkiuyklzzroavclnsxna`. LIVE är `wbmosmkirsitkonejzpg`. Vid revisionen körde DEV olympia-control v103 och olympia-candidate-bridge v10. HERMES ALEA fanns på båda projekten. LIVE körde även den äldre hermes-v2. HERMES CORE är Drive → versionsbunden kö → GitHub Actions → Supabase. HERMES ALEA hanterar privata användarbilder och deras åtkomst genom den gemensamma resolvern. OLYMPIA kontrollerar dessa system och återanvänder deras publicerare.

## DEV, kandidat och LIVE

1. V2 hämtar direkt PR-lista, därefter separat kandidatstatus. Grön DEV kräver bekräftad Zeus-session, öppen och ren PR till development, färsk status, genomförda obligatoriska kontroller, verifierad appbehörighet och manifest från den exakta Cloudflare-preview som tillhör PR-grenen.
2. Vid klick verifierar servern underlaget igen. Beslutstaggen pekar på den granskade head-committen och innehåller aktör, bas och PR. Samtidiga anrop kan skapa exakt en ref. En osäker skrivning lämnas för avstämning. GitHub får den förväntade head-SHA:n vid squash-merge. Godkänd PR-preview och resulterande DEV-merge registreras separat.
3. Kandidatförberedelsen inväntar Cloudflares DEV-manifest. Vid kort fördröjning fortsätter DEV-bryggan med begränsade läsningar i bakgrunden. Om körningen avbryts eller passerar tidsbudgeten finns beslutet kvar. Använd det mergade DEV-kortets återupptagning. Befintligt atomiskt kandidatlås skyddar mot parallella beställningar.
4. OLYMPIAs request-gren startar `olympia-release-candidate.yml`. Workflowets blob, beslutande app, käll-PR, testad SHA, filomfattning och överlapp med senare DEV kontrolleras. Bygget utgår från aktuell main. Ändrade modulers statiska relativa importer läses ur Git-index utan att exekvera kandidatkoden. CI körs på kandidaten. Den OIDC-verifierade candidate-bridge öppnar release-PR. Workflowrapporten anger klar för **granskning** och binder till både head och tree.
5. Läsning av kort och slutbeslut använder samma kandidatkontroll. Den läser exakt LIVE-bas, publicerade miljöer, journal, diff, krav, CI, mergebarhet och verifierad preview. Ett tidigare rapporterat grönt resultat kan inte ersätta en aktuell kontroll. Frånvarande eller ändrad granskad head kräver nytt bygge. V3-klienten låser LIVE om den möter en äldre server.
6. GitHubs REST-merge stöder förväntad head men saknar förväntad bas. Därför verifierar bryggan en serververkställd regel om aktuell main (strict required status checks). Använd en regel som gäller OLYMPIA-appen utan bypass. Kontrollera också merge-metod och appinstallation i GitHub. Vid osäker regelstatus spärras LIVE. Ändring av produktionsregler är ett separat beslut.
7. Vid slutbeslut sparas tagg och ärende före merge. Bas och head läses om. Vid avbrott efter mergeanrop läses PR-utfallet tillbaka. Ingen automatisk upprepning av merge sker. GitHub Pages publicerar. OLYMPIA läser manifestet och verifierar att merge-committen ingår i den faktiskt publicerade historiken. Ett misslyckat Pages-jobb visas separat från en bekräftad merge.

Ett påbörjat bygge registreras i Actions-journalen. Vid pågående CI kan kandidaten lämnas för granskning med spärrat godkännande. För att ersätta ett äldre förslag med en senare samlad release använder en behörig GitHub-underhållare etiketten `olympia:replaced-by-1234` på det äldre förslaget och anger ersättarens verkliga nummer. Statusläsningen verifierar ersättarens GitHub-PR och målgren. Registreringen stoppar det tidigare förslagets slutbeslut, även om ersättaren senare stängs. Beslutsjournalen bevaras. Etiketten påstår inget om ersättarens innehåll eller godkännande.

## Beroenden och extern beredskap

Kandidatens `olympia/dependencies/PR-<nummer>.json` är en versionshanterad deklaration som ingår i den granskade releasen. Fält som stöds är `files`, `prs`, `migrations`, `assets`, `functions`, `relations` och `rpcs`. Den inbyggda basmodellen för #940 och #951 gäller även när äldre PR saknar deklaration. För en samlad kandidat måste källomfattning och journal representera hela den granskade leveransen.

- `files` anger en sökväg eller ett objekt med `path` och Git-blobens fulla `blob`. Den senare formen låser funktions- eller konfigurationsversionen. `prs` refererar till ett mergat förslag mot main som finns i kandidatens LIVE-bas. För squashad funktionalitet utan sådan PR används verifierade filidentiteter. Dynamiska importer, externa data och funktionell likvärdighet behöver uttryckliga krav.
- Nya migrationsfiler tas med automatiskt. Namn, unika versioner, historiska modifieringar och register i både DEV och LIVE kontrolleras. Bryggan jämför SHA-256 av Git-filens bytes med SQL-statements i det applicerade registret sammanfogade med LF. En ledger som har delat, normaliserat eller tappat originaltext kan ge en spärr även för funktionellt likvärdig SQL. Utred från original och godkänd appliceringslogg. Ändra aldrig historiken för att få kontrollen grön. Registerordning ensam visar inte i vilken ordning samtidiga eller manuella SQL-operationer faktiskt utfördes.
- `relations` anger `table`, `columns`, `indexes`, `policies` och `rls`. `rpcs` anger `name` och SHA-256 av `pg_get_functiondef`. Kontrollera definitioner och grants särskilt vid rättighetsändringar. `functions` anger `slug` och den granskade deployade buntens `sha256`. En Edge Function har en egen driftsättning.
- CORE-bilder anger `asset_key`, `webp_sha256`, `alpha`. Registrering, alfametadata och faktisk filhash kontrolleras. För uttryckligen planerad promotion kontrolleras DEV-bilden, därefter använder Pages det befintliga HERMES-promotionsmanifestet. För redan nödvändiga LIVE-bilder kontrolleras LIVE. För ALEA-nycklar med prefixet `hermes-alea:` verifieras publicerad projektion, jobbets hashuppgift, aktivering och att Storage-objektet finns kvar från publicerarens verifiering. Spelarens faktiska läsbehörighet provas med den etablerade resolvern.
- För ett ändrat bildberoende utan inventering visas en spärr. `"assets":[]` betyder att granskaren uttryckligen fastställt att ändringen inte behöver bildresurser. Lägg aldrig in en tom lista som generell standard för att göra en kandidat godkännbar.
- Extern läsning går endast till fasta projekt och läsändpunkter via en serverlagrad `OLYMPIA_SUPABASE_AUDIT_TOKEN` med begränsad databasläsning och vid behov funktionsläsning. Ingen klientnyckel eller LIVE-skrivnyckel ska användas här. En nekad läsning lämnar den berörda kontrollen blockerad. Reparationen provisionerar inga produktionshemligheter.

## Återställning, säkerhet och drift

Vid timeout: slå upp beslutstaggen för miljö, PR, head och bas. Läs beslutet, PR-status och merge-SHA. Läs exakt publicerat manifest och den matchande Pages-körningen. Efter konstaterad merge återupptas endast efterföljande verifiering. Vid ett beslut med okänt mergeutfall krävs avstämning. Ingen tagg, gammal kandidat eller beslutsjournal raderas automatiskt.

Inför en release bevaras LIVE-bas, kandidatträd, käll-PR, migrationsfiler och bildmanifest. Bevara även föregående registrerade bildrevision och hash vid promotion. Kod och konfiguration kan återgå via en ny granskad revert på den senast fungerande basen. Kontrollera att senare releaser inte är beroende av den ändrade koden. En Edge Function återställs med en separat driftsättning. Pröva en framåtriktad databaskorrigering eller en separat, provad återläsning. Bedöm särskilt destruktiv DDL, datakonvertering, RPC-signaturer, grants och RLS. En Git-revert återställer varken databasen eller bildregistret.

Klienten håller listcache och beslutskontroller åtskilda. DEV-status har två minuters giltighet, väntande status 30 sekunder. LIVE-diagnostik har tre minuter och högst två jämsides kortläsningar. Hela listans automatiska omladdning förblir avstängd. Miljömanifest hämtas när operatören öppnar panelen. Läsning av samma kandidats journal och PR återanvänds inom en statusförfrågan. Ett beslut gör nya läsningar. Regelkontroll, externa bilder och databaskontroller kan fortfarande dominera latensen. Någon produktionsmätning av p95 eller API-kvot över ett dygn gjordes inte inom V3.

Se även [den daterade driftinventeringen](olympia-restoration-audit.md), [den äldre beslutsbryggan](olympia-dev-decision-bridge.md) och [Kandras verifieringsmodell](testing/KANDRA.md).

## Reproducerbar verifiering

`npm ci && npm run check` kör hela vitest-sviten och bygger applikationen. `npx vitest run tests/olympia` isolerar OLYMPIA. I `tests/olympia-restoration.test.mjs` körs produktionsgrenarna för godkännande med isolerade GitHub-, Cloudflare- och Supabase-svar. Scenarierna täcker lyckad, blockerad och korrigerad kandidat samt skillnaden mellan lyckad merge och bekräftad publicering.

Kör `python scripts/olympia/verify-approval-ui.py` med Python Playwright och installerat Chromium. `CHROMIUM_BIN` kan ange en befintlig körbar Chromium. Testet startar en lokal server och avskärmar alla provideranrop. Mobil stående, liggande och desktop öppnar både arbetskort och historik. Provets slutbeslut går endast till en testdubbel. Kandra är en DEV-kampanj med testkonton och ger inte Zeus releasebehörighet.

För att undersöka en gammal kandidat: läs PR-rapportens LIVE-bas, lägg exakt kandidatträd i ett temporärt Git-index och använd `node --experimental-vm-modules scripts/olympia/verify-candidate-imports.mjs . <full-LIVE-bas>` med detta index. Utdata identifierar källa och saknad import. Artefakter och källa ska aldrig behöva köras mot LIVE för att återskapa ett sådant fel.

Releasepreview verifieras på en immutable Cloudflare-host. Kandidatens rot måste svara med en verkställd Content-Security-Policy som begränsar nätanslutningar till egen origin och DEV-projektet och formulär till egen origin. Vite skriver policyn vid automatiska kandidatbyggen. Efter kandidatjobbet hämtar `olympia-candidate-preview.yml` samma testade Actions-arkiv. När själva previewflödet uppdateras på development prövas även öppna kandidater från aktuell LIVE-bas. Flödet binder journal, källkörning, PR, head, Git-träd, DEV-commit och bas till paketets manifest och kontrollerar arkivets SHA-256. Endast statiskt innehåll läggs på kandidatens Cloudflare-gren. Lokala skript och stilmallar i startsidan måste finnas i paketet. För bundlad CSS återställs relativa importer enbart när samma referens finns i kandidatens egen galleristilmall och dess målfil finns i paketet. För äldre byggen tillämpas samma undantag för den DEV-specifika lagringsfilen `dev-storage-scope.js` som vid sammansättningen av LIVE. Flödet lägger till isoleringspolicy och publiceringsmanifest. Efter extern läskontroll av manifest, HTTP-policy och förnyad kontroll av PR/bas skrivs den fasta adressen i samma beslutsjournal. Vid omkörning kontrolleras befintligt kvitto. Kortet kan visa verifierad preview även medan grenskyddet spärrar godkännande. V3-bryggan accepterar endast läsoperationer från immutable preview-originer.


På DEV och OLYMPIAs PR-previews inkluderar Vite sessionsfilen från repositoryts rot. Den låter befintliga lagringsnycklar ligga kvar på Cloudflares separata originer. På en äldre delad origin gäller den befintliga DEV-avgränsningen.

### När en kandidat saknar preview eller strikt grenskydd

Öppna kandidatens Actions-körning och kontrollera jobbet `publish_preview`. För en äldre kandidat som plockas upp vid en DEV-uppdatering, öppna körningen **OLYMPIA candidate preview** på `development`. Felsteget visar om artefakten har gått ut, Cloudflare saknar behörighet eller den publicerade adressen saknar rätt manifest eller HTTP-policy. Ett utgånget paket medför att kandidaten måste verifieras på nytt. Vid nätfel går det att köra om previewjobbet. Granska journalens senaste previewkvitto för samma PR och head.

En GitHub-administratör kan lägga till regeln i [olympia/main-strict-check.ruleset.json](../olympia/main-strict-check.ruleset.json) via **Settings → Rules → Rulesets → New ruleset → Import a ruleset**. Den kräver GitHub Actions-kontrollen `check` och uppdaterad gren för `main`. Kontrollera att regeln är aktiv och att releaseappen omfattas. Regeln gäller parallellt med befintliga skydd. Uppdatera sedan kortet i OLYMPIA. Förhandsgranskning, DEV-merge och slutligt LIVE-beslut är separata händelser.
