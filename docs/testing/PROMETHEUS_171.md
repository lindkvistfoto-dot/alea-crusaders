# PROMETHEUS 171 A–J · gång i strid

Jämför med [DEV 170](https://github.com/lindkvistfoto-dot/alea-crusaders/commit/e848d0ad9d0c8de3ca8d3d9f970100b97682f4d2). Provet gäller förflyttning med 3D-figurer i strid. Målet är samma eller bättre bild och 60 samtidiga bildpar per sekund på fysisk hårdvara. Den vanliga gångvägen i DEV har en gemensam visuell klocka. Rutt, räckvidd, förbrukad förflyttning, turordning och serverbeslut är oförändrade.

| Del | Ändring | Kontroll |
| --- | --- | --- |
| A | Egen steglängd och takt för fyra gående modeller | Mät en rak sträcka i standardtempo. |
| B | Stegfasen följer den tillryggalagda sträckan | Följ foten mot en sten under hela markkontakten. |
| C | Mjuk start och inbromsning på samma klocka som hexen | Prova en och fem hex. Kontrollera båda ändarna. |
| D | Lägre hastighet vid sväng och gradvis ändrad riktning | Prova 60°, 120° och vändning. Alla bekräftade celler ska passeras. |
| E | Evalin lyfter bakre foten först och återgår till stridsställning | Kontrollera spjuthand på båda sidor, med och utan spjut. |
| F | Längre övergång för spjut, händer, stav, svärd och sköld | Kontrollera grepp, armbågar, rustning och silhuett. |
| G | En förlängd rutt behåller aktuellt läge och fart | Utöka under marsch och medan figuren redan bromsar. Byt SVG till målcellens karta. |
| H | Gemensam position och begränsad tidsökning när ritkön varit upptagen | Kontrollera att samma bildpuls bara kan flytta figuren en gång. |
| I | Direkt positionsberäkning för markfigurer på den styrda rutten | Kontrollera zoom, hex, klick, hovring, flygning och planering. Övriga transformationer läses fortfarande från SVG. |
| J | Mät flyt delar upp förflyttningar per modell och kamera | Bekräfta att två vakter eller två turer aldrig bildar ett gemensamt intervall. |

## Tempo vid inställning 80

| Modell | Steg per hex | Steg per minut i jämn fart | Sekunder per hex i jämn fart |
| --- | ---: | ---: | ---: |
| Astrid | 3 | 160 | 1,125 |
| Skelettvakt | 3 | 150 | 1,200 |
| Lyra | 4 | 168 | 1,429 |
| Evalin | 5 | 192 | 1,563 |

En rak sammanhängande sträcka tar ytterligare 0,26 sekunder totalt för start och stopp. Fem hex med Evalin tar cirka 8,07 sekunder jämfört med 2,40 tidigare. Kurvor och upptagna ritköer kan förlänga tiden. En ny stridshandling eller tur har fortsatt företräde. Förflyttning i utforskning, elementarens tempo och ICARUS behåller sina tidigare inställningar.

## Automatiska prov

Kör `npm test -- tests/prometheus-171 tests/prometheus-live-travel tests/prometheus-combat-route tests/prometheus-combat-walk tests/prometheus-ally-gaits tests/prometheus-stage-facing tests/prometheus-pixi-board tests/prometheus-second-camera`.

- Ruttproven täcker 30, 60 och 144 Hz, svänghastighet, nytt ankare, fortsatt förflyttning, omförsök inom samma puls och längre avbrott. Riggen provas med verkliga ledmatriser och speglad utrustning.
- I integrationstestet används simulerade ritbesked och 120 pulser på 60 Hz. Kamerorna ska få samma position, riktning och gångfas genom ett kartbyte. Ett uteblivet besked ska synas som ett längre intervall.
- I Chromium med vanlig SVG-animering och simulerad tid jämfördes en fem hex lång rak rutt vid 60 Hz på plan mark med 170. Evalins stödjande fot gled tidigare cirka 81 cm under 300 ms. Vid jämn gång i 171 var avvikelsen under 1 mm. Förlängning från en till två hex vid 316,67 ms gav tidigare 21,4 cm bakåthopp. Vid samma tidpunkt och under inbromsning vid 1 700 ms i 171 var skillnaden i position före och efter förlängningen noll. I ett separat prov där rutten förlängdes 100 ms före stoppet bevarades ledmatriserna vid bytet. Under återgången till gång kunde båda fötterna samtidigt vara upp till 4 mm ovanför marken. Kontrollera även svängar och ojämnt underlag i rörelse.
- I bildprovet jämfördes de fyra figurerna i vila vid 1 000 ms i Film på kartan och Realism i Kamera 2. Alla åtta bildpar var pixelidentiska med 170 i Chromium med SwiftShader. Gångposerna ska ändras och behöver granskas i rörelse.

## Provstrid på fysisk dator

Följ [protokollet för två kameror](PROMETHEUS_169.md). Använd samma ljus, utrustning, rörelseinställning, upplösning, zoom och scen i båda versionerna. Kör Film med Realism och MAX separat. Börja med kalla resurser, upprepa med varma.

Välj **Mät flyt** före första steget. Gå med varje hjälte och två olika vakter, även på GAIA-sten, med två bakgrundsfigurer. Låt en förflyttning följas av omedelbar attack, parering eller ny tur. Byt fokus, zooma och prova att klicka på huvud, fötter och vapen utan guldkontur. Hexen ska ligga på marken. Kontrollera även att motståndarens utseende och synlighet följer ordinarie regler.

Välj **Stoppa och visa** efter minst 60 sekunders aktiv rörelse. Läs **Förflyttning per figurmodell** tillsammans med kartans och Kamera 2:s samlade resultat. Bildpar kräver samma rörelse på samma puls i båda vyerna. P95, P99, längsta intervall och korta hack ska granskas även om genomsnittet är bra. Rapporten mäter inskickade bilder. Verklig skärmvisning, rörelsens utseende och hela stridens 60/60 kräver ett separat hårdvaruprov.
