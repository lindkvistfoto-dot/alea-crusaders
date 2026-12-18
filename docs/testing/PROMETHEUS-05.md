# PROMETHEUS 05–11 – Astrid i äventyrsvyn

Det här är ett avgränsat DEV-prov av kartanimeringen. Den ordinarie inbäddade striden aktiverar provet på grenen när miljön är development. Snabbspåren för isolerade mätningar lämnas utanför. Inga nya tabeller, anrop till Supabase, spelregler eller turspärrar tillkommer.

## Händelsekedja

1. Efter ordinarie läsning av striden och omritning anropar `features/combat/runtime.js` funktionen `confirmed`. Vanliga omritningar kan bara återansluta ett pågående klipp. Första läsningen i en runda eller efter byte av användare sätter utgångsläget.
2. `features/map/prometheus/events.js` granskar den synliga attackraden, aktuell aktör, kampanj, strid, runda, mål och resolution. En attack kan redan ha status `resolved` medan den väntar på parering. Om det finns en reaktionsreferens måste den stämma med den synliga pareringsraden. Ofullständiga eller motstridiga slutbesked spelas inte. Ingen slutsats dras av enbart ändrade KP.
3. Provet omfattar Astrid Eldhjärta med Dödsbringaren och rundsköld och en angränsande skelettvakt. Båda ska vara synliga, markbundna och uppta varsin hex. Rigg och rörelse roteras tillsammans i sex riktningar. Astrids hand hämtas från utrustningen. I de kontrollerade DEV-resultaten var hon vänsterhänt och vakten bar kortsvärd. En bekräftad parering använder rätt rekvisita för kortsvärd eller sköld. Fummel och andra figurer har inget eget klipp. Beteckningarna jämförs med namn i stridens ögonblicksbild. Namnbyten kan därför göra att provet uteblir.
4. `controller.js` skickar bara klippnamn, vinkel, hand, rekvisita, bildbredd, tid, lokalt löpnummer och återanvänd bildbuffert till en lokal Web Worker. Den laddar statisk geometri och poser när båda figurerna finns i vyn. Vid saknat stöd, avstängd rörelse, laddfel eller ännu inte färdig rigg fungerar den vanliga kartan. Från 10 kan en synlig, intilliggande duell ha en vilopos enligt nedan.
5. `renderer.js` projicerar den ledade modellen i 80° med djupbuffert och skugga. Båda figurerna ryms i en kvadrat med transparens och fem hexradiers bredd. Två tunna konturer avgränsar de berörda rutorna. En bild i taget får vänta på svar. `layer.js` placerar den i befintlig kartgeometri med klick genom lagret. Vid nedkämpning använder landningen den befintliga kartmarkören efter fallet. Om ARCANE-bilden saknas används kartans ordinarie reservsymbol. När klippet slutar eller avbryts återställs de ursprungliga figurerna.

## 06 – Utseende och prestanda

Modellens originaldelar för hår, axlar, sköldar, huvud och föremål från Dubbelvy är bundna till samma 58 leder. Rörelsespåren från 05 är intakta. Vilopos, huvudets lutning, sköldens kontakt och ljussättning justeras vid visning. En vakt med både sköld och kortsvärd kan visa båda vid sköldparering. Vid parering med kortsvärd används kortsvärdsvarianten. En vakt utan sköld får aldrig en sköld från animeringen.

Tre versioner av geometrin byggs av samma data vid förladdning. `quality.js` startar på 256, 368 eller 560 pixlar efter medianen av tre provbilder. Den följer lokal rittid, tiden till svar från arbetstråden och största mellanrum mellan webbläsarens bildrutor under arbetet. Tre sena bilder i rad eller en kraftig fördröjning sänker en nivå. Efter en nivåändring räknas tio bilder bort. Minst 14 lätta bilder i följd krävs för en höjning och den sker bara vid nästa klippstart. Inga mätvärden skickas vidare. Hälsomätning av nätverket styr inte grafiken.

Under prov visar `window.aleaPrometheus.stats()` aktuell bredd, antal kvalitetsbyten, antal mottagna bilder och genomsnittlig rittid i millisekunder. Använd prestandabegränsning i webbläsaren för att prova nedväxling och släpp den inför nästa klipp. Bekräfta att en ny handling kan avbryta den gamla och att räknaren för attackbilder står still i vila.

## Prov på betrodd DEV-kod

Kör `npm test -- tests/prometheus-05.test.js` och `npm run build` med projektets vanliga beroenden. För ett inloggat tvåklientsprov används den godkända testmiljön enligt [Kandra](KANDRA.md). Det kräver en provuppställning med rätt figurer, utrustning och synlighet.

