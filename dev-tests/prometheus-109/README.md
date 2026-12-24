# PROMETHEUS 109 · Stridsförflyttning

Öppna `/dev-tests/prometheus-109/` i förhandsbygget eller DEV. Vyn använder spelets PixiJS-riggar med grafikläget Film. Ändra stegtakten eller pausa genom att dra i stegcykeln. En hel cykel omfattar två steg.

| Fas | Rörelse |
| --- | --- |
| 0 % | Vänster fot sätts i framför kroppen. Båda fötterna har kontakt med marken. |
| 25 % | Tyngden vilar på vänster ben medan höger fot förs fram. |
| 50 % | Höger fot tar emot vikten. |
| 75 % | Vänster ben passerar. Axlar och bäcken vrids åt motsatta håll. |

Astrid håller skölden framför bröstet och svärdsspetsen uppe. Skelettvakten går med kortsvärdet i gard. Evalin håller spjutet redo och rör sig med korta, låga steg. Lyra håller staven stadigt och den fria handen redo för magi.

## Kontroll i stridsvyn

1. Välj en synlig motståndare och granska en kort förflyttning. Följ sedan en längre väg runt ett hörn. Kroppen ska följa vägen och blicken kan följa ett synligt hot.
2. Jämför samma fot i kartvyn och Kamera 2 under ett steg. Vid omritning ska figuren fortsätta på samma del av vägen.
3. Prova att anfalla efter ankomst. Gången ska upphöra även om det tar tid att läsa in den nya hexen. Vid flygning, besvärjelser och dueller har de egna rörelserna företräde.

På kartan bestämmer den befintliga förflyttningen när figuren når nästa hex. Vid komprimerad speltid begränsas stegtakten till 156 steg per minut. Fötterna kan då glida i förhållande till kartan. I provvyn rör sig underlaget i takt med steglängden.

## Återanvändning

`combat-route.js` räknar ut fas, vikt, steglängd och blick från den bekräftade vägens tidslinje. `combat-walk.js` ger den gemensamma fotbanan. Modellerna använder sin egen rigg för att placera fötter, vapen, kläder och huvud. Samma pose skickas vidare till båda kamerorna.
