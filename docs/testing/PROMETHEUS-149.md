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

I `sword-defence.js` länkar varje försvar till ett hugg genom `attack`. Provet placerar figurerna 1,81 m från varandra och spelar båda rörelserna med samma klocka. Angriparen i paret får `bound` satt till `block` eller `parry` för att bromsa vid rätt kontakt. Försvararen ger efter i armen, sedan i axel och ben. Bibliotekets försvar ändrar inga utfall i stridsmotorn.

## 149E · Stridstempo

**Strid** är förvalt för huggen och deras sköldblockeringar och svärdspareringar. Tempot växlar mjukt från 1,4× i ansatsen till 1,6× när armen accelererar och 1,75× genom träffen. Efter träffen bromsar rörelsen till 1,5× och går tillbaka till gard i 1,35×. I hela svärdsserien får bara huggen det nya tempot. Stick, stridsposition, HERO MOVES och Luftväg behåller sin ursprungliga fart.

Välj hastighet under scenen för att byta tempo utan att tappa posen. **Jämför** visar först A i originaltempot 1× och sedan B i valt tempo. En kort paus skiljer tagningarna åt. Från 1× får B automatiskt Strid för hugg och försvar och 1,5× för andra rörelser. Välj 1× eller tryck på **Jämför** igen för att lämna jämförelsen.

Klockan visar speltiden vid aktuellt tempo. Diamanten markerar kontakten. Länkar med `at` anger alltid tid i originalrörelsen för att äldre länkar ska visa samma pose. `sword-tempo.js` räknar om tiden i båda riktningarna. Angrepp och försvar delar en tidskurva även när träffen sker före det fria huggets träffpunkt.

| Lägg till efter sökvägen | Visning |
| --- | --- |
| `?move=parry-down&speed=combat&compare=1&role=guard` | Astrid hugger mot Skelettvakten, först i 1× och sedan i Strid |
| `?move=block-left&speed=combat` | Astrid blockerar ett svep i Strid |
| `?move=series&speed=1` | Hela svärdsserien i originaltempo |
| `?move=parry-up-right&compare=1&speed=1.5` | Låg parering mot stigande hugg från vänster i 1× och 1,5× |
| `?move=parry-up-right&at=0.953` | Den nya pareringen pausad vid klingkontakten |
| `?move=series&speed=1.25` | Hela svärdsserien i 1,25× |
| `?move=block-down&compare=1&speed=1.75&take=b&at=1.005` | Paus i andra tagningen vid sköldträffen |
| `?move=spear-flourish&speed=2` | Spjutvirvel i dubbel fart |

Vid det stigande hugget från vänster sträcker försvararen ut armen och möter klingan 50 ms tidigare än vid sköldblockeringen i originalet, cirka 29 ms tidigare i Strid. Växla mellan **Vapen** och **Sköld** vid samma klockslag för att se skillnaden. Ändringen gäller båda riggarna och deras spegelvända varianter. Uppspelningshastigheten påverkar bara studion.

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
