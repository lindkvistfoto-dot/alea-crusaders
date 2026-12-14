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

## Fördelning och avbrott i DEV, #1309

SL och spelare kan lägga extra effektgrader på räckvidd eller tid där reglerna medger det. Varje sådan grad lägger till en grundsträcka eller grundtid. Styrkan styr bland annat skada och elementarens storlek. Sammanlagd EG styr CL, PSY och kontrollen mot känt skol-FV. Vid FV 12, styrka 1 och två extra grader på tid ger S × 1 SR totalt 36 SR, CL 8 och normalt 3 PSY.

Förlorade KP under en pågående förberedelse i strid bryter koncentrationen. Det räknas som ett vanligt misslyckande. Ingen snedtändning slås.

## Snedtändning och fobi i DEV

Underlaget är Magi s. 8. Vid fummel slår spelet 1T20 och lägger till hela kastets EG, även när föremålet står för PSY. Antimagi har ett eget kast. Slagen sparas i handlingens resultat och syns i loggen. Omladdning slår inga nya tärningar.

| Summa | Följd för SL att tillämpa |
|---|---|
| 1–5 | Det tänkta målet träffas med halv EG, avrundad uppåt. SL bedömer effekten. |
| 6–11 | Dra EG från totala KP. Kastaren blir medvetslös i 1T8 minuter. |
| 12–15 | En skadlig avsikt drabbar kastaren fullt ut utan motstånd. Annars gäller samma skada och medvetslöshet som ovan samt blindhet i 1T8 timmar. Om avsikten är oklar visas båda alternativen med slag för den möjliga skadan. |
| 16–17 | Stum i 1T8 dagar. Symbolism fungerar fortfarande. |
| 18 | Förlamad i 1T8 dagar. Tal är möjligt, magi är spärrad. |
| 19 | Ett gemensamt 1T4 anger förlust av INT, varje INT-baserad färdighet och antalet glömda besvärjelser. Annan magikers HELA E6 kan återge INT. Övriga förluster kräver studier eller träning. |
| 20+ | Minnesförlust i 1T8 dagar utan tillgång till färdigheter eller besvärjelser. Fobi enligt 1T10 i ett separat 1T8 månader. HELA hjälper inte. |

Registrerad skogsalv slår om träd och gråalv slår om hav. SL kontrollerar undantagen för övriga skogslevande älvfolk eller om ras saknas. Bara fobitärningen slås om. SL hanterar följderna i spel och på rollformuläret. Den vanliga PSY-kostnaden för fummel dras automatiskt en gång. Vid avbruten tärningsvisning finns redan avlästa värden kvar för SL.

## Kvar att pröva

| Område | Underlag | Observation och prov |
|---|---|---|
| Saknat skol-FV | s. 3 | `combatMagicCastPreflight` kontrollerar EG-taket när ett positivt skol-FV finns. Prova en rollperson som saknar skol-FV och bestäm hur SL ska hantera taket. Fyll inte i schablonvärden. |

## Kontroller som stämmer i granskade delar

- Den vanliga kastvägen ger −2 CL per EG över första. Grundkostnaden för ett lyckat vanligt kast är 1 PSY per EG. En vanlig miss kostar 1 PSY.
- Ett kvickt kast kan verka samma rond. Övriga vanliga kast förbereds till nästa rond.
- Koden skiljer på motståndsbeslut och direkt skada. Den fullständiga hanteringen av PSY mot PSY behöver provas med konkreta besvärjelser.

Kvar för en separat genomgång är bland annat turordning mellan magiker, järnkontakt, minne och formelsamling, ritualer, pergament och regler för inlärning. Inga ändringar av dessa regler eller spelvärden ingår här.
