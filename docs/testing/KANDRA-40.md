# Kandra DEV • steg 40 • 14 december 2026

## Före ändringen av frågeplaner

[Provet i #1313](https://github.com/lindkvistfoto-dot/alea-crusaders/actions/runs/49372239173) kördes på 663b45e med sex spelarvyer och SL på samma testmaskin. HTTP-noden var IAD. De fyra tidsmålen missades. Jobbet rapporterade inga övriga avvikelser och återställde de två instrumenterade funktionerna samt rensade provkampanjen.

Tiderna går från testets kommando till den sista spelarvyns bildruta. Skada avser en synlig KP-indikator. Turbyte avser den synliga turmarkeringen. Bekräftad karta mäts separat. Det är tolv observationer per handling, så p95 är samma som max.

| Handling | Median i ms | Max i ms | Inom 300 ms | Största skillnad mellan vyer i ms |
| --- | ---: | ---: | ---: | ---: |
| Slag | 221 | 432 | 9/12 | 19 |
| Rörelse | 385 | 598 | 1/12 | 31 |
| Skada | 284 | 496 | 7/12 | 27 |
| Turbyte | 216 | 1 005 | 11/12 | 22 |

### Rörelse

* De 20 täta kontrollrörelserna hade medianen 201 ms. Både före och efter den blandade serien klarade 6 av 10 gränsen.
* Efter ett slag var medianen 362 ms, efter skada 399 ms och efter turbyte 360 ms. Fyra prov per fall räcker för att se att alla tre kan vara långsamma. De räcker inte för att rangordna orsakerna.
* De första sex blandade rörelserna tog 360 ms i median och de sista sex 389 ms. Den långsammaste rörelsen låg i en grupp av långsamma händelser. Det finns inget tydligt stöd för att tiden alltid ökar med stridens längd.
* Från transaktionsstart till signal var medianen 212 ms blandat och 21 ms tätt. Kart- och vägkontrollen var det största enskilda mätintervallet med 78,5 respektive 2,3 ms. Regler, positionsskrivning och utskick tog också längre tid i det blandade provet. Den bekräftade kartan kom i median efter 903 ms för blandade rörelser, som mest 2 873 ms.
* 44 separata observationsfönster i DEV med cirka 25 ms mellan stickprov fångade 25 av 32 rörelser, däribland 11 av 12 blandade. Ingen låsväntan observerades under de 139 träffarna. Korta väntetider kan ha undgått mätningen. Vid den långsamma gruppen var det största mellanrummet mellan två databasstickprov 1 155 ms. Det kan inte avgöras vad som orsakade pausen.

## Ändring och kontroll

[#1316](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/1316) ändrar enbart planering i fyra privata funktioner genom migration 20261214192521. Kör ops/latency/step40.sql separat på den isolerade testkampanjen för att mäta på en enda databasanslutning. I fyra omgångar före/efter/efter/före var medianen för rörelse 4,09 respektive 3,71 ms, 128 uppvärmda prov per variant. Tärningarnas p95 gick från 3,07 till 1,92 ms och skadans från 4,02 till 3,64 ms, med 32 prov per variant. Största enskilda skadetiden ökade samtidigt från 4,59 till 11,66 ms. Effekten på spelarnas skärmar måste utvärderas separat.

[Europaprovet i #1317](https://github.com/lindkvistfoto-dot/alea-crusaders/actions/runs/49374603952) stoppade före inloggning. Landet var US och båda noderna var IAD. Det finns därför ingen europeisk klientmätning från det jobbet. Det separata efterprovet använder samma ordinarie profil som #1313. Jämför nodkoderna, mätvärdena och eventuella funktionsfel var för sig.
