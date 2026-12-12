# Isolerat prov av ett serverkontrollerat steg

DEV-operatörsprov utanför normala produktmigrationer. Ingen automatisk aktivering. Ordinarie spelfunktioner och användarroller påverkas inte. Kör aldrig operatörsfilerna i LIVE.

## Avgränsning

Prova med Kandra-testkontona på en fristående tidsprovskopia som skapats av test-SL. Den permanenta Kandra-kampanjen nekas. Använd en helt visad karta, testmagikerns synliga rollperson och en angränsande hex på marken. Steget måste rymmas inom halvrörelse. Använd en påbörjad tur eller en befintlig ångrabild vid full budget.

Servern kontrollerar identitet, kampanj, version och ägarskap samt tillämpar ICARUS för geometri, beläggning och kostnad. Den sparar ett kvitto och sänder rörelsen på den befintliga privata kanalen i samma transaktion. En dublett med samma ID och parametrar ger bara kvitto. Ett avslag eller okänt utfall skickas aldrig automatiskt vidare till SL.

Aktiva effekter, väntande handlingar, flygning och aktiverade hexhändelser ligger utanför provet. Ordinarie spelväg används när provläget är avstängt. Innan bredare användning behöver regler för bland annat ångra, helrörelse och hemliga händelser ingå i samma serverväg.

## Körning

1. Kontrollera först isolerat med `npx vitest run tests/kandra-server-step.test.mjs tests/kandra-step-client.test.js`. Använd endast en registrerad DEV-databas. Vid första installationen kör operatören `install.sql` följd av `profile.sql` i en transaktion med `psql -X -1 -v ON_ERROR_STOP=1 -f ops/kandra/server-step/install.sql -f ops/kandra/server-step/profile.sql`. Om första versionen redan finns, stäng först alla prov och kör endast `profile.sql` med samma flaggor. Båda filerna kontrollerar DEV-klustret. Uppgraderingen kontrollerar även föregående funktionsversion och ska bara köras en gång.
2. Ange variablerna FIGHT och CAMPAIGN från den isolerade kopian. Kör `psql -X -v ON_ERROR_STOP=1 -v fight="$FIGHT" -v campaign="$CAMPAIGN" -v enable=true -f ops/kandra/server-step/trial.sql` på DEV-anslutningen. Aktiveringen varar i 30 minuter.
3. Öppna två separata profiler under samma DEV-bygge. Sätt `sessionStorage.setItem('alea:kandra-step', fightId)` i respektive profil före öppning av stridsvyn. Sessionsnyckeln ger inga behörigheter.
4. Välj samma zoom och en horisontell grannhex. Med stillastående kamera, anropa `armStep(frame, actorId)` från `scripts/kandra/step-timing.mjs` i båda Playwright-ramarna på samma dator. Kontrollerna ska visa samma starthex. Klicka på Lås förflyttning i spelarvyn och läs `readStep(playerFrame, gmFrame)` efter rörelsen. Mät första förskjutning över tre CSS-pixlar. Kör två inledande steg. Vänta sedan 30, 60 respektive 120 sekunder efter att grannhexen valts. Följ varje sådant steg med ett steg utan extra väntan. Håll omanslutningsprov separat. Kontrollera kvitton, budget och sluthex. Varje vy måste hålla 300 ms för varje enskilt steg.
5. Kör samma operatörsfil med `enable=false`, ta bort sessionsnyckeln och öppna om vyn. Det stänger provet och bevarar både speldata och kvitton.

## Vad profilen mäter

När provet aktiveras för en separat stridskarta utan rörelsehindrande objekt förbereder ICARUS den statiska geometrin. Vid klick jämför servern kartans ID, dimensioner, skala och hela konfiguration och kontrollerar om föremål blockerar rörelse. Om underlaget ändrats, om objekt kan blockera eller om figuren delar position med utforskningskartan används ordinarie vägkontroll. Beläggning, kostnad, tur, version och behörighet kontrolleras för varje nytt steg. Bara provfunktionen använder `force_generic_plan`.

Den första animationen för ett godkänt enskilt steg börjar vid mottagen signal och bromsar in mot målhexen. Samma starttid gäller om kartans SVG ersätts. Rörelsens totala tid följer spelarens inställning.

Operatören kan läsa de senaste 64 lyckade stegen under ett prov. Avstängning rensar kartunderlaget och behåller mätningarna tills provet öppnas på nytt. Spara resultaten privat före nästa aktivering.

```sql
select j->>'at' as started, j->>'connection' as connection_tag,
       j->'cached' as reused, j->'ms' as durations_ms
from private.kandra_step_trials t cross join lateral jsonb_array_elements(t.samples) j
where t.fight=:'fight'::uuid and t.campaign=:'campaign'::uuid
order by j->>'at';
```

Varje rad innehåller ett pseudonymt anslutningsmärke för striden. Ett nytt märke säger att en annan databasprocess användes. Det visar inte när anslutningen öppnades.

Värdena i `durations_ms` är i ordning

1. Lås, kontroll av spelmöte och ägarskap.
2. Turstatus och kontroll av styrd figur.
3. Version, regelvillkor och synlighet.
4. Geometri.
5. Beläggning och kostnad.
6. Skrivning av spelstatus och ny synlighetskontroll.
7. Registrering av händelsen.
8. Total tid från funktionsstart till registrerad händelse.

Det sista värdet omfattar de sju första. Registrering av kvitto, transaktionens slutförande, leverans och rendering ligger utanför denna mätning. Jämför därför varje vy med samma verkliga klick. Använd aldrig serverns klocka för att beräkna tidsskillnaden mellan klienterna.

## Skilj på vägval, första rörelse och nästa val

Kör samma par av grannhexar i båda riktningarna. Upprepa omedelbart efter första klicket och efter 30, 60 och 120 sekunder. Lägg pausen mellan vägval och låsning i den ena serien och före vägvalet i den andra. Håll zoom, kamera och animationsinställning fasta.

- Mät från klick på förflyttning tills grannhexen kan väljas. Följ anropet till `adventure_movement_edges` separat. Servern skickar samma tillåtna kanter som tidigare. I enstegsprovet söker spelarens klient bara till närmaste hexar, med ordinarie kontroller av terräng, fotavtryck och kostnad.
- Mät från låsning till första synliga förskjutning i respektive vy. Kravet gäller den långsammare vyn för varje klick. Redovisa också den absoluta tidsskillnaden.
- Mät när sparad position och rörelsepoäng finns i båda vyerna. Kontrollera samtidigt när spelaren får styra igen. Klienten hämtar nu status direkt efter godkänt kvitto. Animationen fortsätter på samma tidslinje under omläsningen.
- Räkna läsningar från stridsramarna separat från värdsidan. När DEV-provet är aktivt lämnar ramarna bakgrundskontroller för bland annat material, ljud och samling till värdsidan. Verifiera ljud och delning i en komplett äventyrsvy vid slutacceptans.
- SL läser flera relationer tillsammans med befintliga radregler. Vyn återgår till en full hämtning vid ändrad rond eller kartkoppling, effekter, ofullständigt svar eller risk för avkortning. Spelaren använder fortfarande sin egen begränsade projektion.

Inga nya databasobjekt behövs för dessa klientändringar. Avaktivera provet på servern, rensa sessionsnyckeln i båda profilerna och ladda om respektive stridsvy för att återgå till ordinarie klient.

## Separat prov av en eller två hexar

Efter profileringen i `profile.sql` och med alla prov avstängda kan en DEV-operatör lägga till `routes.sql` i en transaktion. DEV-migrationen heter `20261212090148_kandra_dev_short_routes`. Den lägger till två interna funktioner och två RPC-ingångar, utan att ändra några spelrader. Kör aldrig skriptet i LIVE eller en andra gång i samma miljö.

