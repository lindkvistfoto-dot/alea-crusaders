# ARCANE MESSENGER V1.1

## Inkorgen under spel

Porträttkolumnen visar deltagare och SL. Kuvertet på ett porträtt öppnar personens olästa privatbrev. Ett litet kuvert på panelramen summerar olästa grupp- och systembrev och öppnar inkorgen, även från infällt läge.

I personpanelens meddelandeflik finns Inkorg, Privat, Följet och System. Ett klick på Astrid medan Följet är öppet växlar till den permanenta privatkonversationen med Astrid. Ett oskickat gruppbrev väntar i skrivfältet när användaren återgår till Följet. Utkasten lever i den öppna personvyn och tas bort när vyn avvecklas eller kontot byts.

Inkorgen visar ett avsnitt per konversation och tidsperiod med senaste brev, tid, antal brev och personligt antal olästa. Ett klick på ett äldre avsnitt öppnar första olästa brevet där, eller avsnittets första brev när allt är läst. Äldre och nyare brev går att nå genom scrollning. Tillbaka återställer inkorgens position. Att öppna översikten kvitterar inga brev.

## Spelmöten och lagring

Migrationen `20261128153943_messenger_session_sections.sql` bygger vidare på V1.0-migrationen `20261128134311_arcane_messenger.sql`. Den tillför två kolumner på befintliga meddelanden och ett index för konversation, period, möte och sekvens. Den privata insättningstriggern hämtar mötesstatus från kampanjens befintliga `game_sessions` i samma databasoperation som brevet lagras. DM, gruppbrev och automatiska utmärkelsebrev passerar samma trigger.

| Tidpunkt vid lagring | Avsnitt |
| --- | --- |
| Kampanjen saknar registrerade möten | Före första spelmötet |
| Ett möte har status active eller paused | Det mötets ID, titel eller löpnummer och datum |
| Senaste mötet är stängt | Mellanperiod med det avslutade mötets ID som ankare |
| Brevet fanns före migrationen | Tidigare kommunikation |

När nästa möte startar ändras den tidigare mellanperiodens rubrik från exempelvis ”Efter spelmöte 7” till ”Mellan spelmöte 7 och 8”. Brevet behåller sitt ankare. Äldre brev saknar en lagrad observation av mötets tillstånd vid sändning. De bevaras med oförändrade brev-, konversations- och kvittoidentiteter.

`messenger_sections` grupperar de läsbara breven vid förfrågan. Samma meddelande har ett enda innehåll i databasen. Både inkorg och chatthistorik använder samma mötesrubriker. Inkorgen hämtar 35 avsnitt åt gången. Den ordinarie, personliga realtidssignalen väcker öppna vyer när brev, kvitton eller mötesuppgifter ändras. Text, mottagare och förhandsvisningar hämtas därefter genom de behörighetskontrollerade läsvägarna.

## Säkerhet och verifiering

Den nya SQL-funktionen och de två läsvyerna använder anroparens rättigheter. Tabellen för konversationer avgränsar läsningen till rätt kampanj och till DM-deltagarna respektive systemmottagaren. Förhandsvisning och avsnittsmetadata härleds efter dessa kontroller. Räknaren använder mottagarens befintliga kvitto. Meddelandetext och rubriker sätts som text i gränssnittet.

