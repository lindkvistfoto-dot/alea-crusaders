# Mät bildflyt i DEV

Öppna en vanlig aktiv DEV-strid med 3D och rörelser påslagna. Kandra-snabbtestet och vissa isolerade prov använder en annan visningsväg. Välj **Mät flyt** vid **Figurer** i kartans kameraverktyg. På en separat stridskarta sitter **Figurer** och **Mät flyt** direkt under zoomknapparna vid **Hexkarta**, ovanför **Terräng**. Mätningen är lokal på den aktuella enheten och är avstängd från början.

1. Prova Astrid mot skelettvakten några gånger. Inkludera en parering. Välj **Stoppa och visa** och läs av duellens måltakt och tider. Kontrollera att vila mellan anfall saknas i statistiken.
2. Gör en ny mätning med en aktiv rörelse för Lyra, Evalin eller Eldsalamandern. Kontrollera att WebGL-raderna visas. En stödd GPU-mätning kan behöva flera bilder innan det första svaret kommer.
3. Upprepa på SL:s och spelarens enheter. Håll zoom och grafikläge lika vid jämförelser. Prova först efter laddning och sedan med uppvärmda modeller. Notera antalet prover. Enstaka bilder räcker sällan för slutsatser.
4. Prova att växla flik och avsluta striden. En ny mätning ska börja tom. Vanliga kontroller, turväxling och grafikkvalitet ska fungera som tidigare.

## Läs rapporten

- **Bildpuls** avser webbläsarens animationsanrop under duellen. **Bildintervall** avser tiden mellan bilder som kopierats till kartlagret under samma rörelse. En 60 Hz-skärm kan ha 16,7 ms i bildpuls och en duell på 30 bilder/s samtidigt ha 33,3 ms i bildintervall. Ett långt intervall överstiger 1,5 gånger duellens målintervall. Räknaren avser hela mätningen.
- **CPU-arbete** är förfluten tid för beräkning, ritning och kopiering i duellens bakgrundstråd. **Tur och retur** mäts från begäran till svar, inklusive väntan i klienten. **Bildkopiering** är tiden för kartlagrets bildbuffert. Viloläge och den särskilda slutsekvensen för myntet ingår inte i dessa rader.
- **WebGL** avser aktiva rörelser och magiförberedelser. Arbetstrådens tid omfattar bland annat kommandon och skapande av bild. Tid till kartan omfattar hela vägen från begäran till applicerad bild och kan inkludera första laddningen.
- **GPU** är uppmätt tid för ritkommandon via EXT_disjoint_timer_query_webgl2. Bara färdiga, giltiga svar räknas. Utan stöd eller utan svar visas en förklaring. Enbart en processorrenderad duell ger inga GPU-prover.
- Tiderna överlappar. De visar förfluten tid i millisekunder och säger inget säkert om processorns procentbelastning, fysisk skärmpresentation eller nätverkstid. Tabellen visar de senaste 300 värdena per rad. P95 är värdet vid den 95:e percentilen. Jämför med median och max för att hitta enstaka hack.

Mätningen gör inga nätverksanrop och lagrar inga person- eller stridsuppgifter. Under ett prov kan den som felsöker även läsa `window.aleaPrometheus.measurement.snapshot()` i stridsramen. Ny mätning nollställer statistiken.

## Adaptiv grafik i Bystrid

**Figurer → Auto** arbetar separat på varje spelare och SL:s enhet. Anpassningen fortsätter när **Mät flyt** är avstängd. Mätknappen aktiverar den lokala rapporten och eventuella GPU-frågor. Inget skickas till övriga klienter.

- En duell börjar med målet 30 bilder/s. Vid full detalj kan nästa rörelse sikta på 60 om 20 bildintervall i följd visar tillräcklig marginal i såväl arbetstråd som webbläsare. Vid återkommande missar återgår målet till 30. Mellan och Sparläge har kvar sina tak på 30 respektive 20.
- Lyra, Evalin och Eldsalamandern delar en WebGL-arbetstråd. Aktiva rörelser och magiförberedelser får företräde. Vilande figurer utanför synfältet pausar om webbläsaren kan observera kartfigurerna. En tung figurtyp kan sänka den gemensamma nivån även om andra ritas snabbt. Efter minst fem sekunder och 30 lätta prover i följd kan nivån höjas ett steg i vila. En figur som visas i 2D efter ett fel behöver **Prova 3D igen**.
- **WebGL · bildintervall** avser två uppdateringar av samma figur i samma aktiva rörelse eller förberedelse. Rapporten jämför varje intervall med figurens dåvarande måltakt. Nivån som visas vid stopp är den gemensamma WebGL-nivån. En enskild bild kan ha lägre detalj när flera är aktiva.
- För Eld i PixiJS är upplösningen per axel 100, 75 eller 50 procent av ordinarie upplösning, beroende på kartans lokala nivå. Banan, räckvidden, kartans ljuskällor och tiderna för träff påverkas inte.