Ange även `sessionStorage.setItem('alea:kandra-route', fightId)` i båda profilerna före öppning av samma provstrid. Behåll nyckeln `alea:kandra-step` för samma id. Aktivera tidsprovet i den egna testkopian enligt ovan. Provet kräver helt upptäckt karta och en markgående figur på en hex. Det hanterar en eller två delsträckor. Längre färdvägar och kartor med dold terräng behöver den ordinarie lösningen.

Terrängkanterna hämtas inför valet och får återanvändas en gång inom fyra sekunder för samma position, figur och turversion. Spelaren skickar bara den valda vägen. Servern prövar rörelsen på nytt vid låsning. Endast ett matchande nytt kvitto kan frigöra reglagen direkt. SL läser även inför och efter spelarbeslut med samma kontrollerade samläsning som efter rörelse. Attack och försvar går fortfarande genom SL. Mät alltid första synliga respons, reglage redo efter sista bildrutan och tid för nästa verkliga kommando var för sig.

Stäng provet, ta bort båda sessionsnycklarna och öppna striden igen i båda profilerna. Låt kvitton och spelhistorik ligga kvar. Ingen dataåterställning eller nedmigration behövs för att gå tillbaka.

## Målval, försvar och turbyte i samma rond

Valfri utökning för samma tidsprov. Efter isolerat prov och med alla tidsprov avstängda installerades `handoff.sql` i DEV som `20261212095607_kandra_dev_turn_handoff`. Skriptet kräver `routes.sql`. Det skapar en intern funktion och en publik RPC med begränsad exekveringsrätt. Det ändrar inga spelrader och ingår inte i ordinarie migreringar.

Lägg till `sessionStorage.setItem('alea:kandra-tempo', fightId)` i båda profilerna före öppning. Behåll de två andra nycklarna för samma prov. Kontrollera att realtidskanalen är ansluten på båda sidor.

- Ett entydigt närstridsval kan öppnas och avbrytas lokalt. Vid bekräftelse prövar SL-klienten på nytt ägare, mål, räckvidd och val i ordinarie beslutskö. Regelslag och försvar ligger kvar där. Turen ska vara låst tills försvaret är avgjort.
- Vid ett enkelt turbyte mitt i ronden väljer servern nästa synliga figur och sparar logg, ångraläge och kvitto tillsammans. Endast ett uttryckligt besked om att inget skrevs får skicka valet vidare till SL. Vid okänd utgång läses läget om. Rondbyte, pågående effekter och kartor med platsversion ligger utanför provet.
- Markören får visas på den privata signalen. Den ger ingen rätt att agera. Mät även när den nya figurens reglage fungerar. SL-ramen får under en minut återanvända ras och kön för äldre figurer utan sparad identitet. En sparad uppgift har företräde. Kontrollera samma sekvens utan den utökningen vid jämförelse.
- Mät från verkligt klick till första synliga respons hos varje behörig roll, från sista bildrutan till användbara reglage och från nästa klick till godkänt kommando. Ange största värde, antal över 300 ms och skillnad mellan skärmarna. Redovisa avbrott, människors betänketid och avsiktlig animation separat.

Stäng tidsprovet enligt ovan. Rensa alla tre sessionsnycklarna och öppna stridsvyn igen i båda profilerna. Låt historik och kvitton ligga kvar. Ingen ändring i LIVE eller ordinarie kampanjer ingår.

Efter ett sparat rondbyte får SL hämta nästa ronds väntande initiativ i en samlad läsning. Endast nästa rond utan aktiv figur eller försvarare godtas. Efter bekräftat avslut kan SL hämta den avslutade striden parallellt med uppdateringen av rollpersonernas ammunition. Vid effekter, avkortat svar eller okänd status används full läsning. Den sparade rapporten bygger fortfarande på hela historiken. Separera tiden tills initiativet börjar visas från tiden tills första figurens reglage fungerar.

I det enkla provet förbereder SL båda ångralägena innan första figuren i en ny rond aktiveras. Den sista uppdateringen av stridsraden sätter initiativ, figur och ångralägen tillsammans. Figuruppdateringar och logginlägg görs fortfarande separat. Avbryt vid fel, kontrollera sparat läge och skicka aldrig om ett okänt utfall automatiskt. Prova att öppna och stänga målvalet direkt när turen blir tillgänglig och sedan avsluta turen. Kontrollera versionsavslag, antal loggrader och båda ångralägena.

## Spelarens beslut direkt på servern

Valfri DEV-utökning efter `handoff.sql`. Operatörsskriptet `decision.sql` installerades som `20261212103324_kandra_dev_player_decision` efter isolerade tester och en återställd transaktion i DEV. Kör det aldrig i LIVE eller igen där det redan finns. Inga nya tabeller eller automatiska produktmigrationer ingår.

Sätt också `sessionStorage.setItem('alea:kandra-roll', fightId)` för samma isolerade prov i båda profilerna. Servern medger bara testspelarens egen figur i ett tidsaktiverat prov, en synlig angränsande motståndare, ett entydigt närstridsval och försvar med samma sorts val. Testprofilen är en obepansrad humanoid utan effekter, med ett enkelt FV 1–19 och 1T4. Kartan ska vara helt visad utan särskilda hinder och hela rörelsen inom halvrörelse. Använd inga aktiva kampanjer.

Ett bekräftat val ger en logg, ett kvitto och en privat slaghändelse i samma transaktion. Vid misslyckad parering gäller tabell B och skadan sparas tillsammans med utfallet. Testa ett återanvänt begärande-id, avstängd SL-hantering, dold motståndare, inaktuell version och ett sent fel. Jämför samma händelse i båda profilerna och mät även när försvarsvalet verkligen går att göra. Ingen aktivering av nästa val får bygga enbart på animationen.

Avgränsningarna är avsiktliga. SL:s egna beslut, andra val och komplexa regler ligger kvar i ordinarie klient. Ett nekat eller osäkert serverbeslut får aldrig skickas automatiskt vidare. ERF delas inte ut i provet. Vid ett attackfummel sparas utfallet och turen spärras för manuell granskning av fummeltabellen. Fortsätt inte detta prov som om fummelkedjan vore avgjord. Avsluta tidsprovet enligt ovan och rensa den fjärde sessionsnyckeln tillsammans med övriga provnycklar.

### Spelplan tillsammans med slagkvittot

`receipt.sql` krävs också för klientens fjärde provnyckel. Installerad i DEV som `20261212104303_kandra_dev_player_board_receipt` efter isolerat prov och återställd transaktion. Funktionen `kandra_decide_board` körs med spelarens egna behörigheter och anropar samma regelkontroll och den befintliga filtrerade läsaren. Saknas det bekräftade slaget i den behöriga vyn återställs hela valet. Kvittot omfattar inga SL-data. Återanvändning av begärans id ger enbart bekräftelse på att handlingen redan sparats.

Kontrollera att samma spelplansversion visas en gång. Vid byte av strid, ändrad figurlista, pågående hämtning eller nyare signal behövs en aktuell separat hämtning. Ta aldrig en utebliven nätverksbekräftelse som tillstånd att slå om.

## SL:s försvar och två deltagare i nästa rond

Detta är en senare, separat utökning av tidsprovet. I DEV ersatte `20261212121248_kandra_dev_guard_decision` beslutsfunktionen i `decision.sql`. Därefter ersatte `20261212125344_kandra_dev_two_actor_round` enbart `private.kandra_end_turn(uuid,uuid,uuid,text)` i `handoff.sql`. De publika ingångarna finns redan. Filerna i grenen visar samlad kod för en ny isolerad installation. Kör inte om dem på befintlig DEV.