- Jämför samma handling på SL-skärmen och spelarskärmen. Kontrollera att väntande parering inte utlöser animeringen. Kontrollera att samma sparade resolution bara visas en gång även vid omläsning.
- Vid sköldparering ska klingan stanna mot skölden. Vid vapenparering med kortsvärd ska de två klingorna mötas. Vid miss ska vakten undvika slaget. Vid träff ska vakten stå kvar. Enbart vid bekräftad nedkämpning ska vakten falla och markören landa.
- Prova flera riktningar. Byt tur, dölj målet, aktivera minskad rörelse, ladda om och klicka på en figur mitt under klippet. Kontrollera att kartan svarar och att inga markörer blir kvar dolda.
- Kontrollera i nätverkspanelen att riggen laddas under förberedelsen och att ingen ny resurs krävs per attack. Jämför vanliga kartläsningar, bildtider och tid till nästa handling på en riktig mobil och dator. En lokalt renderad film mäter inte klientprestanda.

## Bygg om riggen

Kör `python guard.py` och `python export.py` i katalogen `PROMETHEUS_04/p4` från källpaket 04 med dess Python-beroenden och befintliga kataloger `data` och `build`. För 06 behövs även den ursprungliga `Dodsbringaren-Dubbelvy.html` och Three.js 0.143.0 i en separat arbetskatalog. Från projektroten kan dessa kommandon användas i ett POSIX-skal med sökvägarna `P4` och `DUBBELVY` satta till katalogen respektive originalfilen.

```sh
work=$(mktemp -d)
npm install --prefix "$work" --ignore-scripts three@0.143.0
NODE_PATH="$work/node_modules" node scripts/prometheus-06-export.cjs "$DUBBELVY" "$work/geometry.json"
python scripts/prometheus-06-pack.py "$P4" "$work/geometry.json"
```

Exporten kontrollerar originalets SHA-256 innan den läser ut geometrin. All modellberedning körs separat. Vid spel behövs bara den färdiga binärfilen. `scripts/prometheus-05-pack.py` avser den äldre modellen utan originaldelarna.

`astrid-05.bin` är gzip-komprimerade modell- och rörelsedata. Okomprimerat ligger två 32-bitars heltal för version och antal hörn först, följt av 58 indexantal, hörn om 14 byte, sorterade 16-bitars index och 4 × 129 × 58 transformationer om 16 byte. Varje transformation har en kvaternion, tre koordinater och axiell skala. Alla tal använder little-endian. De fyra spåren är parering, nedkämpning, träff och miss. Hand och föremål delar transformation på samtliga bildrutor.

## 07–08 – Dödsklockan

Vid bekräftad nedkämpning ligger vakten kvar efter fallet. Efter en kort paus faller ARCANE-myntet in från bildens överkant. Myntet landar efter 2,4 sekunder i normal fart. En enda klämtning hörs vid nedslaget och en kort våg går ut från hexens sex kanter. Ingen studs. Det synliga bronset mäter 405 pixlar i den 550 pixlar breda originalbilden. I 08 motsvarar den synliga bredden 87 procent av avståndet mellan hexens parallella sidor. Fötterna, händerna och en del av skallen syns runt kanten.

- Arbetstråden skapar ett fem sekunder långt klockljud vid förladdning. Det spelas genom ALEA under Händelser och följer huvudvolym och ljud av. Webbläsaren kan kräva en lokal interaktion för ljud. Utan tillgängligt ljud fortsätter kartan tyst. Inga nya ljudfiler eller synkmeddelanden.
- Markören förladdas genom kartans normala, cachade laddare. Under fallet förbereds sju små bilder av enbart vakten för ett kort ryck med foten efter nedslaget. Bara den sista bilden sparas under myntet, högst 184 × 184 pixlar per vakt. Kontrollera att klickytorna är kvar och att inga nya bilder av den fallna vakten ritas i vila. Bildens storlek bibehålls vid omritning i samma stridsvy. En ny inloggning eller omladdning återgår till kartans vanliga markörer utan att spela upp gamla nedkämpningar.
- Kontrollera att sköldparering, vapenparering, miss, träff och väntande svar aldrig aktiverar myntet. Avbryt fallet med nästa handling och kontrollera att ingen fördröjd klämtning startar. Prova ljud av, återritning under fallet och efter nedslaget. Kontrollera att den ordinarie klickytan ligger kvar.
- Kör `npm test -- tests/prometheus-05.test.js tests/prometheus-07.test.js` och `npm run build`. För prov med två inloggade klienter gäller samma avgränsning som ovan.

## 09 – Flätor och efterrörelse

Arbetstråden läser de befintliga poserna vid förladdning. `secondary.js` räknar ut hur huvudet och bältet bromsar in och hur axlarna vrider sig. Två kedjor med sex leder vardera bär flätorna. De lösa lockarna följer samma rörelse med annan fördröjning. Fästena i hårkronan ligger kvar. Bältet bär ett nytt smalt blått tygstycke med mässingskant fram och bak. Läderflikarna sitter på sina tidigare fästen och rör sig mindre än tyget.

