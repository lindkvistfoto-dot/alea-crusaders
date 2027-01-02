# PROMETHEUS 174 A–J · REBIRTH II

Öppna **REBIRTH II · 174** i figurverktygen för DEV eller gå till `/dev-tests/prometheus-173/index.html?plan=174`. Tryck **Kör 174 A–J** en gång. Standardvalet är Realism för kartan och närbilden. För en separat serie kan kartan sättas till Film eller MAX. Profilen för E och F är alltid låst enligt tabellen.

Hela serien tar 23 min 40 s i mätfönster plus laddning och uppvärmning för de 53 proven. Kort funktionstest tar 1 min 46 s plus förberedelser. Det ger inget prestandabesked. Sidan ber om att få hålla skärmen vaken under körningen. Låt fliken vara synlig. Om fliken döljs, WebGPU förloras eller du trycker Stoppa avslutas provet. Redan färdiga rader finns kvar för export. Senaste serien sparas i samma fliks sessionslagring när det går. **Spara JSON** sparar mätningar och jämförelser utan bilddata.

## Samma scen

Varje prov kör hela den lokala stridspanelen från 173 I i Skelettbyn. Åtta figurer, samma startpositioner och samma 20 sekunder med gång, anfall, parering och magi upprepas. Kartan har 80° lutning och 1014 × 1014 px utanför B. K2 använder Realism med samma utsnitt och motiv som i 173. Panelen har lokala händelser och inga kopplingar till kampanjdata. Inställningar, modeller och regler i pågående spel ändras inte.

| Steg | Vad som mäts | Att tänka på |
| --- | --- | --- |
| A | Båda kamerorna, K1 ensam, båda igen. 60 s var. | Jämför kartans bildtakt och GPU-tid med och utan samtidig närbild. |
| B | K1 vid 512, 692, 800, 900, 1014 och 1888 px. | Bara den kvadratiska ritytan ändras. Kamera, modellval och skuggor använder samma 1014-referens. Figurtrianglar och solskuggans storlek jämförs vid tre tidpunkter. |
| C | Utan mark, växter, ruiner och objekt eller hela GAIA i tur och ordning. | Döljer färg och skuggkastare, behåller höjddata, fotfäste och rörelse. Lagren redovisar geometri före siktsortering. |
| D | Figurernas geometri tillsammans, förenklade material och därefter Lyra, Evalin, Astrid, skelettvakterna och eldsalamandern var för sig. | Rigg, kontakt, ljuskällor och animation fortsätter. Materialprovet bevarar vertexkod för rörelser och hår. Titta främst på GPU-tiden eftersom själva bytet också använder CPU. |
| E | Film med solskuggan av, eldskuggan av och båda av. | Ljuskällor och eftereffekter behålls. En ensam eldskugga räknas fortfarande som eld. |
| F | Realism med statiska solskuggor bakade före mätning. | En visuell kandidat. Bakningen tonar även fyllnadsljus. Figurer och rörligt gräs kan sakna kastskuggor från statisk miljö. Bakningstid och extra färgbuffertar redovisas separat. |
| G | Återanvändning av beräknat fotfäste i K2 inom samma puls. | Kräver samma höjdyta, figur och indata. Annars räknas kontakten om. Varje vy har egen rigg, kamera och material. |
| H | Gemensam kö med överlapp, vänta på närbild, separata kögränser på samma enhet och två WebGPU-enheter. | Två enheter kan dela samma fysiska GPU. Båda vyerna måste fortfarande kunna starta på samma puls. Ett misslyckat försök får en felrad. |
| I | Tre minuter på samma renderare utan ny uppvärmning mellan minuterna. | Varje minut har ett eget mätfönster. Kvitton samlas in vid gränserna. Hastighetsförändring bevisar ingen specifik värmeorsak. |
| J | Referens, delad markkontakt med separata kögränser på samma enhet, referens igen. 60 s var. | Kandidaten behåller full grafik. Inga uteslutningar från C–F följer med och inget aktiveras i spelet. |