1. Använd en tidsbegränsad kopia, separat test-SL och testmagikern. Låt två synliga deltagare stå intill varandra på ett tomt, helt visat golv. Provhjälten har SMI 18 och vakten SMI 5. Skillnaden gör att turordningen aldrig blir oavgjord. En dold åskådare får varken delta i initiativet eller visas för spelaren.
2. Sätt alla sex nycklar för samma strids-id i båda profilerna före öppning. De heter `alea:kandra-step`, `alea:kandra-route`, `alea:kandra-tempo`, `alea:kandra-roll`, `alea:kandra-duel` och `alea:kandra-round`.
3. Låt spelaren bekräfta ett närstridsval. SL kan välja vaktens enkla parering. Servern sparar försvar, eventuell träff, skada och KP i samma transaktion. Vid fummel stannar provet för SL:s bedömning. Mät från verkligt klick till första bildrutan med rullande slag i varje vy.
4. Avsluta spelarens drag. Mät tills SL kan agera för vakten. Kör sedan `await Promise.all([player,gm].map(armRound))` från `scripts/kandra/round-timing.mjs` i två synliga Playwright-ramar på samma dator. Klicka en gång på Avsluta drag som SL. Läs `await readRound(player,gm)` när båda visar nästa initiativ och spelaren har reglagen. Sparat initiativ, poäng, logg och ångralägen kommer från samma transaktion. En vanlig turmarkör kan aldrig ge spelaren kontroll. Kravet gäller den långsammaste vyn och reglagen för varje klick. Verktyget jämför också tärningarna och rapporterar skillnaden mellan vyerna.
5. Kontrollera att ett omskick med samma id bara ger kvitto. Avsluta striden och kontrollera rapport, antal turer och att beslutskön är tom. Stäng tidsprovet med `enable=false`, rensa alla sex nycklar och ladda om. Historik och kvitton ska bevaras.

### Kontrollerade mätningar den 12 december 2026

Lokalt DEV-bygge med två Chromium-profiler på samma värd mot riktig DEV-databas och Realtime. Första bildruta avser synlig initiativlista eller tärningskort under slaget. Mätningen säger inget om en fysisk bildskärms fördröjning. Den avsiktliga sluttiden för animationen räknas separat.

| Från klick till mätpunkt | Antal | Inom 300 ms | Min–max i ms |
| --- | ---: | ---: | ---: |
| Före samlat rondbyte, spelaren kan agera | 3 | 0 | 1 929–2 552 |
| Rond 34–48, båda ser initiativ och spelaren kan agera | 15 | 9 | 185–507 |
| Spelaren avslutar sitt drag, SL kan avsluta vaktens drag | 15 | 0 | 401–946 |
| Spelaren bekräftar attack, båda visar slaget | 4 | 0 | 331–455 |
| SL väljer försvar, båda visar slaget | 4 | 1 | 242–474 |

Median till spelarens reglage gick från 2 494 till 259 ms. Båda fick samma tärningar i alla 15 rondbyten. Skillnaden mellan vyerna var 6–68 ms. De första sex bytena hade längre pauser mellan besluten, fyra följde på attack och försvar och fem kontrollerades även med mätverktyget. Den långsammaste pareringen hade 421 ms hos API:ts ursprungstjänst, varav 315 ms i bakomliggande tjänst. De tiderna överlappar. Enstaka snabbare körningar uppfyller inte kravet för hela striden.

SL:s vy fick tidigare en tom figurlista vid omläsning över 60 indikatorrader. Samläsningen använder nu samma 60 loggrader och 500 indikatorrader per sida som den ordinarie läsaren. En full indikatorsida kräver sidindelad läsning. Inget sådant bortfall sågs under de sista 15 bytena. Provstriden avslutades i rond 48 med 96 initiativslag, 94 avslutade drag och tom beslutskö. SL såg rapporten. Den fristående ramen frågade efter turstatus efter avslut och fick 403. Skyddet mot fortsatta frågor har separat klienttest. Återgång till utforskning i ordinarie värdsida, ljud, ERF, full fummelkedja och prov på två fysiska enheter återstår.

### Kontroll av DEV-historik

`check-history.sql` läser endast versionsnummer, namn och kontrollsummor för de registrerade operatörsstegen. De åtta första matchade i DEV efter tvåpersonersprovet. De ligger utanför `supabase/migrations`. Skillnaden kan stoppa automatisk migrering till DEV även när klientens kontroller är gröna. Kontrollskriptet ändrar ingen historik och löser inte den skillnaden. Ingen operatörsfil ska köras i LIVE.

### Turbyte i tvåpersonersprovet, 12 december 2026

Provet kräver fortfarande tidsaktivering och alla sex nycklar ovan. Ingen ny migration behövs. Vid öppning läser SL aktuell version en gång parallellt med spelplanen. Senare hämtas versionen från redan bekräftade rond- och stridsbeslut. Ett privat serverkvitto måste matcha föregående version, strid, synliga deltagare, rond och turordning. Då kan SL omedelbart välja **Avsluta drag** för vakten. Servern prövar kommandot under lås. Övriga val och ångraläge behöver SL:s egen inläsning. En vanlig turmarkör kan bara visa turen och starta en kontroll.

Spelarens klient kasserar äldre svar som kommer efter en bekräftad ändring. En pågående uppdatering som redan börjat installera spelplanen måste slutföras. En stängd strid eller nekad åtkomst behandlas fortfarande som sådan. SL läser speltillståndets ändringsnummer tillsammans med spelplanen. En avbruten läsning kan därmed inte kvittera en senare version.

Använd två synliga Chromium-profiler på samma dator mot DEV. Importera funktionerna från `scripts/kandra/round-timing.mjs`.

1. Kör `await Promise.all([player,gm].map(armHandoff))` på spelarens tur. Avsluta draget i spelarvyn. Kör `await readHandoff(player,gm)` när SL har en användbar avslutsknapp. Fältet `receipt` anger om den privata bekräftelsen räckte för knappen.
2. När båda visar vakten, kör `await Promise.all([player,gm].map(armRound))`. Avsluta vaktens drag. Kör `await readRound(player,gm)` när båda visar ronden och spelaren kan agera. Det högsta värdet för första målade ARCANE-bildrutan hos SL och spelaren samt användbar attackknapp avgör om målet nåtts. Kontrollera även att båda resultaten stämmer. Gränsen gäller före avrundning.
3. Prova att hålla ett riktigt svar från `encounter_board` i webbläsaren tills ett nyare turkvitto tillämpats. Släpp svaret och kontrollera att aktiv figur och kontroller ligger kvar. Gör samma prov över ett rondbyte. Ingen ny skrivning ska behövas.
4. Avsluta teststriden och stäng tidsprovet enligt ovan. Lämna permanenta Kandra orörd.

| Händelse | Antal inom 300 ms | Median | Min–max |
| --- | ---: | ---: | ---: |
| Före, spelarens klick till SL:s avslutsknapp | 0/6 | 510 ms | 463–604 ms |
| Efter, samma mätning i rond 40–54 | 14/15 | 183 ms | 168–302 ms |
| Från mottaget turkvitto till SL:s avslutsknapp | 15/15 | 28 ms | 21–33 ms |
| Ny rond 41–55, båda vyer och spelarreglage | 13/15 | 208 ms | 192–409 ms |
| Spelarreglage vid ny rond 41–55 | 13/15 | 208 ms | 192–409 ms |

Lokalt DEV-bygge, riktiga testinloggningar, serverbeslut och Realtime i en avskild stridsram. Förmätningen använde samma klient med ARCANE och äldre hantering av turbytet. Samma slag visades i 15/15 rondbyten. I en separat serie utan extra paus före SL-klicket klarade 6/6 turbyten och 6/6 rondbyten tidsgränsen. Tre fördröjda svar vid turbyte och tre vid rondbyte återställde aldrig tidigare tur efter rättningen.

En tidigare belastad serie innehöll ett serveranrop på 2 871 ms och ett rondbyte på 4 209 ms. Den visade också problemet med sena svar. Skyddet mot gamla svar har testats separat. Variationen i server- och leveranstid kvarstår. I det avslutande stridsprovet syntes två attacker och två pareringar inom 282 ms hos båda. Rondbytet efter första försvaret tog 306 ms. När vakten därefter föll fanns ingen vakt att lämna över till. Det ordinarie flödet tog cirka fyra sekunder till spelarkontroll och provets väntan på en vakttur löpte ut. Ronden med en synlig deltagare ingår inte i tvåpersonersserien.

