# Från SL till sista spelarvyn på 300 ms

## Vad vi vill uppnå

Under Skelettbyn upplevde SL omedelbar respons medan spelarna uppskattade fördröjningen till 2–4 sekunder. Det är en observation från spelbordet. Vi saknar en instrumenterad baslinje från det mötet och kan därför inte tillskriva fördröjningen en viss server, kvot eller nätlänk.

Mät varje händelsetyp separat. Starta klockan när SL skickar ett redan bestämt resultat eller en ändring. Stoppa den när den sista berörda spelarvyn har påbörjat den synliga uppdateringen. En förflyttning får gärna ta längre tid att spela färdigt. Hemliga händelser ska aldrig synas.

| Mått per serie | Föreslagen gräns |
| --- | --- |
| Median till sista spelaren | Högst 150 ms |
| P95 till sista spelaren | Högst 300 ms |
| P95 för skillnaden mellan första och sista spelaren | Högst 100 ms |
| Saknade händelser | 0 |
| Dubbletter och läckor av dold information | 0 vid funktionsprov |

Räkna max över spelare först, sedan percentilen över händelser med närmaste rang uppåt. Redovisa också max och bortfall. En snabb median får aldrig väga upp en utebliven händelse.

## Ändringen i DEV

Tidigare väckte en signal en läsning från databasen. För vissa händelser behövde klienten sedan hämta hela striden innan spelaren såg något. En missad signal kunde innebära väntan till nästa femsekunderskontroll.

1. När databasen sparar händelsen bygger den ett litet meddelande inom samma transaktion. Den kontrollerar kampanjmedlemskap, aktiv session, karta, synliga deltagare och vid rörelse även vägen. Varje medlem får en egen privat kanal per strid. Klienterna har läsrätt på sin kanal. Skada innehåller förlusten och loggens id. Återstående fiende-KP och SL-anteckningar följer aldrig med.
2. Spelarvyn visar rörelsen, slaget, skadevärdet eller turmarkeringen direkt på befintlig karta. En omläsning nollställer tillfälligt kartans metadata. Därför använder markörerna geometrin från den karta som faktiskt visas. Turmarkeringen ger inga nya behörigheter.
3. Den ordnade läsningen fortsätter i bakgrunden. Revisionsnummer skyddar slag och rörelser mot dubbelvisning. Redan visade skador stäms av mot loggen så att summan räknas utan en ny animation. Vid återanslutning läser klienten ikapp. Det befintliga fönstret för rörelser och slag är högst 64 händelser och 15 sekunder. Längre avbrott kan förlora animationer även om sparat läge återställs.
4. Spelarvyn samlar täta begäranden om full omläsning från händelseflödet, med minst en sekund mellan starterna. Vid ett tillfälligt nätfel gör den ett nytt försök att läsa den filtrerade loggen. Skrivningar upprepas aldrig av denna mekanism.
5. Signaler och femsekunderskontroll finns kvar som reserv. Vid avbrott gäller därför ingen garanti om 300 ms. Fel i den nya triggern loggas som varning så att en giltig spelhandling fortfarande kan sparas.

Kostnaden är ytterligare en anslutning per öppen spelarvy och ett meddelande per kampanjmedlem per synlig händelse, även för frånvarande medlemmar. Följ antal anslutningar, meddelanden, datatrafik och tid för skrivningar under en hel kväll. Undvik att öka frekvensen på fullständiga omläsningar. Utvärdera delad anslutning och sammanslagna omläsningar om belastningen blir hög.

## Mätning och begränsningar

Provet använder ett lokalt produktionsbygge, riktiga autentiserade anrop till Supabase DEV och riktiga privata WebSocket-kanaler. SL och spelarna kör i skilda Chromium-kontexter på samma maskin med gemensam klocka. Sex vyer använder tre spelarkonton två gånger vardera. Kontona och nätvägen är alltså inte sex oberoende belastningar. Bakgrundsstrypning är avstängd. Kartgrafik, vissa kringuppslag och själva tärningsfysiken är simulerade.

Klockan slutar efter två requestAnimationFrame-anrop. Det ger webbläsaren möjlighet att måla. Det mäter inte den fysiska skärmen. Tärningstestet kontrollerar även rätt valör i spelarens vy och gemensam revision. Rörelseprovet gör ett riktigt anrop för ett hexsteg. Skadeprovet lägger en synlig syntetisk skaderad i loggen och matchar dess id, utan att ändra någons KP. Turprovet växlar aktiv figur mellan två deltagare inom samma stridsrond. Det mäter när turmarkeringen flyttas. Övergång till ny rond, initiativ och andra regelberäkningar ingår inte. Kartprovet mäter när animation eller markör läggs in. Det mäter inte hela regelberäkningen eller tiden tills alla paneler är uppdaterade.

