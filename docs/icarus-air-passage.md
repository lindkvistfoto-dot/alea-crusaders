# ICARUS i äventyrsstrid

[Spela upp Lyra i spelklienten](Lyra_Luftvag_DEV.mp4?raw=true)

Filmen visar SL:s karta i tre klipp i normal hastighet. Lyra förbereder och kastar Luftväg, flyger med en ny förberedelse och landar när SL avslutar flygeffekten. Kartan är beskuren ur klienten. Klienten hämtar den frilagda Hero Class-figuren i det vanliga figurlagret.

## Spela

- Vingarna sitter vid den verkliga positionen. Lodlinjen följer figuren. Guld markerar fortfarande turen. Den visade höjden ger ingen extra räckvidd.
- Isblå kontur och vind visar flygning. En violett konturpuls med en diamantformad runa visar en pågående, icke-kvick förberedelse. Vid reducerad rörelse ligger tecknen stilla. Vid återanslutning visas aktuellt läge direkt.
- PixiJS bygger konturer från bildens alfa och driver animationen. Vind och marktecken ligger i samma SVG-grupp som den synliga figuren. Om konturtexturen inte kan skapas används en enklare skugga. Manteln behåller originalets form.
- En tillåten halvförflyttning bevarar förberedelsen. En planerad huvudhandling begränsar redan rörelsen. Spelaren får frågan när en parering ersätter förberedelsen eller vid uttryckligt avbrott. Ett ja gäller just den förberedelsen. SL kontrollerar svaret när beslutet tas emot.

## Märk en karta

Öppna **Platser → Kartakademin → Figurer och ingångar**. Välj **F · Golvhinder** eller **T · Tak utomhus** och tryck på en tom terränghex. Spara utkastet, granska det och aktivera grunden. På en importerad karta märker SL terrängen i källscenen och granskar en ny import. Prova i en ny strid som läser den aktiverade grunden.

| Kartans uppgift | Gående | Luftburen | Slutmål |
| --- | --- | --- | --- |
| F, golvhinder med fri höjd | Stopp | Passage | Nej |
| T, fri luftväg över tak utomhus | Stopp | Passage | Nej |
| Omärkt blockering, vägg, stängd passage eller otillräcklig höjd | Stopp | Stopp | Nej |
| Fri, ledig hex | Ja | Ja | Ja |

Pilen ↝ betyder att hexen bara kan ingå i en längre väg. Välj exempelvis B på andra sidan ett hål. Märkningarna använder blockerad terräng med exakt `air-floor` eller `air-roof` i `notes`. De ger aldrig tillträde under ett tak. Kartans ritade rörelsespärrar, objekt, spärrande områden och golvmask gäller fortfarande. Behåll dessa även där äldre kartor saknar höjduppgifter. Kartakademin behöver separata lager för fri höjd, tak, öppningar och landningsytor för att kunna beskriva flera nivåer i samma hex.

## Databas och avgränsning

DEV behöver migrationen `20261210191000_icarus_air_passage.sql` tillsammans med klienten. Följ projektets vanliga backup- och migrationsrutin. Ingen befintlig karthex märks automatiskt.

Lyckad Luftväg binder `rule_effects.code = spell_luftvag` till en ren rörelseeffekt. Flyga behåller sin befintliga effekt. Båda använder aktiv status, giltig runda och eventuell sluttid. Medfödd flygning fungerar fortsatt. Befintliga regler för närstrid, sikt och upptäckt gäller. Speltid i minuter hanteras av SL enligt befintligt flöde. SL kan ange stridsrundor.

Spelarens vägval läser tillåtna steg via `adventure_movement_edges`. Samma gräns för upptäckta ytor gäller som vid spelarkommandot. På en delvis avslöjad karta kan en rumsgräns därför stoppa även ett steg mellan två kända rum. Dolda kombattanter lämnas utanför spelarens förhandsvisning. SL eller databasen kan neka ett drag vid dold beläggning eller ändrad spelstatus. Välj då väg igen.

SL låser vägen via `move_adventure_combatant`. Kartgeometri, hela figurens yta, effekt, tur, kostnad och sluthex kontrolleras. Mellansteg använder fortfarande stridens effekter. Kartfiguren får bara den godkända slutpositionen. Ändringen gäller strid. Fri utforskning behåller sina regler.

## Öppen spelregel

Normalt slutar varje drag på en giltig hex. Om ett hinder tillkommer under figuren och flygningen upphör måste SL avgöra vad som händer. Om ett avbrutet drag skulle sluta på en otillåten mellanhex rullas transaktionen tillbaka i väntan på en regel. Ingen fallskada eller automatisk omplacering införs. Landningsbara tak och valfri landning under en pågående effekt behöver egna beslut.

## Reproducera

Kör `npm test` och `ALEA_BUILD_ENV=development npm run build`. För klientprovet behövs Playwright med Chromium, WebGL och en lokal kopia av den publicerade Lyra-bilden. Provet kontrollerar bildens SHA-256 mot figurregistret. Starta Vite och kör i en andra terminal.

```sh
ALEA_BUILD_ENV=development npm run dev -- --host 127.0.0.1 --port 5187
ICARUS_LYRA=/path/to/lyra.webp ICARUS_OUT=/tmp/icarus ICARUS_RECORD=1 \
  node scripts/adventure-player-turns.cjs http://127.0.0.1:5187 --icarus
```

Provet kör SL och spelare i separata Chromium-kontexter. Spelarinmatning, rendering och förflyttningsfunktioner körs i klienten. Inloggning, meddelandetransport, vissa turbyten och slag styrs av testet. PostgreSQL-provet kör migrationen i PGlite med ett begränsat schema och ersättningar för bland annat behörighetskontroller. Flyga provas som aktiv effekt. Luftväg kastas i klienten.

Före gemensam spelprovning återstår att verifiera migrationen med hela DEV-schemat, att spara och läsa in F/T i Kartakademin och att prova två inloggningar i Kandra med verklig synk, återanslutning och fysisk mobil.