Målet om högst 300 ms per klick är fortfarande inte uppnått. Separata fysiska enheter, omanslutning och hela äventyrsvyn återstår att pröva. Inga ändrade regler för vanliga kampanjer ingår i denna optimering.

### När bara hjälten har initiativ

Det isolerade provet har tre figurer. När vakten faller finns en aktiv, dold fiende kvar. Därför fortsätter striden, medan bara den synliga hjälten slår initiativ. Den 12 december ersatte `20261212174605_kandra_dev_single_visible_round` funktionen `private.kandra_end_turn(uuid,uuid,uuid,text)` i DEV. Samma RPC och rättigheter gäller. Ett omskick med samma id ger ett kvitto utan nytt slag. Vid verklig seger, ändrad uppställning, väntande försvar eller effekter gäller fortfarande ordinarie flöde och SL:s val. Kör inte om installationsfilen.

Med en nedkämpad vakt, en aktiv dold fiende och testmagikern som enda aktiva synliga figur, kör `await Promise.all([player,gm].map(f=>armRound(f,{solo:true})))` i mätverktyget. Klicka på spelarens **Avsluta drag**. Läs `await readRound(player,gm)`. Mät den långsammaste av första visade initiativet i vardera vy och spelarens nästa användbara avslutsknapp. Båda ska visa samma sparade slag för hjälten. Kontrollera även att SL:s ångraläge tillhör den nya ronden och att spelaren saknar den dolda figuren.

| Prov i samma avskilda strid | Inom 300 ms | Median | Min–max |
| --- | ---: | ---: | ---: |
| Före, rond 2–4 | 0/3 | 3 398 ms | 3 150–5 607 ms |
| Första serverlösningen, rond 9–23 | 15/15 | 234 ms | 184–264 ms |
| Direkt nästa klick, rond 24–33 | 10/10 | 215 ms | 189–248 ms |
| Äldre spelsvar hålls kvar, rond 34–37 | 2/4 | 302 ms | 274–451 ms |

Antalet påbörjade REST-anrop i de båda stridsramarna fram till mätningen gick från 35 till 3 i median. Alla fyra fördröjda läsningar lämnade den nya turen kvar. I ett separat stridsprov gav avslutet direkt efter vaktens fall 210 ms till SL:s initiativ och 312 ms till spelaren. Serverbeskedet kom fram till SL efter 184 ms och HTTP-svaret till spelaren efter 274 ms.

### Spelarens privata rondkvitto och återhämtning

DEV-steget `20261212175516_kandra_dev_player_round_receipt` ersatte samma privata funktion. Den som klickade får också en privat bekräftelse på den sparade ronden med en tärning. Bara den bekräftelsen innehåller klickets id. Klienten kontrollerar ägare, figur, strid, förra versionen, ronden och slaget. Det första giltiga svaret används. Ett senare svar startar varken ett nytt slag eller en ny skrivning. Funktionen ligger kvar i den tidsbegränsade DEV-miljön. De tio registrerade stegen matchade kontrollsummorna. Inga nya rättigheter, tabeller eller publika funktioner.

Med ett nytt isolerat prov av vaktens fall tog den första ronden med enbart hjälten 221 ms till SL och 231 ms till spelaren. I föregående rond med två deltagare tog rondbytet 309 ms och pareringen 337 ms till den långsammare vyn. De tiderna ingår inte i ensamhjälteprovet.

När provstriden öppnades igen missade SL ett privat besked medan anslutningen öppnades. SL fick rätt tur genom omläsning, men nästa kvitto jämfördes mot fel tidigare version. Alla 29 rondbyten i den serien överskred gränsen hos SL (median 423 ms). Klienten läser nu även rondnumret när den kontrollerar om spelplanen ändrats. Efter återhämtad rond hämtar SL den bekräftade versionen igen. En sen läsning får inte ersätta ett nyare beslut.

| Efter rättning i samma strid | Inom 300 ms | Median | Min–max |
| --- | ---: | ---: | ---: |
| Första privata beskedet avsiktligt blockerat hos SL, rond 33 | 0/1 | 1 896 ms | 1 896 ms |
| Följande rondbyten, rond 34–48 | 15/15 | 198 ms | 167–239 ms |
| Omedelbart nästa drag, rond 49–54 | 6/6 | 185 ms | 169–218 ms |
| Äldre spelsvar hålls kvar, rond 55–58 | 4/4 | 188 ms | 180–263 ms |
| HTTP-svaret lämnas först efter nästa användbara knapp, rond 59–62 | 4/4 | 197 ms | 186–220 ms |

Vid det borttagna beskedet kunde spelaren agera efter 251 ms. Nästa rond tog 224 ms för båda vyerna tillsammans. I normalserien skilde 5 ms i median mellan visningarna. Antalet REST-anrop fram till mätningen var tre i median. Den privata kanalen är separat. Båda vyernas 60 ensamma initiativslag i rond 3–62 matchade också serverloggen. Samtliga siffror avser två synliga Chromium-profiler på samma dator mot DEV. Full äventyrsvy och separata fysiska enheter återstår. En tappad signal kan fortfarande kräva väntan på nästa kontroll.

### Parering och rond med två deltagare, 12 december 2026

DEV-steget `20261212183902_kandra_dev_initiator_round_receipt` ersatte enbart `private.kandra_end_turn(uuid,uuid,uuid,text)`. Vid ny rond får den som avslutade föregående rond också sitt eget privata kvitto. SL kan visa de sparade slagen medan det ordinarie svaret är på väg. SL:s ångraläge och fullständiga reglage hämtas fortfarande med SL:s rättigheter. Den andra mottagaren får aldrig anropets id. Elva kontrollerade steg i `check-history.sql` matchade i DEV. Inga nya rättigheter.

Två synliga Chromium-profiler på samma dator mot isolerad DEV, med en tåligare provvakt och samma synliga par under 67 rundor. Förmätningen avser rond 1–6. Slutmätningen avser handlingarna i rond 59–66 och initiativen 60–67. Nätet och serverbelastningen varierade. Enskilda mätningar över 300 ms räknas som missar även när medianen klarar målet.

| Från klick till första användbara eller synliga resultat | Median före | Median efter | Inom 300 ms efter | Min–max efter |
| --- | ---: | ---: | ---: | ---: |
| Attack, rullning synlig i båda vyer | 295 ms | 294 ms | 4/8 | 235–468 ms |
| Parering, rullning synlig i båda vyer | 381 ms | 271 ms | 5/8 | 247–394 ms |
| Parering, spelaren kan avsluta draget | 404 ms | 289 ms | 5/8 | 248–395 ms |
| Spelarens avslut till användbar avslutsknapp hos SL | 284 ms | 245 ms | 7/8 | 192–325 ms |
| SL:s avslut till synligt initiativ hos båda och spelarens nästa handling | 309 ms | 261 ms | 6/8 | 207–372 ms |

Från mottaget privat rondbesked till användbar spelarknapp sjönk medianen från 83 till 47 ms. I det enkla fallet använder stridskartan samma kod för figurernas utseende och uppdaterar markeringar, KP och turordning utan att bygga om hela hexnätet. Full omritning gäller exempelvis vid nederlag, ändrat fotavtryck eller pågående effekt. De 134 sparade T10-resultaten stämde med båda vyerna. 132 turavslut, 56 pareringar och inga dubbla handlingar för samma figur, typ och rond.

**Separata felprov**