Spelarens inbäddade stridsvy har en lokal ringbuffert med de 200 senaste mätningarna i window.aleaEncounterTiming.snapshot(). Där finns kanalstatus, händelsetyp, källa och tider. Inga slagvärden, namn eller åtkomstnycklar sparas där. Serverns och olika datorers väggklockor kan gå olika. Subtrahera dem aldrig okorrigerat för att ange fördröjning.

## Provresultat

Första pilotprovet med tre spelarvyer gav 100 av 100 kompletta slag, median 102 ms och P95 119 ms till sista spelaren. I första kartprovet saknades mätningar för två av 30 skadehändelser. Vid högre belastning återkom luckor och ett prov avbröts av ett misslyckat nätanrop. De serierna underkändes. Arbetet ledde till separat bokföring av visad och sparad skada, spårning av markörer från omläsning och bevarad kartgeometri under omläsning.

### Isolerad direktleverans med sex spelarvyer

Den första provstridens deterministiska id var giltigt i PostgreSQL men uppfyllde inte den äldre signalprenumerationens krav på UUID-variant. Direktkanalen och den periodiska kontrollen fungerade. Det isolerar direktleveransen men lämnar samspelet med den äldre signalen oprövat i just dessa serier. Vi bytte därför id i provet, lade till en formatkontroll och räknar nu mottagna ändringssignaler per klient.

Alla tider är millisekunder. Median, P95 och max avser den sista spelarvyn. Sista kolumnen mäter spridningen mellan första och sista vyn för samma händelse.

| Händelse | Kompletta | Median | P95 | Max | P95 mellan vyerna |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tärningsresultat | 100/100 | 102 | 119 | 153 | 17 |
| Förflyttning | 30/30 | 107 | 158 | 180 | 30 |
| Skademarkör | 30/30 | 97 | 143 | 147 | 18 |
| Turbyte | 30/30 | 104 | 298 | 490 | 17 |
| Turbyte, omprov | 30/30 | 100 | 135 | 146 | 19 |

Alla 600 tärningsvisningar kom via den privata kanalen. Median från mottagning till mätpunkten i webbläsaren var 29 ms. Testet väntade 110 ms efter varje komplett slag och 450 ms efter varje komplett förflyttning. Skador och turbyten provades i separata serier med 2 000 ms paus. Siffrorna gäller en redan öppen strid.

**Tätare belastning är fortfarande en risk.** I en tidigare serie tog två rörelser mer än 300 ms och P95 blev 361 ms. Vid täta följder av rörelser och skador rapporterade webbläsaren även nätfel med saknad CORS-rubrik. En skrivning från SL avbröts. Felet kunde också reproduceras vid läsning av stridsloggen. Vi har inte kunnat placera orsaken hos nätvägen, testmiljön eller tjänsten. Det finns inget underlag här för att tillskriva felet en Supabase-kvot. Upprepa den tätare blandade serien på separata nät före LIVE och följ HTTP-status, antal samtidiga läsningar och serverloggar.

Bygget och samtliga 2 516 tester i ordinarie CI-urval passerade lokalt. Ett separat webbläsarprov simulerade ett tillfälligt loggfel och verifierade att spelaren därefter fick en böjd rörelse, rätt slag, skada och nästa tur via reservvägen. I DEV godkändes anslutning till egen privat kanal och nekades till en annan spelares kanal. SQL-provet för synlighet och medlemskap passerade med rollback.

Alla fyra händelsetyper klarade de föreslagna tidsgränserna. I den första serien var det ett av 30 turbyten som tog 490 ms och P95 låg endast 2 ms under gränsen. Underlaget räcker för fortsatt DEV-prov. Det ger ingen garanti för ett helt spelmöte.

### När båda signalvägarna saknas

Med direktmeddelanden avsiktligt stoppade i samma första provstrid fick den periodiska kontrollen ensam hämta resultaten. Alla 30 slag nådde alla sex vyer. Median för en enskild visning blev 3 536 ms. P95 till sista vyn blev 4 886 ms och P95 mellan första och sista vyn blev 2 200 ms. Det liknar fördröjningen vid spelbordet men fastställer inte orsaken under spelmötet. Provet skickade nästa slag strax efter att samtliga fått det föregående, vilket påverkar var i femsekundersintervallet nästa slag hamnar.

### Omprov med normalt strids-id

