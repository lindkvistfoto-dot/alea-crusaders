# DiamondView 01

En fristående TV-prototyp i Three.js. Den visar ett simulerat dubbelspel 6–4–3 i botten av sjätte. Karlskoga Bats och Falcons har 2–2, en löpare står på första bas och ingen är bränd. Spelare, poäng, arenautformning, skyltar och repliker är testdata. En verklig scoringkälla är ännu inte ansluten.

## Kör lokalt

Kör följande i projektroten med Node 24 och npm.

```sh
npm ci
npx vite apps/diamondview
npx vite build apps/diamondview --base=./
npx vitest run tests/diamondview.test.js tests/dev-only-isolation.test.mjs
```

Bygget kan serveras statiskt från `apps/diamondview/dist/`. För att flytta appen till ett eget repo behövs den här katalogen, Vite 8.0.0 och Three.js 0.143.0. Inga importer från ALEA eller anslutningar till dess Supabase-projekt behövs.

På Cloudflare bygger ALEA även `/diamondview/` i development och på granskningsgrenen `feat/diamondview-01`. LIVE-bygget har ingen sådan ingång. Isoleringen av GitHub Pages tar även bort källkatalogen och eventuella gamla byggfiler.

## Titta

- Starta eller pausa med spelknappen. Hoppa i tiden med reglaget eller matchloggen. Höger och vänster pil stegar en trettiondels sekund.
- Välj TV-regi, en fast kamera eller fri kamera med knapparna eller siffrorna 1–7. I fri kamera roterar du med ett finger och zoomar med två fingrar eller mushjulet.
- R startar om, M växlar ljud, C växlar textning, F växlar helskärm. Hastigheterna är 1×, 0,5× och 0,25×.
- ECHO följer ett tidsatt manus. Vid normal fart används upp till två svenska talsyntesröster på enheten. Utan svenska röster återstår arenaljud och valfri textning. Talet pausas i slowmotion.

## Avgränsning

I `game.js` beskrivs ett enda spel. Riggen i `athlete.js` är en egen stiliserad provmodell. Bollbanan räknas mellan riggens kontaktpunkter. Bollen förstoras i vidvinkel för läsbarhet. Rörelserna är en tolkning och kan inte användas som mätdata. Kamerorna, grafiken och ECHO delar samma klocka även när tittaren spolar bakåt.