- Håll tillbaka SL:s HTTP-svar efter serverbeslutet. I tre av tre försök syntes rätt initiativ före svaret. Blockera i stället SL:s privata kopia. Samtliga tre återhämtades via HTTP och hade rätt ångraläge. Det långsammaste av dessa sex rondbyten tog 326 ms.
- Vänta med att lämna spelarens attacksvar till klienten tills den privata pareringen kommit fram. Före rättningen visades rätt KP men nästa turavslut nekades. Ett nyare försvar gör nu att klienten kontrollerar turversionen och spelplanen före nästa klick. Fyra av fyra turavslut accepterades i sista felprovet. Från att det fördröjda svaret släpptes tog det ytterligare 337–453 ms innan knappen fungerade.
- I en mellanversion tog ett vanligt turbyte 4 730 ms, varav 35 ms från SL:s privata besked till reglaget. Ett rondbyte i ett belastat felprov tog 4 266 ms, med 4 194 ms rapporterat av gatewayen på serversidan. Ett första anfall under anslutning saknade också tid för SL:s första visning. En kort normalserie beskriver därmed inte de längsta väntetiderna.

**Återhämtning när bara hjälten slår initiativ**

När en synlig fiende faller och hjälten är ensam om initiativet lyssnar SL även på den befintliga revisionsraden för just den striden, via samma anslutning. Den kan väcka en behörighetskontrollerad läsning av den nya ronden. Den får inte ange ett slag eller ge spelkontroll. Flera ändringar i en transaktion samlas under 48 ms. Den privata kanalen och det normala säkerhetsintervallet fungerar oberoende av detta.

I en ny provstrid tog första rondbytet efter vaktens fall 217 ms. Spärra därefter enbart SL:s privata `kandra-round` i vart fjärde avslut, med båda kanalerna anslutna. Kontrollera varje rond mot initiativloggen, SL:s ångraläge och en användbar knapp hos spelaren. I den första serien tog de tre avsiktliga bortfallen 756–1 145 ms och övriga nio rondbyten 182–281 ms. I den andra serien fick reservvägen läsa nästa kompletta rond direkt. Då tog tre bortfall 855–1 646 ms och övriga nio rondbyten 200–777 ms (6/9 inom 300 ms). I två av tre bortfall sparades en förfrågan, i det tredje hade den ordinarie kontrollen redan börjat. Tidsvinsten av den ändringen är inte säkerställd. Samtliga 27 initiativslag i de 26 rundorna matchade båda vyerna. Båda provstriderna avslutades och tidsproven stängdes av.

## Fas 2 efter #1244, 12 december 2026

DEV-steget `20261212192608_kandra_dev_timed_combat_plans` ändrade `private.kandra_end_turn`, `private.kandra_decide` och `public.kandra_decide_board`. Samtliga tolv historikkontroller stämde. Provfunktionerna återanvänder frågeplaner och mäter delar av serverbeslutet separat. Tiderna i svaret gäller den anropande klienten. De omfattar inte hela resan till den andra skärmen. Behörigheterna är oförändrade.

### Två konton i samma provstrid

SL och spelare i separata Chromium-profiler på en dator mot DEV. Sex rondbyten på #1244, åtta med serverändringen och tio med även klientändringen. Tabellen jämför första och sista serien. Båda vyerna visade samma initiativ i alla 24 byten. Den stillastående spelarens anrop till `kandra_nearby` gick från sex på sex rundor till noll på tio. Anropet förbereds när spelaren närmar sig förflyttningsreglaget.

| Från klick till resultat | Median före | Median efter | Inom 300 ms efter | Max efter |
| --- | ---: | ---: | ---: | ---: |
| Attack synlig hos båda | 281,5 ms | 222,5 ms | 8/10 | 627 ms |
| Parering synlig hos båda | 286 ms | 258 ms | 6/9 | 811 ms |
| Spelarens avslut tills SL kan avsluta vaktens drag | 252 ms | 184,5 ms | 10/10 | 253 ms |
| SL:s avslut tills båda ser initiativ och spelaren kan agera | 228 ms | 216,5 ms | 9/10 | 312 ms |

Vid den långsammaste pareringen tog själva beslutsfunktionen cirka 22 ms. Spelarens webbläsare fick det privata beskedet först efter cirka 798 ms. Den mätningen avgör inte var resten av fördröjningen uppstod. Provstriden avslutades i rond 25 med 50 initiativslag, 48 turavslut och inga dubbla handlingar för samma figur, typ och rond. Tidsprovet är avstängt.

### SL och tre spelare under samtidig inläsning

Använd den [tillfälliga mätkampanjen](../../../docs/testing/ENCOUNTER-LATENCY.md) enbart i DEV. Mät från SL:s begäran till första bildrutan hos den sista av tre spelare. Fyra separata inloggningar på samma dator använde riktiga kanaler och DEV-anrop i den inbäddade stridsvyn. Kartbild och vissa kringdata var testdata. Kör samtidigt `scripts/kandra/runner.cjs` i den ordinarie Kandra-kampanjen för att belasta tjänsten med äventyrsvyn. Den nya begränsningen till tre samtidiga bakgrundsläsningar gäller utvalda paneler och kataloger i Kandras huvudsida. Stridsanrop, sparningar och realtidsbesked passerar direkt.

| Sista spelare, p50 | Före med belastning, 6 försök | Före utan belastning, 6 försök | Efter med belastning, 12 försök | Inom 300 ms efter |
| --- | ---: | ---: | ---: | ---: |
| Förflyttning | 1 043 ms | 210 ms | 182 ms | 12/12 |
| Skademarkering | 493 ms | 196 ms | 163 ms | 12/12 |
| Turmarkering | 190 ms | 172 ms | 187 ms, 11 kompletta | 10/12 |

Längsta förflyttningen tog 5 741 ms i första serien och 272 ms i sista. Längsta skademarkeringen i sista serien tog 237 ms. Ett komplett turbyte tog 578 ms. Vid ytterligare ett saknades två mätvärden och den tredje vyn tog 1 445 ms. Provet kan inte avgöra om turen visades utan mätpunkt. Samtidigheten med andra anrop varierar mellan serierna. Upprepa under uthållig belastning innan en slutsats dras om de längsta stoppen. Skriptets strängare gränser är p50 högst 150 ms, p95 högst 300 ms och p95 för skillnaden mellan spelare högst 100 ms.

Vid ett separat omprov utan samtidig inläsning med `ALEA_PROBE_KIND=turn`, `ALEA_PROBE_COUNT=12` och `ALEA_PROBE_FAST_SIGNALS=1` nådde alla tolv turmarkeringar samtliga tre spelare. P50 var 165 ms och max 188 ms. Skriptets mediankrav missades även här.

### När den direkta tärningssignalen uteblir

Sex vanliga tärningsslag nådde alla tre spelarna direkt, med p50 159 ms och max 187 ms för sista spelaren. Kör sedan `scripts/encounter-latency.mjs` med `ALEA_PROBE_DROP_CUES=1` först utan och sedan med `ALEA_PROBE_FAST_SIGNALS=1`. I båda fallen hämtades alla 18 visningar via behörighetskontrollerad läsning. Med en ny händelserevision och oförändrad spelplan kan läsningen starta direkt om motsvarande slag saknas. Själva revisionsnumret ger inget tärningsresultat. P50 för sista spelaren gick från 1 026 till 509 ms och max från 1 392 till 544 ms. Ingen av de sex återhämtningarna i sista serien klarade 300 ms.

### Uthållighet med tre spelare och samtidig inläsning, 12 december 2026

Spelarprovet följer nu den synliga **TUR**-markeringen på rätt figur över två bildrutor. Det fungerar även om spelplanen uppdateras före den privata signalen. En dold markering, samma figur vid omritning eller två synliga markeringar räknas inte som ett nytt turbyte. Testet granskar också de sparade positionerna och räknar visningar i varje grupp om fyra händelser.

Kör på ett betrott lokalt DEV-bygge med den isolerade fyrakontokampanjen i [testinstruktionen](../../../docs/testing/ENCOUNTER-LATENCY.md). Välj `ALEA_PROBE_CLIENTS=3`, `ALEA_PROBE_COUNT=120`, `SPACING=2000`, `FAULTS=1` och `ALEA_PROBE_FAST_SIGNALS=1` för `node scripts/run-stability.cjs`. Den ordinarie tvåtimmarskörningen behåller sex spelare som standard. Den lokala provkörningen använde samma `stability.mjs` med inloggning via Chromium i fyra separata profiler på en dator. Provet pågick i fyra minuter. SL och spelare öppnade dessutom hela äventyrsvyn två gånger var i separata sessioner i ordinarie Kandra. Skrivbord, stående och liggande mobilformat passerade för båda rollerna.

