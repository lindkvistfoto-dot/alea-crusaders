# Magi i äventyrsstrid, granskning 14 december 2026

Underlag är de sex fotograferade sidorna 2–7 i Magi och DEV vid `4a01f5d2`. Genomgången gäller främst kast i strid. Den bedömer inte varje besvärjelses egna undantag.

## Rättat i denna ändring

**S betyder skicklighetsvärde för den valda besvärjelsen.** I ALEA heter det fortfarande FV. Skolvärdet på besvärjelsen anger förkunskapskravet. Magikerns FV i magiskolan sätter taket för effektgrad. CL är slagets modifierade gräns. Se s. 3–4.

För S × 1 SR och FV 12 är grundtiden 12 SR. Vid EG 4 blir CL 6 före andra modifierare. Grundtiden är fortfarande 12 SR. Ett föremål med fast FV 5 och fyra separata framkallningar ger fyra individer med fem SR var. Att första turen kommer sist i framkallningsronden med en halvrörelse förbrukad är en [husregel](framkallade-elementarer.md).

Den gemensamma beräkningen för S × n SR i [stridsmotorn](../../features/combat/runtime.js) och [elementarernas tid](../../features/map/elemental-rounds.js) läser kastets sparade FV. Sparad tid för redan avgjorda kast behålls. Enheterna minuter, timmar och längre omvandlas inte till SR. Även tidigare manuella beslut om antal SR för status- och områdeseffekter bevaras.

## Nästa rättningar att pröva

| Område | Underlag | Observation och prov |
|---|---|---|
| Räckvidd | s. 6–7 | `combatSpellRangeHexes` multiplicerar S × n rutor med EG. För FV 12, EG 1 och S × 2 är grundräckvidden 24 rutor. Prova mål på 24 och 25. Antimagi behöver skicka med sitt eget FV vid räckviddskontrollen. |
| Stenvägg i DEV | s. 6–7 | Vid val av besvärjelse hämtas `wall_s` från skolans FV eller värdet 16. Det påverkar både räckvidd och tid. Vid FV 13 blir kort räckvidd 6 rutor efter avrundning nedåt och S/4 minuter blir 3 minuter och 15 sekunder. |
| PSY vid perfekt slag | s. 4 | `combatMagicPsyCost` avrundar uppåt. Avrundning till magikerns fördel ger 1 PSY vid EG 3 och 2 PSY vid EG 5. Minsta kostnad är 1 PSY. |
| Fummel | s. 4–5 | Samma funktion debiterar 1 PSY vid både miss och fummel. Vid EG 3 ska vanligt misslyckande kosta 1 PSY och fummel 3 PSY. Kontrollera även snedtändningstabellen innan automatiken byggs ut. |
| Extra effektgrader | s. 6–7 | Förlängning kräver att spelaren avsätter EG till just tid eller räckvidd. Två extra EG till tid ger 36 SR vid S × 1 SR och FV 12. Nuvarande val av styrka eller antal individer ger inget sådant val. Beräkna slag och kostnad på total EG när en fördelning införs. |
| Saknat skol-FV | s. 3 | `combatMagicCastPreflight` kontrollerar EG-taket när ett positivt skol-FV finns. Prova en rollperson som saknar skol-FV och bestäm hur SL ska hantera taket. Fyll inte i schablonvärden. |

## Kontroller som stämmer i granskade delar

- Den vanliga kastvägen ger −2 CL per EG över första. Grundkostnaden för ett lyckat vanligt kast är 1 PSY per EG. En vanlig miss kostar 1 PSY.
- Ett kvickt kast kan verka samma rond. Övriga vanliga kast förbereds till nästa rond.
- Koden skiljer på motståndsbeslut och direkt skada. Den fullständiga hanteringen av PSY mot PSY behöver provas med konkreta besvärjelser.

Kvar för en separat genomgång är bland annat turordning mellan magiker, avbrott vid skada, järnkontakt, minne och formelsamling, ritualer, pergament och regler för inlärning. Inga ändringar av dessa regler eller spelvärden ingår här.