## Läs resultatet

B–H kör 20 s per prov. Varje variant jämförs med medelvärdet av närmaste referens före och efter i samma steg. Vid över 10 % skillnad mellan referensernas bildtakt eller uppmätta GPU-median markeras jämförelsen som osäker. Uteblivna eller för få GPU-prov räknas aldrig som noll. Senare delprov fortsätter efter enstaka fel. Två fel i följd, förlorad baslinje i första provet eller avbruten uthållighetsmätning stoppar serien.

Rapporten sorterar de största uppmätta GPU-minskningarna i C–E. Vissa tester överlappar och E kan använda en annan profil. Raderna är ledtrådar till nästa optimering och ska inte summeras. En negativ GPU-skillnad betyder lägre tid. Positiv skillnad i fps betyder högre bildtakt. Kötid och GPU-tid kan överlappa.

I B, F, G, H och J jämförs renderade ytor vid 1, 10 och 15,4 s med motsvarande referens, utanför tidtagningen. I B omskalas bara jämförelsebilden till 1014 px. I övriga prov jämförs varje vy i sin egen upplösning. Antal ändrade pixlar, medelabsolutfel per RGBA-kanal och största kanalskillnad avser 0–255. En tom eller oläsbar yta ger ingen godkänd bildkontroll. Tre identiska prov säger inget om mellanliggande rörelser, HTML-panelen eller skärmens slutliga bild.

J kräver en full serie utan felrader, fysisk WebGPU, verifierad delning, stabila referenser och helt identiska bildprov för både kandidat och kontroll i båda vyerna. 173:s krav för godkänd bildtakt gäller K1, K2 och par under minst 60 s. Minst 59,5 fps, inga missade bilder, inga köstopp, P95 högst 18,5 ms, P99 högst 25 ms, alla kvitton, svar P95 högst 11 ms och latens P95 högst en bildperiod. Inga begränsade eller ofullständiga vyer tillåts. Ett godkänt J gäller bara den testade konfigurationen.

## Riktat växtprov med två WebGPU-enheter

Öppna `/dev-tests/prometheus-173/index.html?plan=174&test=split-plants` och tryck **Starta växtprovet**. Serien har tre mätfönster på 60 s plus uppvärmning. Kamerorna använder varsin WebGPU-enhet och separata kögränser enligt 174 H i alla tre prov. De följer samma stridsklocka och båda måste vara redo för ett nytt bildpar. Profilen är Realism för både K1 (1014 × 1014) och K2 (706 × 528).

1. Med växtlighet.
2. Utan de separata GAIA-lagren för gräs, undervegetation och murgröna enligt 174 C, nu i båda vyerna. Både färg och skuggkastning döljs, även när närbilden byter detaljnivå. Små detaljer i murverket, markens förberäknade kontakttoning och den målade fonden lämnas kvar.
3. Med växtlighet igen i nya scener.

Rapporten jämför mittenprovet med medelvärdet av referenserna. Den kontrollerar att växtlagren var dolda vid varje mätt ritning i båda vyerna och att figurtrianglar, kamerastorlek och solskuggans upplösning matchade vid tre tidpunkter. Skillnader i pixlar förväntas när växtlighet försvinner. Om referensernas bildtakt eller tillgängliga GPU-medianer skiljer mer än 10 % visas råvärden utan slutsats om vinsten. Mjukvarurendering gör ett funktionstest med kortare uppvärmning utan pixelprov.

I JSON-filen är `study` lika med `splitPlants`. `withinTarget` avser bara mittenprovets 60/60-gränser. `verified` är alltid falskt eftersom detta inte är en kontroll med full grafik. Resultaten lagras separat från den fullständiga serien i samma flik. Ingen kampanj eller ordinarie spelvy ändras.