De tidigare samtidiga kataloganropen begränsas till tre parallella hämtningar av regler, separat från tre läsningar av paneler och kampanjmaterial. Stridshandlingar, behörighetskontroller och skrivningar går direkt. Högsta antalet samtidiga REST-anrop vid inläsning var 35 per klient i jämförelseprovet. I omproven var det 12 och 15 hos SL samt 12 och 12 hos spelaren. Spelarvyerna gjorde sammanlagt 144 anrop till `encounter_sync` på 48 händelser i första provet, sedan 279 på 120 händelser. Belastning, antal händelser och felprov skiljer sig åt.

| Ordinarie händelse | Inom 300 ms | P50 | P95 | Max |
| --- | ---: | ---: | ---: | ---: |
| Tärningsslag | 28/28 | 193 ms | 253 ms | 253 ms |
| Förflyttning | 8/29 | 371 ms | 561 ms | 868 ms |
| Skademarkering | 30/30 | 236 ms | 286 ms | 295 ms |
| Turmarkering | 28/30 | 206 ms | 322 ms | 807 ms |

Mätningen tar den sista av tre spelare för varje händelse. Alla 360 visningar registrerades utan dubbletter. Alla fyra medianer översteg 150 ms. Förflyttning och turmarkering missade även kravet på P95 högst 300 ms. Det långsammaste steget kom direkt efter ett simulerat nätavbrott. Två spelare såg rörelsen efter 182 ms, den tredje hämtade den via reservvägen efter 868 ms. Den rörelsen är med i tabellen.

Tre avsiktliga störningar redovisas separat. Spelaren fick rätt slag efter totalt 1 956 ms vid 1 800 ms nätavbrott och efter 1 486 ms när fliken doldes i 1 300 ms. Vid ett simulerat HTTP-fel 503 under omläsning nådde rörelsen samtliga spelare inom 266 ms. Alla tre fallen klarade kontrollen av sparat läge.

I tjänstens loggar hade de 30 förflyttningsanropen en median på 186 ms i bakomliggande tjänst. Motsvarande värde för 29 registrerade tärningsanrop var 23 ms. Den tiden ingår i användarens väntan. [Databasprovet](../../latency/profile-move.sql) körs separat när inga andra klienter använder mätkampanjen. Det mäter sex steg i en transaktion som rullas tillbaka. Första steget tog 130 ms i en körning, övriga fem 9–20 ms. Position, rörelsepoäng, loggantal, revisionsnummer, aktiv figur och stridens ändringstid var oförändrade efteråt. Skillnaden mellan en ny och en återanvänd session behöver undersökas vidare.

Efter uthållighetsprovet kortades väntan för en ändrad spelplan som kommer före direktbeskedet från 220 till 48 ms. Om direktbeskedet redan har visats behålls den längre samordningen av bakgrundsläsningar. Två separata serier med blockerade privata rörelsebesked gav 809 respektive 942 ms i median till sista spelaren. Även svarstiden från servern varierade. I ett kompletterande lokalt prov fick de tre spelarvyerna därför olika väntetid vid samma förflyttning och bytte inställning efter varje steg. Alla 60 visningar av 20 steg kom via läsning. För varje steg jämfördes medeltiden för spelarna i respektive grupp. Den kortare väntan var snabbare i 20 av 20 par. Medianerna per spelarvy var 850,5 ms med 220 ms väntan och 691,5 ms med 48 ms väntan. Reservvägen klarar ännu inte 300 ms.

### Sen spelplan och felaktigt turbyte

Vid ytterligare 48 händelser på samma sätt som i första serien sjönk antalet anrop från de tre spelarna till `encounter_sync` från 144 till 112 och `encounter_board` från 118 till 109. Toppen vid inläsning var 15 respektive 13 samtidiga REST-anrop för SL och spelare. Alla förväntade händelser nådde fram men tiderna blev sämre i detta prov. P50 och max till sista spelaren blev 251 och 664 ms för slag, 303 och 2 429 ms för rörelse, 243 och 1 202 ms för skademarkeringar samt 234 och 507 ms för turbyte. Under samma mätfönster hade tjänsten toppar på 2 088 ms för förflyttning, 2 298 ms för spelplan och 1 766 ms för synk. Anropen kan överlappa. Jämförelsen bevisar ingen generell tidsvinst.

Vid det tionde turbytet växlade markeringen tre gånger hos två spelare. Den privata markeringen togs bort efter 1 500 ms och visade åter den förra figurens tur tills spelplanen kom fram. Spelarvyn i Kandra behåller nu markeringen tills serverns spelplan tar över. En läsning som redan startat vid turbytet kan inte upphäva ett nyare besked. Ny tur, borttagen figur och byte av rond eller vy avbryter markeringen. Serverns behörighetskontroll är oförändrad.

För att testa detta separat kan `node scripts/run-encounter-latency.cjs` köras med `ALEA_PROBE_SLOW_TURN=1`, `ALEA_PROBE_KIND=turn`, `ALEA_PROBE_PAUSE_MS=4100`, `ALEA_PROBE_FAST_SIGNALS=1` och `ALEA_PROBE_COUNT=4`. Fördröj enbart svaret från `encounter_board` med 2 000 ms i spelarens webbläsare. I första körningen växlade markeringen tre gånger i 9 av 12 observationer. Efter rättningen visades exakt ett byte i alla 12 observationer. Alla svar fördröjdes och slutlig figur stämde i varje vy. Sista spelaren såg markeringen efter 162 ms i median och som mest 180 ms. Även det här provet underkändes på mediankravet 150 ms. Fyraminutersprovet och omprovet med 48 händelser gjordes före denna sista rättning.

### Förflyttning med spelplan i synksvaret, 12 december 2026

Fyra körningar av [planjämförelsen](../../latency/compare-move-plans.sql) gav 41 snabbare steg av 80 med tvingad återanvändning. Varje par kör samma SL-förflyttning från samma ruta och samma budget, med växlande ordning och återställning efter varje försök. En spelare nekades att flytta som SL. Gammal budget och omskick avvisades. Ett godkänt steg gav en händelse och fyra separata meddelanden. Provet gäller en uppvärmd anslutning. Inställningen för frågeplaner i den ordinarie funktionen lämnades orörd.

Med den tidigare klienten gjorde SL 24 steg utan samtidig öppning av äventyrsvyn. Sista spelaren såg rörelsen inom 300 ms i 23 fall. P50 var 170 ms, P95 274 ms och max 409 ms. PostgreSQL använde i snitt 16,7 ms för själva anropet. När ytterligare en webbläsare samtidigt öppnade Kandra nådde 12 av 24 steg målet. P50 var 280 ms, P95 643 ms och max 5 654 ms. För det långsammaste steget uppmättes 5 469 ms i bakomliggande tjänst. Profilläsning, synk och journal hade toppar på 7 459, 5 532 respektive 5 230 ms i samma tidsfönster. Dessa tider överlappar. Det visar en gemensam fördröjning men avgör inte om orsaken är belastning, värdmiljö eller en enskild databasfråga.

#### Vad som ändrats i DEV

[Operatörssteget](sync-board.sql) installerades i DEV `wkiuyklzzroavclnsxna` som `20261212212315_kandra_dev_sync_board`. Kontrollera [historiken](check-history.sql) innan installation. Kör bara en gång på registrerad DEV. Det tillför `public.kandra_sync_board(uuid,bigint,jsonb,uuid,uuid,uuid,text[],jsonb)` med anroparens behörigheter och tom sökväg. De befintliga funktionerna för flytt, synk och spelplan behåller sina definitioner. [Kontrollprovet](../../latency/verify-sync-board.sql) kräver en ledig mätkampanj och rullar tillbaka allt. Det jämför spelarens svar med ordinarie spelplan och provar även dold figur, fel karta, tidigare revision, för lång figurlista och obehörig mottagare.

