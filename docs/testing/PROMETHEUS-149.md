# PROMETHEUS 149 · Rörelsebiblioteket

Öppna `/dev-tests/prometheus-149/` i en förhandsvisning eller i DEV. Provet kör samma Pixi-scen, riggar och utrustning som Kamera 2. Det startar ingen kampanj och kräver ingen inloggning. Bygget för main saknar provsidan.

## Titta på rörelserna

| Lägg till efter sökvägen | Visning |
| --- | --- |
| `?move=guard` | Astrid går ner i gard. Efter ingången upprepas andningen. |
| `?move=series` | Stridsposition, åtta hugg och tre stick i följd |
| `?move=series&role=guard` | Samma svärdsserie med Skelettvakt 04 |
| `?move=victory&at=2.3` | Paus i segergesten med svärdet höjt |
| `?move=spear-flourish` | Evalins tre varv, greppbyten och utfallssteg |
| `?move=air-path` | Astrid samlar luft från marken i en virvel mellan handflatorna |
| `?move=cut-left&hand=left&quality=max3d` | Vänsterhänt Astrid i MAX |

Dra över scenen för att vrida kameran. Välj en vy för att återställa vinkeln och zoomningen. Diamanten på tidslinjen markerar kontakt eller nyckelpose. Pausa och använd vänster- och högerpil för steg om 1/60 sekund. Byt mellan Astrid och Skelett medan ett hugg är pausat för att jämföra samma ögonblick. Riktningarna i menyn utgår från figuren och speglas med vapenhanden.

3D är förvalt på pekskärm med grov pekare och Realism på dator med mus. Film och MAX väljs i menyn. Valet i provet stannar i länken och ändrar ingen spelares inställningar.

## 149C · Försvar mot tunga hugg

Varje hugg i 149B har två svar. Välj ett hugg under **Sköldblockeringar** eller **Vapenpareringar**. Den valda figuren försvarar sig. Pausa vid diamanten och växla mellan **Sköld** och **Vapen** för att jämföra samma ögonblick. Avmarkera **Visa angripare** för att granska fotarbete och återgång till gard.

| Lägg till efter sökvägen | Visning |
| --- | --- |
| `?move=block-down` | Astrid tar emot överhugget med skölden |
| `?move=parry-down&at=1.005` | Samma hugg pausat när klingorna möts |
| `?move=block-up-right&role=guard&hand=left` | Skelettvakten blockerar ett stigande hugg i spegelvänd gard |
| `?move=parry-left&solo=1` | Astrids svärdsparering mot ett svep, utan angripare |

I `sword-defence.js` länkar varje försvar till ett hugg genom `attack`. Provet placerar figurerna 1,81 m från varandra och spelar båda rörelserna med samma klocka. Träffen sker 48–75 ms före det fria huggets träfftid. Endast angriparen i paret får `bound: true`, så att hugget bromsar vid kontakten. Försvararen ger efter i armen, sedan i axel och ben. Bibliotekets försvar ändrar inga utfall i stridsmotorn.

## HERO MOVES

Bara rollpersoner (`source_type === 'character'`) kan använda HERO MOVES. Astrids segergest (`victory`) och Evalins spjutsnurr (`spear-flourish`) hör hit. En allierad SLP, ett monster eller en figur utan känd typ får aldrig någon av dem. Lagtillhörighet och vem som styr figuren påverkar inte klassificeringen.

Ange figurens `source_type` från den aktuella kombattanten på Astrids rörelsedata och i Evalins `data`. Behåll den gemensamma garden, huggen och sticken tillgängliga för kompatibla riggar. Luftväg är en magiförberedelse.

## Använda rörelserna

Alla klipp använder sekunder från rörelsens början. Tid, mål och utfall för en pågående strid tillhör fortfarande stridsmotorn. Gard, anfall, seger och spjutvirvel aktiveras explicit i biblioteket. De ersätter inga befintliga attacker eller turbyten.

- `sword-forms.js` beskriver de elva banorna, tid till kontakt och total speltid. `sword-body.js` kopplar dem till benen i Astrid 86, Astrid MAX och Skelettvakt 04. En ny rigg behöver en egen koppling.
- För Astrid och Skelettvakt skickar anroparen `motion` och `motionTime` på figuren. Varje anfall går från gard tillbaka till gard. Skelettvakten använder `right-same-dual` eller `left-same-dual` i provet.
- För Evalin ligger samma fält i `data` med `motion` satt till `spear-flourish`, `clip` satt till 0 och `armed` satt till true. Saknas spjut visas ingen virvel.
- För Astrid på stridskartan följer `air-cue.js` en synlig, planerad förberedelse av Luftväg på en markstående figur. Den aktuella markörens handlings-id måste stämma med rätt strid och rollperson. Ett rundbyte utan ny handling behåller klockan. När förberedelsen försvinner återgår figuren till ordinarie visning. Effekten styr inga besvärjelseregler.

## Kontroll

Kör `npm test` och bygg med `ALEA_BUILD_ENV=development npm run build`. Kontrollera därefter höger och vänster hand, växling av figur, återgång till gard samt paus, långsam uppspelning och 80°-vyn. I ett separat spelprov kan SL och spelare jämföra förberedelsen före och efter rundbyte, avbrott och verkställande.
