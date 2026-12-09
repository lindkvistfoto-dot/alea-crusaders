# Stridskartans stabilitet i DEV

## Beslut och mätning

Prova först i DEV. Håll LIVE separat. Använd samma antal klienter, samma händelseföljd och samma intervall före och efter. Sikta på minst 75 procent färre REST-anrop i den uppmätta spelardelen. För varje typ av händelse ska P95 till sista spelaren vara högst 300 ms och P95 för skillnaden mellan första och sista spelaren högst 100 ms. Redovisa saknade visningar separat och underkänn prov med bortfall. Redovisa avbrottsproven separat från normal drift.

Direktkanalen ritar fortfarande rörelse, slag, skada och turbyte. Samtidiga signaler samlas innan klienten läser sparat läge. Den ordnade läsaren behåller sin egen markör. Den hämtar även turbehörigheter och vidarebefordrar spelarens kvittenser till kampanjens SL. Vid ändring läses stridsläget samlat med anroparens databasbehörighet. Skadehistoriken skickar ändrade poster och en lista med ID och kontrollsummor för att fånga även sena, ändrade och borttagna rader. Listans storlek växer med historiken.

Vid ett övergående läsfel behåller spelaren samma strid och försöker igen med ökande väntetid. Nekad behörighet ska rensa vyn. Reservläsning finns för äldre databasversioner. Historiska tärningar och rörelser kan hämtas inom den befintliga korta återspelningsperioden. Efter längre avbrott är sparat läge facit. Mellanliggande turmarkeringar kan sakna visningskvitto.

## Vad SL ser

Öppna Synk längst till höger i äventyrsvyn under strid. Panelen visar rapporterande konton, senaste mätbara tid, sena eller saknade kvittenser, återanslutningar och spelarens REST-anrop i stridsramen per minut. Flera flikar med samma konto kan inte särskiljas. Förväntade kvittenser räknas för nyligen rapporterande spelare vid utskick. En helt tyst klient som aldrig anslutit ingår inte. Kvittenserna är diagnostik och ger ingen rätt att utföra spelhandlingar.

Tiden i panelen börjar vid serverns utskick och slutar efter två bildruteanrop i en synlig vy. Klientklockan justeras med mittpunkten för ett snabbt anrop. Asymmetriskt nät ger osäkerhet. Panelen kan därför visa lägre tid än hela förloppet från SL. Rött blinkande porträtt varnar vid synkproblem. Begränsad rörelse ger en fast markering. Grönt och gult behåller närvarons betydelse. Grått anger frånkopplad närvaro i SL:s stridsvy.

## Reproducerbart prov

1. Kontrollera DEV-projektet wkiuyklzzroavclnsxna och att inget annat prov använder den tillfälliga kampanjen. Kör ops/latency/setup.sql, verify.sql före extra konton, extra.sql och verify-stability.sql. Inga ordinarie speldata behövs.
2. Bygg den granskade DEV-revisionen med ALEA_BUILD_ENV=development npm run build och starta Vite preview på 127.0.0.1 port 4173. Använd Playwright och CHROME_BIN. KANDRA_AUTH_FILE pekar på en privat JSON-fil med testlösenord för sl, magiker, tjuv, anka, probe4, probe5 och probe6. Logga aldrig innehållet.
3. Kör FAULTS=1 ALEA_PROBE_COUNT=1000 SPACING=7200 node scripts/run-stability.cjs. Spara resultatströmmen. Sju separata webbläsarkontexter använder verklig DEV-inloggning, REST och Realtime. Testet förnyar sessionerna. Det kontrollerar även slutposition och tur efter turbyten samt efter simulerade fel. För nätavbrott stängs sockets, vid flikbyte simuleras synlighetsflaggan och vid läsfel returneras ett enstaka HTTP 503. Kontrollera även att kvittenserna återkommer.
4. Rapportera antal, P50, P95, P99, spridning, fel och återhämtning. Provet mäter från SL:s publicering till bildrutetillfälle på samma maskin. Kartgrafik och perifera uppslag är testdata. Trafiksiffran gäller de anslutna REST-vägarna och omfattar varken hela appen eller samtliga Supabase-kvoter. Kör Kandra separat för utforskning och kontrollera två riktiga datorer före LIVE.
5. Kör remove-extra.sql innan cleanup.sql. Kontrollera att endast de tillfälliga kontona och provkampanjen har försvunnit. Radera lokala testhemligheter.

## Två datorer i Revolutionen i Kandra

Kontrollera SL-medlemskap för administratörskontot. Kampanjägaren väljer Spela min rollperson och styr Signe på dator två. Kontrollera karta, Hero Class, eget turval, flera snabba steg, skada, slag och turbyte inom samma rond. Läs en platstext under uppdateringar och kontrollera rullningsläget. Byt flik och bryt sedan spelarens nät kort. Kontrollera varningen, återanslutning, rätt slutposition, rätt tur och att inget slag utförs dubbelt. Återställ ägarens perspektiv efteråt.

Vid regression kan klientändringen återställas separat. De nya RPC-funktionerna är tillägg. Föregående klient ignorerar det extra ID-fältet på direktkanalen.

## Uppföljning vid databasfördröjning

Det första långa DEV-provet fångade PostgreSQL 57014. Tre synkanrop och en skadeskrivning fick HTTP 500 under samma störning. Att bara mäta spridningen mellan spelarna missar en gemensam fördröjning. Kontrollera även den långsammaste spelarens tid från SL:s publicering och skilj en nekad skrivning från förlorad leverans. Upprepa aldrig en oklar skadeskrivning utan att kontrollera sparat läge.

Migreringen encounter_query_plans behåller befintliga SELECT-uttryck och behörigheter. PostgreSQL får återanvända exekveringsplaner per anslutning. Resultat och användaridentiteter cachas inte. Vid ett jämförande prov i samma transaktion gav upprepade läsningar av provstriden samma JSON och tog omkring 6–8 ms mot 13–17 ms tidigare. Det är en lokal SQL-mätning i DEV. Den säger inget direkt om den totala spelartiden.

En avstämning efter en signal startar om femsekundersintervallet. En tom kvittens behöver bara skickas när status ändras eller när nästa livstecken behövs. Nya bildrutor skickas vid nästa avstämning även om senaste livstecknet är färskt. Provet sparar dessutom leveransväg och uppskattad tid från serverns utskick till spelarens bildruta, när klockjämförelse finns. Klockfel och asymmetrisk trafik kan ge missvisande enskilda värden.

Kör verify-stability.sql igen efter migrering. Kontrollera även växlande användare med samma databasanslutning och att funktionsägare, åtkomst och synliga resultat är oförändrade. Vid återställning ska funktionskropparna från föregående revision återställas med CREATE OR REPLACE så att befintliga rättigheter bevaras.
