# PROMETHEUS 178 A–J · Hjältar i MAX

Öppna `/dev-tests/prometheus-173/?plan=178` i förhandsversionen. Välj **Starta 178 A–J** och låt fliken vara synlig. **Spara JSON** efter serien. De 26 delproven omfattar 20 min 42 s tidtagning plus laddning, förberedelser och bildkontroller. Kort funktionstest mäter en sekund per delprov med delade vyer, utan betyg eller jämförbara prestandasiffror.

## Villkor

Kartan kör Realism 1014 × 1014 med solskugga 2048 × 2048 och kamera 2 kör MAX 883 × 660 med solskugga 4096 × 4096. Kamerorna delar WebGPU-enhet och stridsklocka men har separata kögränser. Båda ska vara redo innan nästa bildpar kan starta. Endast DEV-labbet påverkas. Ingen ändring av ordinarie spelprofiler, databas eller kampanjer.

| Del | Genomförande | Hur resultatet ska läsas |
| --- | --- | --- |
| A | Kartlägg Evalins ytor och skuggkastare med låst kamerafokus. | `diagnostic.surfaces` visar vad som faktiskt ritades. |
| B | I fem delprov utelämnas fjädrar, kropp, kläder, utrustning respektive skuggkastning. Återställ därefter referensen. | Sex sekunder per delprov i A–B. Skillnaden i K2:s GPU-tid från medelvärdet av kontrollernas medianer uppskattar ritkostnaden. Kostnaderna överlappar. |
| C | Pröva färre ledläsningar i Evalins skuggpass. | Endast ogenomskinliga ytor där varje hörn har högst två aktiva ledvikter. Samtliga vikter över noll behålls i originalordning. |
| D | Pröva direktläsning av Lyras hårpose. | Samma hårstrån och samma texlar i ledtexturen. |
| E | Pröva direktläsning och ignorera exakt nollviktade leder i Lyras kläder. | `zeroSlots` avser platser i modellens viktdata. Det är ingen uppmätt hastighetsvinst. |
| F | Ordna hörnen i Astrids rustning efter första användning. Behåll ursprunglig geometri, buffertindelning och ritordning. | Samma hörnvärden bit för bit, samma triangelordning och samma rigg. Ytor med formnycklar undantas. |
| G | Uteslut tillfälligt trianglar som helt ligger i bröst- eller bukzonen i Lyras respektive Astrids kroppsyta. | Enbart diagnostik. Även en dold yta kan kasta skugga. Ingen sådan geometri tas bort i slutproven. |
| H | Beräkna Evalins aktuella hörnpositioner en gång på GPU:n för utvalda fjäder- och läderytor. | Delas i samma bild mellan skugg- och färgpass. Beräkningen ingår i mättiden. Enbart en av C och H får gå vidare. |
| I | Tre nya scener med prepareringen i 177 utan F, med F, och med F plus extra förberedelse. | Jämför första varvets längsta bildintervall kring 3,7 s med nästa varv. 177 F används endast i dessa diagnostiska jämförelser. |
| J | Kontroll 60 s, valda ändringar 180 s, oberoende upprepning 60 s, kontroll 60 s. | Samma val i båda slutproven. Bara dessa fyra minuter kan ge godkänt 60/60. |

I A–B och G täcks närbilden av en panel. Övriga steg har ett separat inledande stridsvarv på 20 sekunder. C–F och H samt deras kontroller mäter sedan 40 sekunder per prov. G och I mäter 20 sekunder per prov efter eventuell inledning. I använder det tidigare bildsvepet så att bildkontrollen inte värmer den nya övergången i förväg.

En tidigare variant av F bytte geometri och slog samman buffertar. Vid lokal mjukvarurendering av Astrid ändrades färgen på en pixel i upprepade prov. Den varianten är borttagen. F byter nu bara arrayreferenser i kamera 2:s egna buffertar under provet och återställer dem efteråt.

## Urval och bedömning

- C sparar referensen. Före tidtagning jämförs hela bildytan i båda kamerorna vid 1, 2,586, 3,6, 3,7, 4,05, 7, 8,45, 10, 12, 13,48, 14,5, 15,4 och 17,4 s. En avvikande pixel, ändrat antal figurtrianglar eller ändrad skuggstorlek stoppar den berörda kandidaten. Kontrollerna täcker de valda ögonblicken, inte hela rörelsen. I G redovisas ändrade pixlar separat.
- JSON skiljer förberedelsens räknare (`startup`) från mätfönstrets (`experiments`). `shots` grupperar hela K2-tiden efter kamerans huvudmotiv. Båda riktningarna i duellen räknas till Astrids sekvens. Varje variant jämförs med kontrollen före och efter sin grupp.
- I det långa testet krävs bekräftad användning, oförändrade bildprov och minst sex GPU-tider per jämförd serie. Kontrollerna får variera högst 10 % i bildtakt och GPU-median. Provets urvalsgränser är minst 0,15 ms kortare median i huvudmotivets sekvens, högst 0,15 ms ökning av K2-medianen i hela striden och högst 0,5 par/s förlust. Små skillnader kan vara mätbrus. J kontrollerar därför kombinationen på nytt. Om ingen kandidat kvalificerar sig kör J med full referenskvalitet och extra förberedelse.
- Förberedelsen lägger till åtta poser från 3,5 till 4,1 s. `warmTurn.rehearsed` markerar vilka närliggande bakgrundsfigurer som var redo. `trace.turns` följer 2,586, 3,7, 8,45 och 13,48 s ±100 ms i varje varv. Kontrollera även övriga långa intervall, ofullständiga par och tiden för förberedelse. Ett tidssamband bevisar ingen orsak.
- 60/60 kräver en fullständig serie, godkända kontroller och två godkända slutmätningar med samma val. För karta, närbild och par krävs alla planerade inlämningar och kvitton, minst 59,5 fps, inga köstopp, P95 högst 18,5 ms, P99 högst 25 ms, inga intervall eller svar över 50 ms, svar P95 högst 11 ms och latens P95 högst en bildperiod. Mätningen slutar vid kökvittot, före skärmens presentation.
- Stopp, dold flik eller förlust av WebGPU-enheten avbryter serien. En tillfällig nätstörning före mätning får ett nytt laddningsförsök. Resultat sparas i fliken när möjligt. Exporten innehåller mätdata och enhetens rapporterade etikett. Inga referensbilder eller kampanjdata exporteras.
