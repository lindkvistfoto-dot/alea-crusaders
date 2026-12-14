# Magi i äventyrsstrid, granskning 14 december 2026

Underlag är de sex fotograferade sidorna 2–7 i Magi och DEV vid `4a01f5d2`. Genomgången gäller främst kast i strid. Den bedömer inte varje besvärjelses egna undantag.

## Varaktighet, rättad i #1307

**S betyder skicklighetsvärde för den valda besvärjelsen.** I ALEA heter det fortfarande FV. Skolvärdet på besvärjelsen anger förkunskapskravet. Magikerns FV i magiskolan sätter taket för effektgrad. CL är slagets modifierade gräns. Se s. 3–4.

För S × 1 SR och FV 12 är grundtiden 12 SR. Vid EG 4 blir CL 6 före andra modifierare. Grundtiden är fortfarande 12 SR. Ett föremål med fast FV 5 och fyra separata framkallningar ger fyra individer med fem SR var. Att första turen kommer sist i framkallningsronden med en halvrörelse förbrukad är en [husregel](framkallade-elementarer.md).

Den gemensamma beräkningen för S × n SR i [stridsmotorn](../../features/combat/runtime.js) och [elementarernas tid](../../features/map/elemental-rounds.js) läser kastets sparade FV. Sparad tid för redan avgjorda kast behålls. Enheterna minuter, timmar och längre omvandlas inte till SR. Även tidigare manuella beslut om antal SR för status- och områdeseffekter bevaras.

## Grundräckvidd och PSY i DEV

Rättelsen bygger på Magi s. 4–7. För besvärjelser som hanteras av stridsmotorn används FV som sparades när besvärjelsen valdes. För Antimagi används försvararens eget FV i Antimagi. För en föremålsbesvärjelse med fast FV används det fasta värdet. EG för styrka och antal upprepningar påverkar inte grundräckvidden.

| Regel | Kontrollfall |
|---|---|
| S × n rutor | FV 12 och S × 2 når 24 hexar. En hex på avstånd 25 ligger utanför även vid EG 4. Fri sikt och giltigt mål krävs fortfarande. |
| Antimagi | FV 15 och S × 10 når en allierad 150 hexar bort. På avstånd 151 erbjuds ingen reaktion. |
| Stenvägg | FV 13 ger 6 hexars räckvidd. Hela muren ska rymmas inom den. S/4 minuter ger exakt 3 minuter och 15 sekunder. SL kan fortfarande ange tid i SR. Redan placerade murar behåller sin sparade tid. |
| Kilometer | Vid FV 13 ger S/4 km 3,25 km. Avrundning sker först efter omräkning till kartans hela hexar. |
| Personlig och beröring | Personlig gäller kastaren. Beröring tillåter även intilliggande mål. |

| Utfall | PSY vid EG 1 | PSY vid EG 3 | PSY vid EG 5 |
|---|---:|---:|---:|
| Lyckat eller särskilt slag | 1 | 3 | 5 |
| Perfekt slag | 1 | 1 | 2 |
| Vanligt misslyckande | 1 | 1 | 1 |
| Fummel | 1 | 3 | 5 |

Kostnaden för ett perfekt slag avrundas nedåt med minst 1 PSY. Vid fummel debiteras hela kostnaden. Föremål som själva står för kostnaden belastar fortfarande inte bärarens PSY. Slag på snedtändningstabellen ingår inte i kostnadsändringen.

## Kvar att pröva

| Område | Underlag | Observation och prov |
|---|---|---|
| Extra effektgrader | s. 6–7 | Förlängning kräver att spelaren avsätter EG till just tid eller räckvidd. Två extra EG till tid ger 36 SR vid S × 1 SR och FV 12. Nuvarande val av styrka eller antal individer ger inget sådant val. Beräkna slag och kostnad på total EG när en fördelning införs. |
| Saknat skol-FV | s. 3 | `combatMagicCastPreflight` kontrollerar EG-taket när ett positivt skol-FV finns. Prova en rollperson som saknar skol-FV och bestäm hur SL ska hantera taket. Fyll inte i schablonvärden. |

## Kontroller som stämmer i granskade delar

- Den vanliga kastvägen ger −2 CL per EG över första. Grundkostnaden för ett lyckat vanligt kast är 1 PSY per EG. En vanlig miss kostar 1 PSY.
- Ett kvickt kast kan verka samma rond. Övriga vanliga kast förbereds till nästa rond.
- Koden skiljer på motståndsbeslut och direkt skada. Den fullständiga hanteringen av PSY mot PSY behöver provas med konkreta besvärjelser.

Kvar för en separat genomgång är bland annat turordning mellan magiker, avbrott vid skada, järnkontakt, minne och formelsamling, ritualer, pergament och regler för inlärning. Inga ändringar av dessa regler eller spelvärden ingår här.
