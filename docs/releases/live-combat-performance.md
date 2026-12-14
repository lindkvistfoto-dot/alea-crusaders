# Kortare väntan i äventyrsstrid

LIVE bygger vidare på #1300. Urvalet kommer från DEV #1266, #1268, #1269 och #1272. Förladdning av träffbilden finns redan i #1289. Releasen ändrar enbart klienten och använder befintliga behörigheter.

## Vad som ändras

- Spelaren ser vilken handling som väntar på SL. Ett färdigt kvitto kan avsluta väntan före nästa kontroll efter 400 ms. En signal utlöser bara en läsning. Saknas signalen fortsätter den tidsstyrda kontrollen. Serverstyrd rörelse, Annan handling och turbyte använder fortsatt #1300.
- SL får ett preliminärt besked medan resultatet sparas. KP visas som sparade först när samma mål och värde kommit tillbaka från servern.
- Tärningsvärde och utfall kan delas tillsammans för exakt samma kast. Kontrollslag är separata. Automatiska ljud från samma körning skickas i en begäran med en rad per ljud. Ljudprenumerationen följer samma miljö som användarens inloggning.
- I en synlig strid ansvarar huvudfönstret för gemensamma kampanjläsningar. Dolda listor och journalen kan vänta. Ordinarie rättighetskontroller, öppning av journal och uttryckligt avslut sker direkt. Vid en utebliven avslutssignal kan den periodiska kontrollen av slutrapporter dröja cirka 36 sekunder.
- SL kan läsa in ett bekräftat anfall eller försvar på en separat stridskarta genom en samlad läsning. Saknade rader, ändrat resultat, aktiva effekter, framkallade figurer eller en full sida ger ordinarie omläsning. Ett försenat svar får inte ersätta en annan strid. Inga åtgärder skickas om.
- SL-ramen sparar upp till 200 lokala mätvärden för kötid, tärningsanrop och sparande efter skada via `aleaEncounterTiming.snapshot()`. Det finns ingen ny databaslogg eller mätning av samtliga skärmar i den här releasen.

## Kontroll

Kör `npm run build` med `ALEA_BUILD_ENV=live` och kör Vitest. Servera sedan dist på 127.0.0.1 port 5187 och kör `node scripts/adventure-player-turns.cjs --server` samt samma kommando utan flagga. De använder isolerade speldata.

De tre Python-proven använder Playwright med Chromium. Ange vid behov sökvägen till webbläsaren i `CHROMIUM`.

- `python scripts/combat-feedback-replay.py` provar preliminära och bekräftade besked på mobil och dator samt en skrivkonflikt.
- `python scripts/combat-publisher-replay.py` provar tärningar och ljud med tre simulerade mottagare.
- `python scripts/combat-background-replay.py` jämför ett urval av läsningar med #1300 under två simulerade minuter. Git behöver ha commit 594506b lokalt.
- `tests/combat-attack-refresh.test.js` jämför anropsantal och sparad strid genom samma SL-laddare med respektive utan samlad läsning.

Ladda om redan öppna flikar på både SL- och spelardatorer. Kontrollera under nästa gemensamma spelprov att alla får samma utfall, att kontrollslag visas separat och att ljud hörs en gång. Verklig tid till sista spelarskärmen behöver mätas där.
