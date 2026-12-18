# Living Hex och PROMETHEUS i DEV

Kartan äger figurens hexar i både 2D och 3D. Aktiva figurer har en guldkontur per upptagen hex och en gemensam TUR-skylt vid tyngdpunkten. Övriga behåller kartans lagfärg. Spelarnas dolda dispositioner förblir dolda. En sparad form har fortfarande företräde framför standardformen.

Vid en nedkämpning där PROMETHEUS spelar upp myntfallet används samma klocka för landning, klang och hexskalv. Bronsvågen bygger på #1286 och tar avstamp i alla upptagna hexar. En grannhex markeras en gång, på sitt kortaste avstånd från figuren. Vågen ligger i figurens kartlager under spelarens befintliga synlighetsmask. Den andra myntanimeringen och bildladdaren från #1286 ingår inte.

| Lokalt läge | Hexskalv vid myntfall | Terräng i vila |
| --- | --- | --- |
| Auto | Högst två grannringar | Följer uppmätt belastning |
| Mellan | Högst en grannring | Puls utan svep och gnistor |
| Sparläge | Endast de upptagna hexarna | Stilla kontur |
| 2D | Ordinarie stilla markör | Stilla kontur |

Automatisk nedväxling kan förenkla effekterna ytterligare. Inställningen påverkar inte andra spelares datorer. Noll sken släcker vågen. Minskad rörelse behåller turkonturerna utan myntfall. Förflyttningskostnader, rutt, hinder och träffytor beräknas som tidigare.

## Verifiering

Kör `npm test -- tests/prometheus tests/combat-background.test.js tests/adventure-live.test.js tests/adventure-tactical-readability.test.js tests/terrain-shimmer.test.js`.

1. Öppna en ordinarie DEV-strid som SL och spelare. Placera en Gravgast med tre hexar i triangel och en Eldsalamander med fyra hexar i romb. Kontrollera alla sex riktningar före och under deras turer. Räkna tre respektive fyra konturer och en TUR-skylt per aktiv figur.
2. Växla mellan Auto, Mellan, Sparläge och 2D. Kontrollera att skenet förenklas utan att rutten, blockeringarna, terrängkostnaden eller målets klickyta ändras.
3. Besegra en synlig Gravgast med Astrid. Kontrollera en klang och en våg vid landningen, även när kartan ritas om. Vid högsta kvalitet ska de tre upptagna hexarna följas av nio och sedan femton grannar på en öppen yta. För en enhexfigur är motsvarande antal en, sex och tolv.
4. Kontrollera vid gränsen till ett okänt rum att ingen våg syns innanför masken. Kontrollera även dold fiende, reducerad rörelse och byte till 2D under animationen. Ett nytt kommando ska kunna ges utan att invänta vågen.
