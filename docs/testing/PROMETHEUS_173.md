# PROMETHEUS 173 A–J · REBIRTH

REBIRTH är en fristående Bystrid i DEV. Den använder samma PixiJS 3D-modeller, GAIA-terräng, rörelser, ljus och kamerafunktioner som spelet. Den ordinarie stridsvyn finns kvar. Inga konton, sparade strider, databasändringar eller nya bildfiler behövs.

## Starta

Gå till **REBIRTH 173** i DEV:s figurverktyg eller öppna `/dev-tests/prometheus-173/index.html` i DEV. Välj Film, 1014 och Realism för mobilprovet. Använd 1888 för datorprovet. Testa MAX separat. Håll fliken synlig och stäng annan aktiv 3D. Spara resultaten med **Spara JSON** före nästa mätning. Om fliken döljs avbryts pågående prov. Redan avslutade delar ligger kvar.

- **Spela scen** visar det valda steget. I J visas den nya vyn. I G–J kan du välja en figur direkt i bilden, pausa och trycka på en ledig hex. Bekräfta med **Gå**. **Planera** återställer startpositionerna och pausar. **Automatik** återtar sekvensen. I och J erbjuder även figurval via namn och ett lokalt T20-slag.
- **Mät steg** låser reglagen och kör det valda steget från början. En lång körning varar minst 60 s per prov efter förberedelser. 10 s testar bara funktionen.
- **J · Jämför** kör tre prov. Börja gärna med en kamera för att jämföra med det tidigare mobilprovet. Kör sedan med båda kamerorna. Varje omgång kräver minst tre minuter vid 60 s per prov.
- **Mät A–J** innehåller 16 prov inklusive fem i F och tre i J. Räkna med drygt 16 minuter inklusive laddning. För att undersöka värmepåverkan kan J upprepas separat efter nedkylning.

## Vad varje steg tillför

| Steg | Innehåll | Kontroll |
| --- | --- | --- |
| A | Tom WebGPU-yta | Kostnad före terräng och modeller. |
| B | GAIA 144 med mark och objekt | Granska ruiner och mark i 80°. |
| C | Lyra, Astrid och Evalin | Tre hjältar på samma positioner genom alla prov. |
| D | Eldsalamandern och fyra skelettvakter | Jämför med C i vila. |
| E | Rotation, gång, hugg, parering och eld | Följ Evalins steg och Astrids sköld. A–E använder grundljus. |
| F | Full profil, utan skuggor, full profil, utan effekter, full profil | Jämför varje avsteg med båda grannarna. E till F byter även kantutjämning och ljus. |
| G | Markeringar, valbara kroppar och vägar | Kontrollera markkontakt, hinder, stängd kant, max sex steg och val via touch. |
| H | Samtidig närbild | Kontrollera par och fond. H använder alltid båda kamerorna. |
| I | Turordning, T20 och lokala händelser | Ett nytt förutbestämt slag var 2,5 s med simulerad leverans efter 160 ms. |
| J | Bystrid → REBIRTH → Bystrid | Jämför takten med medelvärdet från två kontroller. Bildproven ska matcha. |

Samma sekvens om 20 s återkommer i E–J. Evalin och Astrid går, Astrid och en vakt turas om att parera, Lyra kastar eld och eldsalamandern anfaller. Kamerorna får samma tid och poser. De delar WebGPU-enhet och resurser där profilerna är kompatibla. Kartan och närbilden har var sin rityta även när turordningen ändras. Vid köstopp räknas missade bildperioder. Provet försöker aldrig spela ikapp genom att skicka flera kopior i samma puls.

## Vad J faktiskt jämför

Kontrollerna kör den befintliga kartstyrningen `pixiBoard`, inklusive SVG, positionsarbete och projektion. En adapter låter samma 3D-renderare rita de förutbestämda poserna i alla tre körningarna. Den äldre SVG-ytan klipps för att undvika dubbla synliga markeringar. REBIRTH går direkt från gemensam scen till ritytorna. Mätningen isolerar kartstyrning och projektion. Den omfattar varken hela kampanjsidan, målning av en extra synlig SVG-karta, databassvar eller fullständiga byten av stridsvyns HTML.

Vid uppvärmning jämförs alla pixlar i de aktiva ritytorna vid 1, 10 och 15,4 sekunder (gång, parering och eld). Endast antal och avvikelser sparas i rapporten. Olika bilder, tom bild, ofullständigt innehåll, uteblivna svar, ändrad profil, mjukvarurendering, för kort mätning eller mer än 10 % avvikelse i takt mellan kontrollerna hindrar en slutsats. Identiska prov gäller de utvalda tidpunkterna. Kontrollera även rörelse, hår, ansikten, händer, fötter, eld, skuggor, parering och övergångar visuellt.

## Bedömning

Kräv fysisk WebGPU, båda vyerna och minst 60 s. Varje vy och samtidiga par ska nå minst 59,5/s utan missade bildperioder, P95 högst 18,5 ms, P99 högst 25 ms och inga intervall över 50 ms. P95 från ritstart till svar ska vara högst 11 ms och från webbläsarpuls till svar högst 16,67 ms. Jämför även ett varmt prov med ett kallt. Anteckna enhet, webbläsare, skärmfrekvens och temperaturförhållanden.

Bildtakten avser inlämningar. Ett bildpar kräver samma puls. Ett kösvar kommer när webbläsaren meddelar att GPU-arbetet är klart. Skärmens slutliga presentation mäts inte. CPU-tiden i tabellen avser ritning fram till inlämning. Kostnaden före ritstart kan synas i puls till svar. GPU-tidsstämplar tas när de stöds. Saknat värde betyder okänd tid. Skuggpass ingår i GPU-tiden. En summerad GPU-tid för ett par kräver två tidsprov på samma puls.

Om F ger stort utslag för skuggor, granska solens och eldens uppmätta pass separat. Om H sänker takten, jämför G med H och följ köstopp och svar. Om J har lika låga resultat i alla tre körningarna räcker ett byte av kartstyrning sannolikt inte. Om J går bra men vanlig Bystrid hackar, mät ombyggnad av HTML, återanslutning och synk i [det befintliga provet](PROMETHEUS_172.md) på samma maskin.

## Kontroller i kod

Kör `npm test -- tests/prometheus-173` och `ALEA_BUILD_ENV=development npm run build`. Vite kontrollerar att provet inte importerar spelets startfil. Testerna täcker bland annat scenen, kartstyrningen, pekytor, vägar, tidplanen, avbrott, GPU-svar och villkoren för jämförelsen. Simulerade tider och lokal mjukvarurendering ger inget besked om 60/60 på fysisk hårdvara.
