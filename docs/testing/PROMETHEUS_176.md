# PROMETHEUS 176 A–J · Realism + MAX

Öppna `/dev-tests/prometheus-173/?plan=176` i förhandsversionen. Välj **Starta 176 A–J** och håll fliken synlig. **Spara JSON** när alla 13 prov är klara. Tidtagningen tar 17 min 20 s plus laddning och förberedelser. Det korta funktionstestet kör 13 × 2 s och kan aldrig godkännas som ett prestandaprov.

Varje prov får en ny scen med samma åtta figurer i Skelettbyn. Kamerorna delar WebGPU-enhet och stridsklocka. K1 och K2 har varsin gräns för antalet pågående inlämningar utom i B. Varje bildpar kräver båda vyerna från samma puls. Båda måste vara redo för att ett nytt par ska starta.

## Körschema

Huvudprovet använder Realism på kartan (1014 × 1014) och MAX i närbild (883 × 660). K1 har en solskugga på 2048 × 2048 och MAX i K2 har 4096 × 4096, med det avgränsade undantaget i I. Samma färgytor, filter och modeller används genom A–F och H–J.

| Steg | Vad ändras? | Hur läses det? |
| --- | --- | --- |
| A | Separata kögränser, ordinarie förberedelse | Sparar sex referensbilder lokalt under körningen. |
| B | Gemensam kögräns | Medelvärdet av A och C minus B visar effekten av att separera gränserna. |
| C | Upprepa A | Kontroll av variation. |
| D | Förbered Astrids vändning och Lyras entré | Jämför vändningen med A och C. |
| E | Dela beräknat fotfäste när indata stämmer | E minus medelvärdet av D och F. Räknar återanvändning i mätminuten. |
| F | Upprepa D | Ny kontroll med separat fotfäste. |
| G1–4 | Realism + Realism, MAX + Realism, MAX + MAX, Realism + MAX | K1 1014 × 1014, K2 706 × 528 i samtliga fyra prov. Granska profiler vid samma upplösning. |
| H | Upprepa D | Återställ MAX-närbilden till 883 × 660. |
| I | Mät K2 med solskugga 2048 × 2048 | I minus medelvärdet av H och J. Läs GPU-tid för solen och ändrade pixlar. I kan aldrig ge godkänt 60/60. |
| J | Upprepa D | Kontrollera full kvalitet och stabilitet efter hela serien. |

Från och med D ritas även övergången 8,10–8,70 s före bildkontrollen. Kamerorna återställs. I `warmTurn` syns tiden för den extra förberedelsen och om Lyra kom med som bakgrundsfigur. Varje prov mäter därefter ett första sammanhängande varv på 20 s och separat en minut med samma renderare. Ofullständiga bildpar i första varvet redovisas separat. I `trace.turns` finns det längsta intervallet som berör 8,45 s ±100 ms i varje varv samt uppgifter om Lyras närvaro. En tidsmässig koppling bevisar ingen orsak. Jämförelsen före och efter förberedelse påverkas även av provordning och cache.

## Bedömning

- Tre bildprov per kamera vid 1, 10 och 15,4 s tas före tidtagningen. Huvudproven kräver samma figurtrianglar, skuggstorlek och pixlar som i A. I får endast avvika i K2. G kontrollerar läsbara bilder och avsedda dimensioner, figurer och skuggor för varje profil. Ingen jämförelse av pixlar mellan skilda profiler. Rörelsen mellan bildproven och skärmens slutbild ingår inte i bildkontrollen.
- Samma tidskrav som i [174](PROMETHEUS_174.md) gäller för kartan, närbilden och bildparen. Minst 59,5 fps, alla planerade bildpar och kvitton, inga köstopp, P95 högst 18,5 ms, P99 högst 25 ms, inga intervall eller svar över 50 ms, svar P95 högst 11 ms och latens P95 högst en bildperiod. Mätningen avser inlämningar och kökvitton.
- För `verified` krävs en hel jämförbar serie på fysisk WebGPU med godkända mätminuter i D, F, H och J. Skillnader över 10 % i bildtakt eller tillgänglig median för GPU-tid mellan omgivande kontrollprov eller mellan D och J flaggas. Vid saknad GPU-tid visas ett streck. Den första 20-sekundersperioden får inte förbättra resultatet för följande minut.
- Ett tillfälligt hämtningsfel före tidtagning ger ett nytt försök med nya vyer. Rapporten sparar misslyckade försök. Ett fel efter att tidtagningen startat får ingen automatisk omkörning. Vid stopp, dold flik eller förlust av WebGPU-enheten finns insamlade resultat kvar för export. Inga bilddata eller kampanjuppgifter sparas i rapporten.

Enbart DEV-labbet påverkas. Ingen ändring av ordinarie grafikprofiler, spelvärden eller databas.
