# PROMETHEUS 37 i DEV

## Välj hur stridsfigurerna visas

I äventyrsvyn finns **Figurer** vid kartans zoomreglage för både SL och spelare. Varje webbläsare minns sitt eget val om lokal lagring är tillåten. På en separat stridskarta kan kameraraden vara dold. Välj då läge före striden. Inställningen gäller PROMETHEUS-duellen mellan Astrid och skelettvakten. Den påverkar varken övriga karteffekter eller tärningarna.

| Läge | Högsta bildbredd | Mål vid slag | Mellan slag |
|---|---:|---:|---|
| Auto | 560 px | 30 bilder/s | Adaptiv vila |
| Mellan | 368 px | 30 bilder/s | Adaptiv vila |
| Sparläge | 256 px | 20 bilder/s | Ordinarie kartfigurer |
| 2D | Ordinarie kartfigurer | Ordinarie karteffekter | Ingen 3D-arbetstråd |

Auto och Mellan sänker detaljnivån vid belastning och höjer den först vid nästa klipp. Sparläge skapar bara den enklaste av de tre modellerna för visning. Vid sex tunga provbilder i följd på lägsta nivån går visningen över till vanliga kartfigurer. Vila har en egen mätning. Om arbetstråden slutar svara under en rörelse eller om riggen inte kan läsas återställs också kartan.

**Prova 3D igen** börjar om med den sparade inställningen. Ett tillfälligt avbrott ändrar inte valet för nästa strid. Inställningen sparas i webbläsaren under `alea.dev.prometheus.quality.v1`. Spelvärden, extra serveranrop och nya databasfält behövs inte för valet.

## Byt rörelse eller modell

I `features/map/prometheus/rigs.js` anges rörelseversion, fil och format för det befintliga duellparet. Astrids nya rörelse i `astrid-37.js` bygger på tyngdöverföringen i Bystrid 33.5. Den är anpassad till de befintliga 58 lederna och deras tider för fotisättning. Fötterna ligger kvar och tillägget avtar före vapenkontakt. Modellen och klippen från 05–10 finns kvar. Vid byte av geometri behöver export, format och leder stämma med renderaren. En rörelse med samma leder kan uppdateras för sig.

`contact.js` använder stridsmotorns upptagna hexar. En kontakt över två kanter siktar mitt emellan dem. Provet täcker samtliga nio grannpositioner och sex rotationer kring en triangel. Detta förbereder gravgasten på 3,25 meter. Dess rigg och stridshändelser återstår att koppla in. Den aktiva duellen är fortsatt begränsad till två enhexfigurer.

## Kontrollera ändringen

Kör `npm test -- tests/prometheus` och `npm run build`. På betrodd DEV-kod används testkampanjen enligt [Kandra](KANDRA.md) och den ordinarie äventyrsvyn enligt [PROMETHEUS 05–10](PROMETHEUS-05.md).

1. Välj Auto hos SL och Sparläge hos spelaren. Kontrollera att endast SL ser vilorörelser. Byt till 2D mitt i ett anfall och kontrollera att båda kartfigurerna syns och kan väljas.
2. Ladda om med 2D. Kontrollera att ingen PROMETHEUS-arbetstråd startar. Välj Auto och kontrollera att den senast bekräftade handlingen inte upprepas.
3. Prova CPU-begränsning i webbläsaren. I stridsramen visar `window.aleaPrometheus.stats()` vald nivå, aktuell bredd, målfrekvens och eventuell orsak till 2D. Välj **Prova 3D igen** när belastningen sjunkit.
4. Kör miss, parering, träff och nedkämpning från olika håll. Jämför samma utfall på båda skärmarna. Kontrollera också dold flik, minskad rörelse, figurer utanför vyn och avbruten laddning. Mät faktisk prestanda på telefon och dator separat.