| Prov | Lokalt verifierat |
| --- | --- |
| Migrering och historik | Ett brev skapat före migrationen finns kvar under Tidigare kommunikation. Samma DM-ID används före, under, mellan och efter möten. Pausade möten behåller sitt ID. |
| Inkorg och kvitton | Två privata mottagare, gruppbrev och personliga systembrev. Exakt en rad per avsnitt. Uppdatering, sortering, paginering och individuella olästa i äldre avsnitt. |
| Behörigheter i PostgreSQL | Anonyma anrop nekas. En utomstående får tom inkorg och inga mötesetiketter för kampanjen. En tredje kampanjdeltagare ser gruppens brev och sina egna DM men får inga rader eller förhandsvisningar för två andras DM. Direkt ändring av ett brevs mötestillhörighet nekas. |
| Inkorg i webbläsare | Fyra meddelandevyer, länken tillbaka, byte via porträtt och olästprioritet. Skilda utkast för två deltagare och Följet. Nytt brev uppdaterar den befintliga raden. Samma tester kördes med simulerade brev mot DEV-bygget och den fristående offlinefilen. |
| Lång historik | 140 brev, paginering åt båda håll, första olästa i ett äldre avsnitt, läskvitton endast för visade brev, läge bevarat när nya brev kommer och vid hämtning av äldre brev. |
| Mobil och desktop | Chromium med 360 × 740, 390 × 740, 390 × 844 och liggande 844 × 390 samt desktop. Infälld ram 3 CSS-pixlar, samma porträttkolumn genom tre lägen, oberoende scroll, 1/3/5/8 personer och nåbar skickaknapp vid förminskad viewport. |
| Äventyrsvyn | Det befintliga scenariot Kryptans dörr kördes lokalt för spelare och SL på mobil och desktop genom utforskning, strid och återupptagning. Panelprovet mätte också oförändrad kartgeometri och kamera under utdragning. |

I ett lokalt PGlite-prov med 972 brev under 12 möten och 36 avsnitt hämtades de 35 första avsnitten tio gånger. Medianen var 11,5 ms direkt efter massinsättningen och 8 ms efter uppdaterad databasstatistik. Mätningen gäller SQL-frågan i den lokala wasm-miljön. Tid över nätverk och bildfrekvens på fysisk spelhårdvara är inte uppmätta.

Både panel och grafik återanvänder V1.0. Grupp- och systemmotiven från HERMES används på raderna i inkorgen. Inga nya bilder behöver publiceras.

## Beroende och leveransläge

Arbetsgrenen `feat/arcane-messenger-chronicle` bygger på V1.0-commit `1fc6ace` i PR #983. Vid kontrollen var #983 öppen mot `development` på `70e6ef3`. Sex kontroller var gröna för V1.0 och GitHub rapporterade `mergeable: true`. V1.1 kan granskas separat genom att jämföra arbetsgrenen med `1fc6ace`. Om V1.0 squashas eller ersätts ska endast V1.1-ändringarna läggas ovanpå den godkända V1.0-versionen.

DEV-bygget och webbläsarproven lyckades. Den lokala testsviten rapporterade 2 165 godkända tester i 354 testfiler. En publicerad V1.1-preview, V1.1-migration i Supabase DEV, autentiserat flerklientsprov där och GitHubs CI- och mergebarhetsbesked för V1.1 återstår. Tangentbordet provades med förminskad viewport. Prov på fysisk mobil återstår.

## Åtkomstkontroll

| Väg | Operation och observerat resultat |
| --- | --- |
| GitHub REST och webben | Läsning av PR #983, grenarnas SHA och check-runs lyckades. Webbsidan visade ”Sign in” och ”Sign in to comment”. |
| Git över HTTPS | Provpush av V1.1-grenen till origin gav `fatal: could not read Username for 'https://github.com': terminal prompts disabled`. |
| GitHub CLI | `gh auth status` gav `You are not logged into any GitHub hosts.` |
| Supabase Management API och webben | Läsning av DEV-projektet via Management API gav HTTP 401, `No access token provided`. Projektets kontrollpanel ledde till ”Sign in to your account”. |
| Supabase CLI | `supabase projects list` gav `AccessTokenRequiredError`. |
| Anslutna integrationer | GitHub och Supabase har skrivverktyg under `mcp__codex_apps__github_*` och `mcp__codex_apps__supabase_*`. Uppdraget undantar det verktygsutrymmet. Inga integrationsanrop gjordes. Den fristående CLI-konfigurationen listade noll MCP-servrar. |
| Cloudflare Pages och databasmigrering | Cloudflares befintliga PR-deploy var framgångsrik för V1.0 enligt GitHub. Ny branch-preview kräver publicerad commit. Repots ordinarie migrationsjobb startar vid push till development. |