Fyra lokala spår om 257 prov med 24 flyttal tar tillsammans 98 688 byte. De samplas efter klippets tid även medan kroppen bromsar in. Samma pose kan visas direkt vid ett hopp i uppspelningen utan att räkna igenom tidigare bildrutor. Deformationen är begränsad till Astrid. Ingen separat simulering av tygkollisioner körs.

- Spela en parering och en miss mot nordost. Följ flätspetsarna när kroppen bromsar in och under den fortsatta vridningen vid miss. Kontrollera samma ögonblick i de andra riktningarna. Kolla att huvud, grepp, sköld och vakt behåller sina tidigare rörelser.
- Växla mellan detaljnivåerna mitt i rörelsen, avbryt med en ny handling och prova en nedkämpning. Vaktens slutpose och klockklangen ska vara kvar. Kontrollera att arbetstråden inte laddar något vid själva attacken.
- I den fristående jämförelsen kan man pausa och byta mellan 08 och 09 på samma bildruta. Ordinarie DEV-prov visar 09. Kör `npm test -- tests/prometheus-05.test.js tests/prometheus-07.test.js tests/prometheus-09.test.js`.

## 10 – Andetag och beredskap

Provet gäller bara den vanliga DEV-vyn. När Astrid och en enda synlig, aktiv skelettvakt står i angränsande hexar och någon av dem har turen kan de visas även mellan attacker. Båda ska ha giltig utrustning och synliga markfigurer. Vid flera möjliga motståndare behålls kartans vanliga viloposer. Ingen ny regel eller databasreferens.

- `life.js` låter Astrid skifta tyngd över höfterna, andas och vrida huvudet. Hår och tyg svarar på rörelsen. Fötterna står kvar. Vaktens skalle och sköld korrigeras i korta rörelser med olika intervall. Bröstkorgen är stilla mellan rörelserna.
- `standby.js` följer de båda markörerna med IntersectionObserver. Bara deras grafik ersätts. Kartans klickytor och turmarkeringar finns kvar. Rörelsen pausar utanför vyn, vid dold flik, förflyttningsplanering och minskad rörelse. Kontrollera även att figurerna återställs vid byte av mål, runda och kampanj.
- Arbetstråden får bara lokal tid och tid sedan återhämtningen inleddes som nya uppgifter. Inget skickas till servern. `stats()` på `window.aleaPrometheus` visar `idleFrames`, `idleRate` (målfrekvens) och `idleWidth` separat från attackmätningarna. Mät över tid för faktisk bildfrekvens. Viloläget siktar på 10 bilder/s och anpassar sig mellan 8 och 12 vid 256 eller 368 px. Attacker siktar på 30 och kan använda 560 px. Sena bildrutor hoppas över.
- Ett bekräftat slag startar från den senast visade posen. Vilopåslaget försvinner före kontakten och återkommer under återgången, med tyngre andning som klingar av under 5,6 sekunder. En nedkämpad vakt återgår aldrig till viloläge. Avbryt med nästa handling och kontrollera att ingen gammal vilobild, klang eller nedkämpning visas.
- Kör `npm test -- tests/prometheus-05.test.js tests/prometheus-07.test.js tests/prometheus-09.test.js tests/prometheus-10.test.js`. Prova utan logg och ljud. Jämför på fysisk mobil och dator innan breddning till fler figurer. Filmen är renderad med högre upplösning vid 30 bilder/s och kan inte användas som ett prestandatest.

## 11 – Tyngdöverföring och helkropp

- `features/map/prometheus/anatomy.js` löser knä och armbåge från två benlängder. Höften sjunker före steget, axeln följer bröstkorgen och blicken höjs. Befintliga hand- och fotbanor ligger kvar. Häl och fotvalv följer vaktens befintliga fötter. Samma korrigering används för alla sex riktningar före projektion.
- Ordinarie spelkamera är kvar på 80°. `scripts/prometheus-11/portrait.js` är en separat kontrollvy för film och lokala prov. Den importeras inte av spelklienten. Prova helkropp genom att skicka en lokal funktion som renderingspass till `draw` i ett fristående prov. Funktionen får låna modell och matriser under anropet. Samma minne återanvänds i nästa bildruta.
- I filmen börjar sänkningen efter kartvyn. Från 7,5 till 22,1 sekunder rör sig kameran ett helt varv med höjden 5,7–9,7° över planet. Samma parering visas långsammare när skölden är vänd mot kameran. Ingen sidokamera aktiveras av en stridshändelse i spelet.
- Kör `npm test -- tests/prometheus-05.test.js tests/prometheus-07.test.js tests/prometheus-09.test.js tests/prometheus-10.test.js tests/prometheus-11.test.js`. Kontrollera även vyn på en fysisk telefon innan någon utökad utrullning.
