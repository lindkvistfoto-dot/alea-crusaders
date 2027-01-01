# DiamondView 03 · Kameraprofiler

Ett simulerat dubbelspel 6–4–3 i botten av sjätte. Karlskoga Bats och Falcons har 2–2, en löpare står på första bas och ingen är bränd. Spelare, poäng, arena och repliker är testdata. Uppspelningen följer ett 15 sekunder långt manus utan livefeed eller databas.

## Kör lokalt

Kör följande i projektroten med Node 24 och npm.

```sh
npm ci
npx vite apps/diamondview
npx vite build apps/diamondview --base=./
npx vitest run tests/diamondview*.test.js tests/dev-only-isolation.test.mjs
```

Bygget kan serveras statiskt från `apps/diamondview/dist/`. Appen använder `pixi.js` 8.24.0, `@pixi/3d` 0.2.0 och Vite 8.0.0. Versionerna finns redan i projektets låsfil. Appen läser ingen ALEA-session.

På Cloudflare bygger ALEA även `/diamondview/` i development och på granskningsgrenen `feat/diamondview-pixi`. LIVE-bygget har ingen sådan ingång. Isoleringen av GitHub Pages tar även bort källkatalogen och gamla byggfiler.

## Titta

- Starta eller pausa med spelknappen. Hoppa i tiden med reglaget eller matchloggen. Höger och vänster pil stegar 1/60 sekund.
- Välj TV-regi, Centerfield, Hemplattan, Andra bas, Första bas, Översikt, Fri kamera eller Slagrutan med knapparna eller siffrorna 1–8. I fri kamera roterar du med ett finger och zoomar med två fingrar eller mushjulet.
- Välj **Slagrutan** och spola mellan 5,8 och 6,3 sekunder för att se kritan dras med när slagmannen springer mot första bas. Märket och kritdammet beräknas från speltiden. En repris ger samma resultat. Prototypen visar ett avtryck i ett spel. Slitage över flera innings ingår ännu inte.
- R startar om, M växlar ljud, C växlar textning, F växlar helskärm och P visar bildtider. Hastigheterna är 1×, 0,5× och 0,25×.
- ECHO följer ett tidsatt manus. Vid normal fart används upp till två svenska talsyntesröster på enheten. Utan svenska röster återstår arenaljud och valfri textning. Talet pausas i slowmotion.

## Kameraprofiler

- **Broadcast** är förval. Ett stort skärpedjup och lätt färgkorrigering håller hela spelet tydligt.
- **Cinematic** använder varmare högdagrar, mjuk kontrast i det ljusaste området, lätt vinjettering, korn och kort skärpedjup. Från centerfield flyttas skärpan från pitchern mot slaget vid 4,70–5,20 s.
- **Replay** ger svalare färger, högre lokal kontrast och måttlig bakgrundsoskärpa. Hastigheten väljs separat så att ett profilbyte behåller både tid och fart.
- **Jämför** visar alla tre från vänster till höger med en gemensam kamera och tidslinje. Pausa vid 4,3 s eller 9,4 s, stega med piltangenterna eller välj en annan kameravinkel. Den vanliga TV-grafiken döljs i jämförelsen så att ingen ruta täcks. Matchlogg och box score finns kvar.

Direktlänkar stöder `?profile=broadcast`, `?profile=cinematic`, `?profile=replay` och `?profile=compare`. För en mobil i stående läge är visning i liggande läge ett sätt att få större jämförelsebilder.

## Rendering

En PixiJS Application ritar en View3D och två 2D-sprites för resultattavla och vattenstämpel på samma canvas. Styrning, textning och tillgänglig matchstatus ligger i webbsidan. När sändningen står still ritas en ny bild bara vid ändringar. Den fria kameran använder OrbitCamera.

Spelarna i `athlete.js` är prototypens stiliserade provriggar. De delar geometrier, tröjtryck och material. Bollbanan räknas mellan riggens kontaktpunkter och bollen förstoras i vidvinkel för läsbarhet. TV-regi, grafik, ECHO och spel använder samma klocka.

`field-shader.js` använder världskoordinater i meter för gräs, jord och linjer, med en separat 2048 × 2048-textur på fyra gånger fyra meter vid hemplattan. Endast slitaget i materialet behöver ändras när foten passerar. `light.js` hanterar himmel, dagsljus och skuggor. Egna shaders finns som både WGSL och GLSL.

`profiles.js` samlar alla tre utseenden i samma efterbehandlingssteg med GLSL och WGSL. Kameran räknar perspektivet för en panel. I jämförelsen fyller den gemensamma färg- och djupbilden hela renderingsytan och samplas en gång per panel med respektive profil. Scenen, skuggorna och spelarnas rörelser beräknas en gång per bildruta. Den extra kostnaden är bland annat en djupkopiering vid kantutjämning och fler texturläsningar för pixlar utanför fokus. Resultattavlan ritas separat efter kamerabilden i enskilda lägen.

`optics.js` beräknar fokusavstånd i meter och en kort rörelseoskärpa för regins panoreringar. Den följer speltiden även vid hopp bakåt. Rörelseoskärpan tonas ut vid klipp och minskar med uppspelningshastigheten. Profilernas fokus beräknas med scenens djup. Bollens projicerade läge skyddas särskilt.

## Mätning

Öppna `/diamondview/?test=profiles` för fyra automatiska omgångar à 15 sekunder med TV-regi. Provet startar när sidan är i förgrunden vid laddning. Varje läge får en egen rad med faktisk upplösning, fps och P95 i millisekunder. Jämför kan få annan höjd eftersom panelrubrikerna tar plats. Att trycka på sidan, byta flik eller ändra fönsterstorlek avbryter mätserien. Ladda om sidan för ett nytt prov. Resultaten visas bara i den öppna vyn.


Öppna i Chrome eller Edge med hårdvaruacceleration. WebGPU väljs om enheten stöder funktionen `indirect-first-instance`. Om starten misslyckas används WebGL 2. Lägg till `?renderer=webgl` för att prova reservläget. Kontrollera vilken motor och upplösning som faktiskt används med P.

Kör TV-regi i helskärm på avsedd skärm med normal hastighet. Jämför första körningen med en repris via R. Anteckna fps för hela spelet och per kamera, P95 och antal bildintervall över 25 ms. Kontrollera särskilt klippen vid 2,80, 5,29, 6,46, 8,63 och 11,15 sekunder. Prova fri kamera och återgå till TV-regi.

Mätaren följer tiden mellan anrop till uppspelningsloopen och tillskriver intervallet den föregående kameran. Paus räknas bort. Ett nytt uppspelningspass, en ny profil eller ändrad upplösning nollställer statistiken. P95 är tiden som 95 procent av bildintervallen håller sig inom. Målet är jämna 60 bilder per sekund, cirka 16,7 ms per bild. Mätaren visar webbläsarens bildtakt och mäter inte GPU-tid eller fysisk skärmutmatning.
