# Bystrid 116 · gemensamt spelprov i DEV

## 116B · Under en strid

Öppna en vanlig Bystrid i DEV med SL och tre spelarkonton. Använd separata datorer vid generalrepetitionen. Låt alla öppna kartan före första slaget. SL väljer **Synk → Bildflyt och synk** i spelarlisten. Den gemensamma rapporten startar automatiskt. **Mät flyt** kan fortfarande användas lokalt för detaljerad GPU-analys.

1. Kontrollera att SL och alla tre spelare syns i rapporten. Varje stridsfönster har egna räknare. Två flikar på samma konto numreras separat. Den vanliga synkstatusen är per konto.
2. Prova kort och lång förflyttning, följt av anfall mot ett skelett. Kontrollera att endast SL kan fatta fiendens försvarsbeslut. Låt skelettet anfalla Lyra eller Evalin och kontrollera att rätt försvarare får frågan.
3. Jämför kartans anfall, Kamera 2, tärningsrullningar, skada utan nedkämpning och dödsmynt. En stängd kamera, dold figur eller senare anslutning kan motivera olika antal. Jämför likvärdiga lägen.
4. Vänta in en färsk rapport från varje aktiv vy efter sista slaget. Välj **Spara JSON** före avslut. Filen använder numrerade spelaralias. Rapporten finns i minnet och stängs när SL lämnar striden.

### Hur mätningen fungerar

- Kartans fps beräknas från intervallen mellan inlämnade Pixi-bilder. P95 använder heltalsintervall i millisekunder, med en sista grupp för 1 000 ms eller mer. Längsta intervall sparas separat. Dolda flikar och stängda scener bryter mätserien. Kamera 2 har egen bildtakt under rörelse. Den fysiska skärmens presentation mäts inte.
- En förflyttning räknas vid start av en godkänd rutt, en gång per anrop som lägger till en ny sträcka. Ommålning av samma sträcka ökar inte räknaren. Unika attackrader och träffbilder räknas vid inlämning av bilder. Samma ID kan räknas på nytt efter 256 andra ID:n.
- Slagräknaren avser synliga, offentliga resultat med bildtillfälle. Första respons mäts vid två bildpulser efter att kortet satts på kartan. Serverns tidsstämpel jämförs med uppskattad serverklocka. Negativa eller okalibrerade prover utelämnas. Följdslag i pågående presentation undantas från starttiden men behåller sina vanliga kvitton. Därför kan synköversikten för senaste minuten visa längre tider.
- REST-anrop räknas i stridsramen. Fel och längsta RPC-tid avser gemensamma RPC-anrop genom stridsvyns klient. Långa uppgifter avser webbläsarens rapporter för huvudtråden när stöd finns.
- I ordinarie DEV bifogas en kort sammanställning till redan schemalagda kvitton. Inga extra nätanrop eller permanenta speltabeller tillkommer. Identitet och privata SL-mottagare bestäms på servern. Mätvärdena är självrapporterade och används aldrig för spelbeslut. Vyn blir inaktuell efter 16 sekunder utan rapport och tas bort efter två minuter. SL behåller högst 64 fjärrvyer. Kandra-snabbspår och LIVE aktiverar inte insamlingen.

## 116A · Reproducerbara tester

Kör från repots rot med npm-beroenden installerade. För webbläsarprovet behövs Python med Playwright och Chromium. Sätt CHROMIUM vid egen körbar fil. Sökvägen för ALEA_116_REPORT ska vara ny.

```sh
ALEA_116_REPORT=/tmp/alea116-rules.json npx vitest run tests/rehearsal116.test.js
npx vitest run tests/encounter-116.test.js tests/sync-116-report.test.js
python scripts/combat-browser-116.py > /tmp/alea116-browser.json
python scripts/combat-browser-116.py --rounds 1 --delay 670 > /tmp/alea116-late.json
```

**Regelprov.** Virtuell klocka, startvärde 116 och styrda beslut. Rollpersonerna har extra KP och skelett ersätts mellan rundorna för att hålla provet igång. Verkliga hjälpfunktioner från stridsmotorn används för bland annat initiativ, försvarsval, träffområde och skada. Händelser, presentationer och simulerade anrop sparas separat. Avsiktliga nätfel redovisas för sig.

**Webbläsarprov.** Fyra lokala vyer i samma Chromium med SwiftShader. Testet följer markörens SVG-position, kontrollerar förändrad 3D-orientering, landningsvärde och ordning. Spelare ett får direktsignaler, två får dubbletter och tre läser i kapp. Tid till rörelse mäts vid första observerade positionsändringen. Tid till första tärning avser en ansluten canvas med bredd vid en bildpuls. Återgivningen av hela MAX-kartan och faktiska spelardatorer ingår inte.

**Databasprov.** DEV-funktionen i `ops/latency/dev-116-rehearsal.sql` behåller befintliga behörigheter. Kör `ops/latency/verify-dev-116.sql` för filtrering, mottagare och äldre klienter. `ops/latency/measure-dev-116.sql` provar 20 omgångar med tre Kandra-identiteter. Båda använder transaktion med rollback. Tiden gäller sekventiella funktionsanrop i PostgreSQL och omfattar varken internet, klient eller samtidig belastning.

### Observerade resultat i första korrigerade provet

- 20 rundor, 108 turer, 98 anfall, 10 magihandlingar, 69 försvarsbeslut, 60 skadeutfall och 12 nedkämpningar. Alla fyra vyer fick samma 296 slag i ordning. 356 missade direktsignaler hämtades och 356 dubbletter ignorerades.
- Chromium 133, fyra vyer, 90 ms simulerad leverans. Alla 55 händelser i 20 rundor klarade funktionskontrollerna. Av 60 starter per kategori låg ett första kast och tre rörelser över 300 ms. Median och P95 var 108 och 135 ms för tärning samt 149 och 296 ms för rörelse. Den gemensamma bildpulsen var 37,3 Hz med 108 intervall över 50 ms, högst 500 ms. Separat prov med 670 ms försenad rutt klarades av alla tre spelarna.
- 60 av 60 synkanrop accepterades i databastestet. Median 4,38 ms, P95 7,70 ms och max 41,37 ms. Verkligt nät och 60 fps i MAX återstår att verifiera.
