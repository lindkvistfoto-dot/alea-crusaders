# PROMETHEUS 177 A–J · Kamera 2 i MAX

Öppna `/dev-tests/prometheus-173/?plan=177` i förhandsversionen på datorn. Välj **Starta 177 A–J**, låt fliken vara synlig och välj **Spara JSON**. De 47 proven har sammanlagt 18 min 58 s tidtagning plus laddning, bildkontroller och uppvärmning. Det korta funktionstestet kör 23 förenklade prov med samma scener och saknar prestandabetyg.

## Oförändrad bildprofil

Som i huvudprovet i [176](PROMETHEUS_176.md) används Realism på kartan (1014 × 1014) och MAX i kamera 2 (883 × 660). Solskuggorna är 2048 × 2048 respektive 4096 × 4096. Kamerorna delar WebGPU-enhet och stridsklocka, med varsin gräns för utestående inlämningar. Ett par kräver båda vyerna från samma puls. Labbet kör lokalt mot den fasta scenen Skelettbyn med åtta figurer. Spelets ordinarie inställningar, kampanjer och databas berörs inte.

| Steg | Vad mäter vi? | Avgränsning |
| --- | --- | --- |
| A | Lyra, Astrid, Evalin, eldsalamandern och fyra skelettvakter | Lås fokus på en figur och mät 6 s före, 6 s utan figurens geometri och 6 s efter. |
| B | Lyras hår, kropp och kläder | Hårstrån, kropp utan huvud och kläder inklusive bälte och stövlar mäts var för sig. |
| C | Astrids rustning och utrustning | Dela metall och läder längs svärdets riggbindning. Mät svärd och sköld tillsammans. |
| D | Bakgrundsfigurer | Vanlig stridskamera i 20 s med, utan och åter med bakgrundsfigurer. |
| E | Solskuggor i MAX | Jämför full referens med att utesluta statiska objekt vars skuggor inte kan nå kamerans synfält. |
| F | Animerad geometri | En helt stel bindning kan läsa ledens befintliga transform direkt i både färg- och skuggpass. Övriga vikter blandas som tidigare. |
| G | Första mötet med övergångarna | Två nya scener. Jämför förberedelsen i 176 med extra poser kring Evalins rörelse och Lyras eld. |
| H | Geometri utanför bild | Hoppa över färgpass för statiska objekt helt utanför kamerans synfält. Upprepa sedan E:s kontroll. |
| I | Längre stridsprov | Kör valda ändringar tillsammans i tre minuter, nio varv i följd. |
| J | Slutkontroll | En minut MAX före, en minut med samma ändringar som i I och en minut MAX efter. Nya vyer i varje prov. |

## Så läses rapporten

- A–D är diagnostik. En täckande panel döljer K2 under dessa prov. Enbart geometrin i K2 ändras tillfälligt under ritningen. Posering, ljuskällor, effekter och kartans figurer fortsätter. Jämför medianen av K2:s GPU-tider för berörda bilder med medelvärdet av kontrollernas medianer. Skillnaden uppskattar den extra ritkostnaden. Tiderna överlappar och ska inte summeras. Minst sex giltiga GPU-prov behövs per jämförelse.
- D–J har ett separat inledande varv på 20 s före ordinarie mätning. JSON innehåller längsta bildintervall som berör 2,586, 8,45 respektive 13,48 s ±100 ms i varje varv samt köstopp och uteblivna pulser. G använder samma ordinarie bildsvep i båda fallen så att bildkontrollen inte värmer de nya övergångarna i förväg. Tidsmässiga samband bevisar ingen orsak.
- E, F och H mäts i 40 s per prov. Endast kontrollerad, statisk GAIA-geometri får väljas bort. Ett objekt utanför bild kan kasta synlig skugga. Skuggprovet tar hänsyn till ljusriktning, filter och förskjutning. Okända material, rörliga objekt och osäkra gränser behålls. F gäller vikter exakt lika med (1, 0, 0, 0) och återanvänder aldrig föregående bildruta.
- I och J väljer bland E, F och H. Det krävs bekräftad användning, oförändrade bildprov, kortare uppmätt median för GPU-tid i K2 och högst 0,5 par/s förlust mot kontrollerna. Vid saknad GPU-tid eller över 10 % variation i kontrollernas bildtakt eller GPU-tid väljs ingen sådan ändring. Extra förberedelse ingår alltid i slutproven. En liten uppmätt vinst kan vara mätbrus. J jämför därför hela kombinationen med två nya kontroller.
- Bildkontrollen i E, F, H, I och J läser båda vyerna vid 1, 2,586, 8,45, 10, 12, 13,48, 15,4 och 17,4 s, utanför tidtagningen. Hela bildytan, figurtrianglar och solskuggans storlek jämförs med E. En enda avvikande pixel stoppar tidtagningen för den berörda slutkandidaten. Bildproven kan missa avvikelser mellan tidpunkterna.
- För 60/60 krävs en komplett serie och godkända mätningar i både I och J med samma val. Samtliga tre mätserier (karta, närbild och par) ska klara minst 59,5 fps, alla planerade inlämningar och kvitton, inga köstopp, P95 högst 18,5 ms, P99 högst 25 ms, inga intervall eller svar över 50 ms, svar P95 högst 11 ms och latens P95 högst en bildperiod. Mätningen slutar vid kökvittot. Den visar inte skärmens faktiska presentation.
- Dold flik, stopp eller förlorad WebGPU-enhet avbryter serien. Ett tillfälligt nätfel före tidtagningen får ett nytt laddningsförsök. Resultat sparas i fliken när möjligt. Exporten innehåller mätdata och enhetens rapporterade etikett. Inga referensbilder eller kampanjdata exporteras.