### Spelprov med två klienter

1. Välj Auto hos SL och Sparläge hos spelaren. Använd samma zoom och kontrollera att lägena förblir olika. Låt Astrid anfalla skelettvakten flera gånger, även mot parering. Kontrollera en träffsignal per avgjort slag.
2. Låt Lyra förbereda eld med Evalin och flera elementarer i närheten. Panorera bort från en vilande figur och tillbaka. Byt grafikläge när elden är på väg och kontrollera att träffpunkten ligger kvar. Jämför bildintervall och långa intervall före och efter bytet.
3. Prova vid tillfällig belastning. Kontrollera att nivån kan återhämta sig i vila. Om WebGL faller tillbaka till 2D ska kartfigurerna gå att välja och en pågående duell fortsätta även vid **Prova 3D igen**.
4. Välj 2D mitt under en rörelse. Kontrollera att de ordinarie figurerna syns och att återgång till Auto inte spelar samma handling igen.

## Astrid 77 i DEV

Prova **Figurer → Auto** i en vanlig aktiv Bystrid. Välj Astrid och en angränsande skelettvakt. Starta **Mät flyt**, kör ett svärdshugg och en parering. Under **Stoppa och visa** anger Senaste bild vilken väg som ritade den senaste duellbilden. WebGL2 anger API, inte bevis på fysisk hårdvaruacceleration. Tiden för duellens arbetstråd inkluderar återläsning från WebGL. GPU-tidsraderna för magi mäter inte Astrid.

- Auto kan läsa in alla tre modellerna, Mellan de två första. Sparläge använder den tidigare processorrenderaren direkt. 2D använder vanliga kartfigurer.
- Jämför samma hugg åt båda håll, sköldkontakt, skuggor och förlust av WebGL-kontext. Blockera en astrid-77-fil och ladda om för att prova CPU-vägen. Spelregler, vapen, händer, rörelsekurvor och motståndare kommer från tidigare duell.
- Om en spelfil saknas, förfrågan avbryts efter 1,2 s eller den andra provbilden tar över 35 ms stannar duellen på CPU. Två WebGL-bilder i följd över 40 ms ger också CPU för resten av arbetstrådens livstid. Vid renderingsfel ritas samma pose på CPU. Befintlig anpassning kan sänka till 2D. Starta om figurläget för nytt försök.
- Jämför P95 för samma sekvens på verklig hårdvara innan fler figurer ansluts. Piloten kombinerar GPU-skinnad kropp med CPU-utrustning. Synkron återläsning kan bli dyr. Hår, material och ledbindning är förenklade för kartvyn.

### Bygg om spelmodellerna

Kör från projektroten med Blender 4.3.2 och separat Python med numpy 2.3.5, scipy 1.17.0, scikit-image 0.26.0 och fast-simplification 0.2.0. Använd Astrid 77 i sparad studiopose. Original och mellanfil ligger utanför Git.

```sh
blender -b /path/Astrid_77.blend --python-exit-code 1 -P scripts/prometheus/extract.py -- /tmp/astrid.npz
python scripts/prometheus/astrid77.py /tmp/astrid.npz features/map/prometheus/astrid-77
npx vitest run tests/prometheus-77.test.js
```

PSK1 använder gzip och little endian. Efter signaturen följer revision, vertexantal och indexantal som uint32. Varje vertex består av två ledlokala positioner (6 × int16 i steg om 1/8192), två ledindex, vikt för andra leden, RGB och metallandel (7 × uint8) samt normal (3 × int8). Därefter följer trianglar med uint16-index. Gemensam skrivare finns i scripts/prometheus/psk1.py. Astrids adapter överför studioposen till utvalda leder i duellens matrispalett. En ny figur behöver egen bindning och materialpalett.