Kandras spelarvy kan visa ett privat rörelsebesked direkt. För ett redan visat, obrutet steg begär klienten nu synk och spelplan tillsammans. Fristen för att samla samtidiga signaler är 48 ms i stället för 220 ms i den vägen. Servern skickar med spelplanen bara om samma revision fortfarande gäller. Svaret kan användas en gång under den aktuella omläsningen. Ändrat konto, figurlista, ny direktavisering eller påbörjad omläsning gör att den medföljande spelplanen förkastas. Vid saknad funktion används ordinarie synk. Övriga kampanjer, särskilda prov med serversteg och LIVE fortsätter som tidigare.

#### Så mäts vinsten

Använd [ordinarie instruktioner för mätkampanjen](../../../docs/testing/ENCOUNTER-LATENCY.md) och en betrodd lokal DEV-version. Nedanstående kommandorad förutsätter testkonton och lokal server enligt instruktionerna.

```sh
ALEA_PROBE_KIND=move ALEA_PROBE_FAST_SIGNALS=1 ALEA_PROBE_COUNT=24 \
  ALEA_PROBE_PAUSE_MS=1150 ALEA_PROBE_VERIFY_MOVE=1 ALEA_PROBE_COMPARE_MOVE=1 \
  node scripts/run-encounter-latency.cjs
```

Varje spelares vy byter väg efter varje steg. I samma ögonblick får en eller två spelare den tidigare vägen och övriga den nya. Mätningen börjar när SL skickar kommandot. Den första rörelsen mäts efter två bildrutetillfällen. Bekräftelsen mäts separat när klientens figur har samma koordinater och rörelsepoäng som serversvaret och finns på spelplanen. Tiden för första rörelse räknas till sista spelaren. Vid jämförelse av bekräftelser beräknas fördelningen per spelarvy och medelvärdet per väg inom varje steg. Utelämna `ALEA_PROBE_COMPARE_MOVE` för den nya vägen i samtliga vyer. Lägg till `ALEA_PROBE_MOVE_SYNC=0` för att bara mäta den tidigare vägen.

I det parvisa provet gav 24 steg 72 visningar utan dubbelrörelser. I alla 24 stegen bekräftades figurens läge snabbare i genomsnitt med den nya inställningen. Medianen per spelarvy var 805 ms på den tidigare vägen och 417 ms på den nya. P95 var 914 respektive 573 ms. Samtliga 72 lägen och budgetar stämde. Det registrerades 35 kombinerade anrop för 36 tilldelade visningar samt 38 ordinarie synkanrop och 38 separata läsningar av spelplanen totalt. Jämförelsen inkluderar reservvägen. Den mäter förändringen av hela flödet, både den kortare väntan och det samlade svaret. Rörelsen började synas hos sista spelaren efter 191 ms i median, P95 var 274 ms och max 280 ms. Mediankravet på 150 ms kvarstår.

Med 220 ms samordning och den kombinerade läsningen tog 24 steg utan samtidig öppning av äventyrsvyn 177 ms i median och 199 ms vid P95 till första synliga rörelse hos sista spelaren. Vid samtidig inläsning blev motsvarande tider 218 och 604 ms med 720 ms som längst. Alla 72 slutlägen och budgetar stämde under belastning. Därefter kortades samordningen till 48 ms för den kombinerade vägen och ett test av en ändrad vy under pågående anrop lades till.

I sista provet med 48 ms och samtidig inläsning fick alla tre spelarna den nya vägen. För varje steg användes bara ett anrop per spelare för synk och spelplan. Totalt 72 kombinerade anrop, 72 visningar via privat signal, 72 korrekta slutlägen med rätt rörelsepoäng och inga dubbelvisningar. Sista spelaren såg rörelsen inom 300 ms i 14 av 24 fall. P50 var 254 ms, P95 584 ms och max 2 166 ms. Spridningen mellan spelarna hade P95 på 17 ms. För bekräftat läge hos sista spelaren var P50 619 ms, P95 1 801 ms och max 3 082 ms. Förflyttningsanropet tog upp till 1 871 ms i bakomliggande tjänst. Synk, spelarens tur och ljudkatalog hade också toppar på omkring två sekunder i provet.

Prov med olika belastningstillfällen kan inte visa hur mycket av den längsta fördröjningen som försvann tack vare ändringen. De fyra Chromium-profilerna kördes på samma dator mot DEV med lokal kartgrafik. Den extra webbläsaren öppnade Kandra som SL och spelare i följd. Inga nya slutsatser om mobila nät eller de övriga händelsetyperna kan dras från dessa rörelseprov. Tidsmålen är fortfarande öppna.

### Första steget efter återanslutning

I ett blandat prov med 24 händelser och tre spelare kom rörelsen direkt efter ett simulerat nätavbrott på 1 800 ms fram efter 166 och 167 ms hos de två anslutna spelarna. Den som nyss kommit tillbaka såg samma steg efter 1 801 ms genom en omläsning. En direkt omstart av båda anslutningarna gav 2 612 ms i ett omprov. Den varianten togs bort.

I tre riktade prov med test-SL och en spelare var den privata kanalen åter ansluten 3,26–4,07 sekunder efter att nätet kom tillbaka vid direkt omstart. HTTP fungerade tidigare. Kandra i DEV provar nu den ordinarie behörighetskontrollerade synkläsningen en kort stund efter ett observerat nätavbrott om båda kanalerna ännu saknar kontakt. Första kontrollen sker efter 350 ms. Därefter väntar klienten 180 ms efter varje läsning. Högst tolv extra kontroller kan starta inom fem sekunder. En redan påbörjad eller planerad läsning har företräde. Klienten slutar vid fungerande kanal, bytt konto, dold vy, nytt avbrott eller avslutad strid. Inga spelhandlingar skickas igen.

För att upprepa den riktade kontrollen, anslut SL och en spelare till [den tillfälliga mätkampanjen](../../../docs/testing/ENCOUNTER-LATENCY.md), bryt nätet för spelaren i 1 800 ms och stäng spelarens WebSocket-anslutningar i provklienten. Efter återställt nät, vänta 2 800 ms, läs figurens utgångsläge och låt SL gå ett steg. Mät från skickad förflyttning till spelarens första rörelse. Vid direkt omstart blev tiderna 1 220, 505 och 521 ms. Med den tillfälliga läsningen blev de 196, 398 och 537 ms. Det första av de tre stegen fick ett privat besked. De två andra hämtades genom läsning. Serierna är korta och kan inte användas som garanti för svarstid. Kontrollera även det blandade provet med `FAULTS=1`, `ALEA_PROBE_FAST_SIGNALS=1`, `ALEA_PROBE_COUNT=24` och `SPACING=2000`.

### Kandra den 12 december 2026 – inläsning och sen positionsbekräftelse

I DEV-projektet `wkiuyklzzroavclnsxna` finns [regelhämtningen](login-rules.sql) redan installerad som `20261212215743_kandra_dev_login_rules`. Kör inte installationen igen. [Kontrollen av historiken](check-history.sql) gav 14 träffar av 14. [Provet med rollback](../../latency/verify-login-rules.sql) jämför alla 16 kataloger inklusive ordning och filter med SL:s och spelarens ordinarie läsningar. Det kontrollerar även att en utomstående inte får något svar med regeldatan.

Sätt `ALEA_PROBE_STARTUP=1` i Kandra-provet för att kontrollera att huvudsidan läser reglerna en gång och att den verifierade stridsramen lämnar bakgrundsläsningar till huvudsidan. Före ändringen räknade klientprovet 205 REST-anrop för SL och 177 för spelaren. Med ändringen och samtidiga rörelser räknades 169 respektive 141. Antalet öppnade realtidsanslutningar gick från 15 och 16 till 9 och 10. Antalet anrop varierar med provtiden.

