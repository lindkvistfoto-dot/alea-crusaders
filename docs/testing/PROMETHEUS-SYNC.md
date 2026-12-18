# PROMETHEUS inför Bystrid

Gäller ordinarie stridsvy i DEV med rörelse påslagen. Spelregler, behörigheter, geometri och sparande styrs fortsatt av striden. Inga nya nätverksmeddelanden eller databasändringar.

## Vad ska synas?

- Vid ett anfall väljer klienten en vapenrörelse. En redan påbörjad 2D-rörelse spelas inte om när 3D blir klar. En väntande parering ger ingen träff.
- När 3D visar anfallet kan träffljud, lokal träffeffekt och en entydigt matchad KP-siffra vänta in kontaktbilden. Den kosmetiska väntan har en tidsgräns på 1 350 ms. Byte till 2D kan släppa effekten tidigare. Turbyte eller förlorad synlighet avbryter väntande ljud. KP-värdet och turkontrollerna väntar aldrig på en bildruta.
- Vid rörelse använder kartan, Evalin och Eldsalamandern samma start och tider för delsträckorna. Vid omritning fortsätter de där de var. Fristående 3D-par lämnar plats åt kartans rörliga figurer under steget.
- PixiJS hämtar Lyras hand från den visade 3D-bilden under uppladdningen av Eld. Vid släpp låses banan. Befintlig 2D-position används i 2D. Eldsalamanderns dolda Pixi-animation vilar när 3D täcker figuren.
- Slagljud vid start och resultatpanel följer sina vanliga flöden. Klienterna har egna klockor. En sen nätverksleverans kan fortfarande ge olika starttider.

## Regression

Kör `npm test -- tests/prometheus tests/combat-background.test.js tests/adventure-live.test.js`. De nya fallen finns i `tests/prometheus-sync.test.js`. De täcker bland annat dubbel leverans, omritning, avbruten synlighet, kvalitetsbyte, tidsgräns, Antimagi, nedkämpning, handposition och förlängd rörelse.

## Spelprov i DEV

Använd ordinarie DEV-vy med SL och en behörig spelare i två separata sessioner. Bekräfta att 3D syns innan provet. En testvy som stänger av 3D kan bara verifiera reservläget.

1. Prova Astrid mot skelettvakt i båda riktningarna. Låt pareringsbeslutet stå öppet, parera och prova sedan att avstå. Kontrollera en träff eller blockering per anfall och att samma KP-förlust bara visas en gång i vardera vy.
2. Framkalla Gravgasten, slå med klon och besegra den. Kontrollera tre hexar, en markör och en klockklang. Zooma medan animationen spelas.
3. Prova Lyras stav och Eld på marken och under Luftväg, även med Antimagi. Följ handen, projektilen och målet. Testa Evalins sista kastspjut och Eldsalamanderns anfall.
4. Flytta flera steg med riktningsbyte, byt till 2D mitt i ett anfall och återgå till Auto. Kontrollera även Sparläge, minskad rörelse, dold flik och återanslutning. Inget gammalt slag ska starta vid återkomst.
5. Mät separat när vardera klienten får beskedet och när den visar kontakt. Ett lokalt renderingstest mäter varken överföringstiden mellan spelare eller hörbar ljudfördröjning.
