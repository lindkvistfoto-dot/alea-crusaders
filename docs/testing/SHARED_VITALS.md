# Gemensamma KP och PSY

En rollperson har ett aktuellt värde för KP och ett för PSY i `characters.data.live`. Samma regel gäller SLP med eget rollformulär. Skada, läkning, magi, vila, manuella ändringar och ångrade drag påverkar dessa värden direkt. Stridsavslut gör ingen extra avräkning.

Stridsmotorn behöver fortfarande läsa KP och PSY på varje deltagare. För rollpersoner håller databasen dessa fält lika med formuläret i samma transaktion. En ny strid läser formuläret även om scenen innehåller äldre värden. När en strid avslutas fryses deltagarnas värden för rapporten. Senare vila ändrar därför aldrig rapporten.

## Figurer

En SLP eller ett monster från en mall använder figurens identitet på äventyrskartan. Databasen håller en referens till den senaste stridsraden. Samma figur behåller sina värden till nästa strid. En ny figur från samma mall får egna startvärden. Ta bort och placera en ny figur om avsikten är en ny individ. Fristående engångsfiender hör till sin egen strid.

Framkallade SLP behåller den befintliga kopplingen till sin besvärjelse. När den upphör förbrukas individen. Omstart i Kandra återställer uttryckligen testets startvärden och sparar det tidigare försökets slutvärden separat.

## Samtidiga ändringar

Ett versionsnummer på formuläret skyddar mot äldre sparningar. Vid konflikt läser klienten de nya värdena och behåller oberoende lokala ändringar. Om samma värde redan ändrats får det sparade värdet företräde och användaren får en upplysning. Ett äldre webbläsarfönster från före uppgraderingen bör laddas om.

Realtime meddelar kampanjens behöriga klienter när en version ändras. Klienten hämtar bara identitet, KP, PSY, maxvärden och version. En synlig flik kontrollerar även värdena var tjugonde sekund och när fliken blir synlig igen. En nätverksfördröjning kan därför påverka när en annan skärm uppdateras.

## Övergång och verifiering

Migreringen sparar tidigare formulärvärden och stridsvärden i den privata tabellen `private.vital_cutover` innan den inför gemensamma värden. I pågående och pausade strider gäller stridens värden. Förberedelser utgår från formuläret. Avslutade strider används aldrig för retroaktiva ändringar. Vanliga kartfigurer får sin koppling från öppna strider vid installationen eller från sin första nya strid.

Kör `npm test` och `ALEA_BUILD_ENV=development npm run build`. För två webbläsarvyer, starta det lokala bygget på port 5187 och kör `node scripts/shared-vitals.cjs` med Playwright och Chromium. Ange vid behov `CHROMIUM_PATH`. Provet simulerar nätverket. Databasprovet i `tests/shared-character-vitals.test.mjs` använder isolerad PostgreSQL.

Vid kontroll i DEV provas även SL, ägare, annan spelare, vila eller läkning, paus, ångra och omstart. Använd en transaktion som rullas tillbaka. Kontrollera efteråt att speldata är oförändrade.
