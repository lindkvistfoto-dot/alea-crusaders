# PROMETHEUS 39 · Gravgasten i DEV

## Spelprov

1. Använd en vanlig inbäddad DEV-strid med **Figurer → Auto**. Placera en synlig Gravgast från reserven på tre lediga hexar i en triangel. Händerna ska ta stöd mot marken innan kroppen reser sig. En redan synlig gast står i vila när du öppnar vyn igen.
2. Placera Astrid Eldhjärta med Dödsbringaren och skölden vid en kant, sedan vid ett hörn. Prova alla sex riktningar. Gravgastens mitt är triangelns tyngdpunkt. Spelets närmaste upptagna hex avgör räckvidden.
3. Anfall med Gravgastens vanliga obeväpnade närstridsattack. Avvakta med pareringen. Rörelsen ska följa det bekräftade resultatet. Prova miss, sköld, vapen, absorberad träff och skada. Två klor är en rörelse för ett enda resultat.
4. Låt Astrid hugga tillbaka. Vid högst en tredjedel kvarvarande KP används en kraftigare reaktion och gasten vacklar i vila. Detta är ett visuellt val. Vid nedkämpning lossnar kedjorna, gasten sjunker genom golvet och ett enda ARCANE-mynt landar i mitten. Om Astrid faller hamnar markören i stället på hennes hex.
5. Byt till **Sparläge** och **2D**. Kontrollera att klickytorna fungerar, att ingen attack spelas om och att vanliga markörer återställs. Gör om provet med SL och spelare på varsin enhet.

## Avgränsning

I DEV får Gravgast och numrerade varianter utan sparad form standardformen `triangle3`. En sparad form har alltid företräde. För en tidigare sparad enhexfigur kan SL välja **3 hex · triangel** i scenverktyget. Flytta den vid behov till tre lediga rutor. Ingen scen eller databasrad skrivs om av ändringen. LIVE behåller sin befintliga standard.

Entrén kräver att en gast blivit synlig på den bekräftade kartan efter att vyn öppnats. Vid flera samtidiga placeringar eller ett pågående anfall prioriteras kartans ordinarie visning. En ny handling kan avbryta rörelsen. Endast ett par eller en ensam gast animeras åt gången. I Sparläge visas ordinarie figurer mellan händelser. Minskad rörelse, 2D, andra former och kombinationer utan stödd rigg behåller kartans ordinarie visning.

## Modell och rörelser

Modellen hämtas som en versionsmärkt statisk fil i webbappen när en synlig gast med rätt form behöver 3D. Den delar renderare och kvalitetsreglage med steg 38. Underlaget är originalprojektet PROMETHEUS 36.2. Rörelsedrivaren i `features/map/prometheus/grave-rig.js` behåller 144 leder, 50 kedjelänkar och 16 källklipp. Spelet väljer ett urval av klippen för de händelser som beskrivs ovan. Höjden mäts från golv till högsta hårlock i första bildrutan av Väntan.

| Modell | Hörnpunkter | Trianglar |
|---|---:|---:|
| Sparläge | 6 626 | 12 703 |
| Mellan | 17 054 | 35 008 |
| Högsta nivån i Auto | 36 231 | 71 879 |

För att bygga om geometrin, kör `python3 src/model.py` i mappen Kallkod i projekt 36.2 med mappen work skapad. Kör därefter `python3 scripts/pack-gravgast-39.py /sökväg/till/Kallkod/work features/map/prometheus/gravgast-39.bin` från ALEA. Bygget kräver NumPy och SciPy. Kontrollera därefter med `npm test -- tests/prometheus tests/combat-background.test.js`.
