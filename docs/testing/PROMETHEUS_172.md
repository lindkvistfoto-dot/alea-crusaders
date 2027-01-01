# PROMETHEUS 172 A–J · två kameror i Bystrid

I provstriden efter [171](PROMETHEUS_171.md) lämnades 12 044 av 12 719 planerade bildpar in under 213,5 s. Det motsvarar 56,27 par/s. Vid 665 pulser saknades båda bilderna och vid tio saknades bara närbilden. Det längsta intervallet var 583,30 ms under Evalins förflyttning. P95 var 16,80 ms mellan webbläsarpulser, 33,20 ms mellan par och 24,20 ms från puls till båda svaren. 5 021 närbilder togs i begränsat läge, inklusive vila. De siffrorna visar var bilder föll bort. Orsaken till det längsta stoppet är fortfarande öppen.

| Del | Ändring | Kontroll |
| --- | --- | --- |
| A | Mät puls, start, inlämning och svar för varje vy på samma klocka. | Öppna de sex längsta intervallen och de sex långsammaste bildparen. Jämför pulsnummer med kartans logg. |
| B | Jämför delad WebGPU-enhet med två enheter under samma schema. | Håll scen och bildkvalitet fasta. Kontrollera faktiskt läge och enhet i rapporten. |
| C | När kartan har svarat får föregående närbild ligga kvar medan nästa par lämnas in. | Högst tre obesvarade inlämningar totalt och högst två per vy. Ett fel ska frigöra plats utan att räknas som svar. |
| D | Behåll rytmen efter en missad puls och skilj korta luckor från långa stopp. | Följ omförsök, upptagna platser per vy och uppskattade förlorade kartbilder. Samma puls får bara flytta figuren en gång. |
| E | Förbered reservfigurer i lugna lägen och märk texturstarterna med motiv. | Starta kallt, gå direkt med Evalin och byt till Lyra. Kontrollera att synliga figurer har företräde. |
| F | Förbered och dela samma avkodade ARCANE-mynt inom varje renderare. | Fäll fyra fiender. Alla mynt ska behålla egen position, vinkel och fallrörelse samt hela texturens detaljnivåer. |
| G | Uppdatera behöriga porträtt lokalt när det är säkert, samla bildsvar och läs tärningarnas layout tillsammans. | Prova spelarvy och SL, ny tur, ändrad sikt, inkallning och två tärningar. Vid osäkerhet ritas stridsvyn om. |
| H | Mät solens och eldens skuggpass var för sig på WebGPU med stöd för tidsstämplar. Utöka återanvändning av oförändrade skugglager. | Kontrollera skuggor med och utan eld, rörligt gräs, andning, roterad kamera och fall. Saknat tidsprov betyder okänd kostnad. |
| I | Skydda statister mot enstaka sena pulser och ge Evalins spjut plats i en ensam gångbild utan att zooma ut. | Kontrollera detaljnivå i rörelse och vila separat, båda spjuthänderna, sväng och övergång till duell. |
| J | Pröva helheten mot tidsmål, innehåll och referensbilder. | Kontrollera attacker, pareringar, fall, fond, riktning, markkontakt, hex och klickyta i båda vyer. |

## Kontrollerat köprov i DEV

Följ [protokollet för två kameror](PROMETHEUS_169.md) med GAIA, Film 1 888 × 1 888, 80°, Realism 706 × 528 och båda vyerna synliga. Upprepa MAX separat. Delning kräver kompatibel hårdvara, WebGPU och Realism i Kamera 2. MAX i närbild behåller sin fristående väg. Ingen sänkning av upplösning, material, skuggstorlek eller rörelsetakt ingår.

Sätt vid jämförelse nyckeln `alea.dev.prometheus.172.queue` i flikens sessionStorage och ladda om. Ta bort både den och `alea.dev.prometheus.169.queue` efteråt. Den äldre nyckeln används bara när den nya saknas. Varje läge kan även köras med suffixet `-no-retry` för att isolera effekten av omförsök.

| Värde | WebGPU-enheter | Tillåtna inlämningar |
| --- | --- | --- |
| `serial` eller äldre `shared` | En | Föregående närbild ska ha svarat före nästa karta. |
| `overlap` (standard när delning stöds) | En | Föregående närbild får överlappa nästa par. |
| `split` | Två | Samma regler som för överlapp. |
| `separate` | Två | Oberoende platskontroll som i tidigare fristående läge. |

Kör **Mät flyt** före första steget. Välj **Stoppa och visa** efter minst 60 sekunders aktiv rörelse per körning. Byt aldrig profil mitt i ett jämförande prov. Börja med kalla resurser, upprepa varmt och växla ordning på lägena. Notera drivrutin, skärmfrekvens och version. Granska den första förflyttningen, ett kort hack mitt i rörelse och det längsta stoppet separat. Tiden för ett bildpar inkluderar väntan på återanrop. De två svaren kan komma från samma kö. Ett intervall redovisas vid pulsen efter luckan. Antalet långa intervall och uppskattat antal förlorade bilder har olika enheter.

Målet är 60/60. Kräv minst 59,5 bilder/s i varje aktiv vy och 59,5 samtidiga par/s, kompletta par, P95 högst 18,5 ms och P99 högst 25 ms mellan bilder samt inga stopp över 50 ms. P95 från start till båda svaren ska vara högst 11 ms och från puls högst 16,67 ms. Kontrollera att alla svar har kommit, att inga synliga detaljer försvunnit och att hela försvaret syns även när pareringen misslyckas. Välj inte ett snabbare köläge om fördröjning, innehåll eller bild försämras.

## Reproducerbara kontroller och begränsningar

Kör `npm test -- tests/prometheus-172`. Jämför sedan med tidigare tester för kamera, strid, förflyttning, skuggor, köer och mätning.

- I ett simulerat 60 Hz-prov på 3 600 pulser besvaras kartan efter 6 ms och närbilden normalt efter 10 ms. Var åttonde närbild tar omväxlande 24 och 19 ms. Med en inmatad svarsföljd per kö klarade serieläget 3 150 par utan omförsök och 3 375 med omförsök. Båda överlappslägena klarade 3 600 med och utan omförsök. Provet mäter schemat med givna svarstider. Det förutsäger inte hur ett grafikkort reagerar på mer arbete i kön.
- I Chromium med SwiftShader var de åtta vilobilderna för Astrid, Lyra, Evalin och skelettvakten i Film respektive Realism pixelidentiska med 171. I två statiska skuggprov gav uppdatering och återanvändning identiska pixlar. Spjutspets och handled kontrolleras i 180 gångposer per sida med samma förstoring vid 353 × 264 CSS-pixlar.
- Prov med fysisk GPU och visuell granskning av en hel strid återstår. En inlämnad bild och ett svar kan mätas i spelet. Skärmens slutliga bild måste kontrolleras separat.