Med normalt strids-id tog alla sex klienterna emot varsin ändringssignal för alla 30 slag och tre uppvärmningsslag. Vi blockerade bara de privata direktmeddelandena. Alla 180 mätta resultat kom fram via den ordnade läsningen. Median till sista spelaren blev 512 ms, P95 645 ms och max 673 ms. P95 mellan spelarna blev 336 ms. Inget av de 30 slagen nådde hela gruppen inom 300 ms.

Detta ger tre olika driftlägen att skilja på i en framtida SL-panel. En spelare kan få direktmeddelanden, vara hänvisad till signal och läsning eller enbart få periodiska uppdateringar. Visa den senast bekräftade leveransen per spelare och hur gammal den är. Ett inaktivt spelbord behöver särskilda provmeddelanden för att skilja tystnad från avbrott.

Se [PR #1216](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/1216) för kompletterande resultat med båda kanalerna aktiva. I dessa prov är pausen efter varje komplett slag 500 ms och efter varje karthändelse 2 000 ms.

## Kör om i DEV

Använd endast projektet wkiuyklzzroavclnsxna och betrodd kod. Kör utan parallell Kandra-verifiering eftersom kontona tillfälligt får ytterligare ett kampanjmedlemskap.

1. Installera migrationen 20261209001000. Kör ops/latency/setup.sql en gång och därefter verify.sql. Verifieringen använder rollback och kontrollerar bland annat dolt mål, reserv, privat loggrad, borttagen medlem och stängd session.
2. Bygg med npm ci och npm run build. Starta npm run preview -- --host 127.0.0.1 --port 4173 --strictPort. Kontrollera att den lokala servern visar rätt bygge innan några testkonton används.
3. Använd Playwright och Chromium enligt KANDRA.md. Ange KANDRA_AUTH_FILE utanför repot med läsrätt enbart för operatören. CHROME_BIN kan ange webbläsaren. Kör ALEA_PROBE_CLIENTS=6 node scripts/run-encounter-latency.cjs. Utan variabeln används tre vyer. Standard är tre uppvärmningsslag följda av 100 mätta slag och 30 händelser per karttyp. ALEA_PROBE_COUNT kan användas för korta felsökningsserier. Kör om med ny provkampanj innan rörelsepoängen tar slut.
4. För ett separat reservprov, sätt ALEA_PROBE_DROP_CUES=1 och kör om. Då släpper testet igenom signaler men stoppar privata animationer i webbläsaren. Alla slag måste återfinnas via läsning. Detta simulerar förlorade direktmeddelanden med fungerande läsväg. Ett totalt nätavbrott behöver provas separat.
5. För ett isolerat kartprov, sätt ALEA_PROBE_KIND till move, loss eller turn. ALEA_PROBE_PAUSE_MS styr pausen efter varje kartresultat. Standard är 2 000 ms. Använd 450 för tätare händelser och rapportera serierna var för sig.
6. Kör alltid ops/latency/cleanup.sql efteråt, även vid fel. Kontrollera att den tillfälliga kampanjen är borta. Låt ordinarie Kandra vara orörd.

## Nästa beslut före LIVE

- Verifiera den publicerade DEV-versionen med SL och sex separata konton på olika enheter och nät, inklusive mobil. Mät även från klick till resultat. Kalibrera klockorna, ange mätosäkerhet och kontrollera några förlopp med gemensam videoinspelning.
- Kör minst 100 av varje typ i tre omgångar, inklusive en längre blandad strid med flera snabba samtidiga händelser. Redovisa kallstart, flikbyte, nätavbrott och återanslutning separat. Kontrollera att logg, KP, position och tur stämmer efter varje serie och att en dold figur förblir dold.
- Vid långsam leverans, dela upp tiden i skrivning, distribution och lokal rendering. Undersök återanslutningar och långsamma omläsningar innan beslut om mer serverkapacitet. Gå vidare till LIVE först efter granskade resultat och separat releasebeslut.
- För SL-panelen behövs kvittenser från varje spelare. Visa fördröjning, ålder på senaste kvittens och bortfall. Behåll grön för samma sida och gul för annan sida. Låt blinkande rött med text få företräde vid verifierat synkfel. En ansluten kanal räcker inte för att veta att spelaren sett något. Detta och spelarstyrning av egna figurer är separata arbeten.

## Återställning

Vid problem kan operatören stänga av de tre nya triggrarna adventure_direct_event på private.adventure_live_events, adventure_direct_loss på public.combat_log och adventure_direct_turn på public.combat_instances. Den äldre läsvägen fungerar självständigt. Återställ klientbygget vid behov. För permanent borttagning används en ny migration som tar bort dessa triggrar, policyn adventure_receive_cue på realtime.messages och därefter funktionerna private.adventure_push_cue() och private.adventure_cue_topic_allowed(text). Ändra inga speldata eller övriga kanalregler.