Förflyttningsproven kördes med en SL och tre spelarklienter på samma dator mot den isolerade DEV-kampanjen. Tabellen gäller den återfunna arbetskopian med ändrad inläsning, innan väntetiden vid en redan schemalagd läsning kortades. Sista spelare avser den som sist började visa steget.

| Extra inläsning | Steg inom 300 ms | Median | P95 | Max | P95 mellan spelare | Sparad position hos alla inom provfristen |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SL och spelare i följd | 20/24 | 185 ms | 3 780 ms | 4 553 ms | 17 ms | 23/24 |
| Ingen | 20/24 | 176 ms | 390 ms | 1 987 ms | 17 ms | 24/24 |

Alla 72 visningar per serie kom exakt en gång. För steg 17 i första serien (tidigare loggindex 16) började `move_adventure_combatant` 22:02:16,362 UTC. DEV:s edge-logg visar 4 994 ms i `response.origin_time` och HTTP 200. Tre `encounter_sync` började 22:02:19,973–19,978 och tog 7 699, 8 480 och 7 738 ms med HTTP 200. De beräknade svarstiderna ligger efter testets väntan på 5 500 ms som började efter förflyttningssvaret och bildkontrollen. Loggen visar inte vilka positioner som till slut ritades. I kontrollserien tog det långsammaste förflyttningsanropet 2 060 ms. Det går inte att avgöra vilken del av tjänsten som orsakade topparna.

Vid omtag med `ALEA_PROBE_VERIFY_MOVE=1`, `ALEA_PROBE_KIND=move`, `ALEA_PROBE_FAST_SIGNALS=1` och `ALEA_PROBE_COUNT=24` loggas långsamma steg och missade bekräftelser med stegnummer från ett, UTC-tid, anropstid och tider per klient. Sätt `ALEA_PROBE_TRACE=1` för samtliga steg. Ett missat kvitto underkänner fortfarande provet. Innan nästa steg observerar provet samma figur i högst fem sekunder till utan nya nätanrop. `late` anger tiden från utskick i ms eller null om positionen fortfarande saknas. Övriga klienter behåller sin ursprungliga mätning. Jämför tiderna med serverloggen. En sen observation kan påverka belastningen under efterföljande steg.

### Fördröjningar vid kartbyte och inloggning den 12 december 2026

Klientbygge `c335153a`. Samtliga klockslag nedan är UTC. Den extra spelaren tittade på ordinarie Kandra som spelare. SL skickade rörelser enbart i den isolerade mätkampanjen. Tiderna kommer från Chromium på samma dator, DEV:s edge-logg och stickprov i PostgreSQL. Ingen jämförelse med LIVE har gjorts.

#### Första besöket och återbesök

Start 22:54. Efter fem steg startade en extra klient. Samma magiker loggade in en gång och växlade tre gånger från Barrikadgatan till Katakomberna. Vi mätte från kartval till första synliga stridsfigur. För varje steg mätte vi tiden från SL:s utskick tills alla tre spelare såg rörelsen. Vid varje kartbyte tog klienten bort stridsramen. Paus och återupptagning av en befintlig ram ingår inte.

| Besök | Till synlig figur | REST-anrop fram till figur | Längsta tid till sista spelaren för steg skickade under öppningen |
|---|---:|---:|---:|
| Första | 3 727 ms | 28 | 192 ms |
| Andra | 3 565 ms | 27 | 177 ms |
| Tredje | 4 066 ms | 26 | 330 ms |

Vid andra besöket började läsningen av områden efter 32 ms. Tjänsten kontrollerade kartåtkomst efter 294 ms, läste rasterplan efter 608 ms och hämtade bilden efter 962 ms. Speldata efter cirka 1 340 ms följdes av ramens profilläsning efter 2 112 ms, synk efter 2 433 ms och spelarens filtrerade spelbräde efter 2 753 ms. Startkostnaden upprepas. De enskilda anropen tog vanligen bråkdelar av en sekund. Undvik att visa en gammal bild vid ändrad sikt eller behörighet.

Alla 64 steg gav exakt en visning per klient, 192 totalt. Median 174 ms, P95 274 ms, max 330 ms, 62 av 64 inom 300 ms. Samtliga sparade positioner bekräftades. Medianen för det senare kvittot var 434 ms. Inget annat webbursprung med angiven referent än de två lokala portarna observerades i det granskade intervallet 22:54:27–22:55:48. Medianmålet 150 ms uppnåddes inte.

#### Stopp före stridsvyn

I ett avbrutet prov med två extra spelare hade DEV dessutom trafik från en annan webbläsare. Databasens och klienternas klockor jämfördes via UTC. Tiderna är observationer och inte en kontrollerad isolering av en ensam orsak.

| Tid | Händelse |
|---|---|
| 22:58:22,782 | En annan klient hämtade `hermes_alea_assets` efter sitt regelbibliotek. |
| 22:58:22,947–22,952 | Sex olika POST för signering i `hermes-alea-display/trophy/`. Tre tog 11,16–21,49 sekunder. Mappen används för flera typer av grafik. |
| 22:58:23,045 | Steg 8 tog 852 ms till sista spelaren. En bekräftelse saknades vid tidsgränsen men kom efter 6 672 ms. |
| 22:58:25,834–25,835 | De två extra testspelarna skickade sina inloggningar. |
| 22:58:43,328 | Steg 9 tog 3 909 ms för SL:s anrop. DEV registrerade 3 886 ms hos tjänsten. Spelarna såg rörelsen efter 4 001, 4 001 och 4 023 ms. Alla tre bekräftade positionen inom 6 412 ms från utskick. |
| 22:58:46,649–46,653 | Rollpersonerna var inlästa. |
| 22:58:50,175 | Steg 10 tog 2 904 ms till sista spelaren och alla tre bekräftelser saknades även efter den extra observationen på fem sekunder. |
| 22:59:04,904–05,826 | Först nu valde de extra spelarna stridskartan. Inga fler rörelsemätningar att jämföra med. Första kartvalet tog 38,50–39,01 sekunder och andra 3,88–3,97 sekunder. Dubbelprovet avbröts. |

I första samplingen hade 232 av 506 observationer av aktiva frågor äldre än 65 ms att göra med Storage. Samma fråga kan ingå i flera observationer. Även registrering av realtidsprenumerationer och synk tog flera sekunder. I andra samplingen fanns 2 023 av 2 056 observationer utan registrerad väntetyp. En kontroll med 130 ms planerad vila fick ett mellanrum på 1 437 ms. Det talar för bred resursbrist. Vi har inga samtidiga CPU-mätvärden eller belägg för att en viss kvot eller ett långvarigt databaslås utlöste fördröjningen. En egen statistikfråga från felsökningen tillkom 22:58:49 och låg kvar länge. Den kan ha bidragit till senare belastning.

#### Ändring och nästa verifiering

Inloggningen i DEV begränsar signering till de publicerade bilder som förekommer i den inlästa katalogen. Varje signering väntar på föregående svar. Kartobjekt och redigering kan fortfarande begära den fullständiga bildlistan. Behörigheter och databas är oförändrade. I ett lokalt test med sex synliga poster var bara en refererad och det skickades ett signeringsanrop. De faktiska sex bildnycklarna i händelsen är inte identifierade som samma testurval.

[Operatörsprovet](../../../scripts/kandra/entry-probe.cjs) gäller en extra spelare med samma betrodda lokala DEV-bygge på port 4173 och 4175. Använd bara den isolerade kampanjen enligt [provprotokollet](../../../docs/testing/ENCOUNTER-LATENCY.md), separat från andra Kandra-jobb. Den incheckade versionen saknar parläget och stoppar vid fördröjda steg eller kvitton. Ingen ny belastningskörning gjordes efter ändringen. Nästa jämförelse behöver även oberoende mätning av processortid och samtidiga lagringsanrop. Avbryt om andra aktiva användare riskerar att påverkas.
