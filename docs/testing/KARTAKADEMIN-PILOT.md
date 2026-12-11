# Bystrid från en plats i DEV

**Beslut 11 december 2026 — avvakta DEV-merge.** Två strider och två rapporter fungerade på samma karta. Ett separat omprov gick till en tredje rapport. Ett turbyte misslyckades när databasen slutade svara i tid. Omprovet beskrivs nedan. Behåll den gamla vägen tills också platsval och spelbar terräng är granskade.

## Vad SL gör

1. **Platser → Kartor** äger länken. Välj en befintlig karta eller öppna en redan kopplad. Samma karta får ha flera ingångar.
2. **Kartakademin → Figurer och ingångar** äger grunduppställningen. Ange skala, hinder, sikt, ljus och unika exemplar. Välj Granska planerad synlighet före delning och Förhandsvisa som spelare efter delning. Rätta fälten som markeras. Spara utkast, kontrollera mot tidigare spel och aktivera separat.
3. **Äventyrsvyn → SL Control Board** äger spelmötet. Öppna grunden privat, välj **Dela och gör aktuell**, **Samla spelarna**, kontrollera kvittensen och välj **Play**. På en spelad karta används sparade individer och positioner. Ändra aldrig starthex för att styra en pågående strid.
4. Välj **Utforskning** för att pausa eller avsluta. Efter paus återupptar **Strid** samma instans. Efter avslut går det att öppna rapporten på nytt i **Gemensamma avslut**. Endast ny Play skapar nästa strid.

## Underlag och avvikelser

Jämförelsen utgår från genomförandeplanen för Platser och Kartakademin den 9 december och DEV-grenen vid `7987ccbf`. Prov i en separat DEV-kampanj med egna konton, testfigurer, bildsökväg och möte. Förprovet använde två Kandra-profiler. Två Chromium-profiler med riktiga DEV-inloggningar spelade sedan på det lokalt byggda DEV-gränssnittet med DEV:s ordinarie databas, åtkomstkontroll och regler. Ingen publicering till delad klient, ingen ny migration. Inga inloggningsuppgifter i koden.

| Kontroll | Källa i DEV | Isolerad kopia och spelkonsekvens |
| --- | --- | --- |
| Karta | Bystrid Skelett och Bystrid Skelett – spelprov har samma bildinnehåll. Den äldre scenen har tomma kart- och platsfält. Spelprovskartan saknade platsytor. | Egen förlustfritt omkodad WebP, noll olika bildpunkter i jämförelsen. Oförändrat utsnitt, 1 254 × 1 254 px, 15 × 15 m, 83,6 px/m, spets upp, origo (0, 0), radsteg 1,5 m. |
| Plats | Ingen entydig koppling att ärva. 16 i undersökt DEV-material är Jägarens hydda. | 09 Nordöstra husen valdes för testet. Hela ytan fick en utforskad rektangel. Det bevisar återkomst till en känd yta. Nya upptäckter och rätt permanent plats behöver provas separat. |
| Hinder och sikt | 45 spärrade hexar för rörelse och sikt. Befintlig målad mask, ingen extra vektorgeometri. | Alla 45 behölls. 16 ligger delvis eller helt utanför spelbara helhexar. Av de 29 övriga har 11 fri mittpunkt i masken. Omvänt spärrar masken 10 hela hexars mittpunkter som saknar gammal spärr. Att ta bort endera underlaget ändrar möjliga vägar. Mittpunkter bevisar inte fri passage över en kant. |
| Ljus, dörrar och objekt | Utomhus, målad sikt, mörker 0,7. Inga ljuskällor, dörrar eller objekt. | Samma inställningar. Inget prov av ljus från en dold ljusbärare eller dörrändring. |
| Figurer | Astrid (−1, 6), Lyra (−2, 8), Evalin (0, 7). Fyra vakter (5, 1), (5, 2), (6, 4), (4, 4). Vakt 1 hade redan spelats till (2, 4) i källan. | Nattvind, Mira Glöd och Signe Portvakt fick motsvarande RP-hexar. Fyra egna individer ur samma kopierade mall. Vakt 4 dold för provet. Förstagångsprov från grund, ingen kopiering av tidigare spel. SL flyttade vakt 1 till (1, 4) före öppning. |

## Acceptans

| Prov | Utfall | Observation |
| --- | --- | --- |
| Start utan scen | Godkänt | Noll kopplade scener, ingen scen i publicerad grund eller någon strid, inga direkta scenanrop i profilerna. Separat PGlite-prov tog bort scentabellerna före öppning och två strider. |
| Privata förberedelser och samling | Godkänt | Första öppningen lämnade aktuell karta tom tills SL delade. Första samlingen saknade mötesdeltagare. Efter rättning av testmötets deltagarlista kvitterade 1 av 1 spelare. |
| Synlighet och instanser | Godkänt | SL såg sju figurer, spelaren sex. Inga träffar på den dolda vaktens namn eller privat kontrolltext i uppfångade spelarsvar, initiativ, synlig logg eller rapport. Ingen dynamisk ljuskälla att pröva. |
| Felaktig start, ingång och stor figur | Godkänt | Isolerade prov med verklig fotavtrycksgeometri och serverkontroll. Kollision på yttre hex, blockerad passage, saknat fält, för få ingångar och dubbla exemplar. Chromium 412 och 1 440 px, rätta via Visa figur. Ingen extra stor figur sattes in i Bystrid. |
| Rörelse, spelarattack och behörighet | Godkänt | Nattvind (−1, 6) → (0, 5). Slag 14 mot spelets FV 4 missade. Spelaren avslutade, båda såg Signe på tur. Försök att styra Mira på hennes tur nekades med HTTP 403. |
| Skada och försvar | Godkänt | Första striden gav slag 7 mot FV 8 och 7 − 2 = 5 skada. Nattvind hade redan använt handlingen. I nästa strid valde ägaren parering, slog 16 mot FV 4 och förlorade 7 KP. Båda såg 0 KP. |
| Klickyta i försvar | Godkänt | Kameralisten täckte först knappens mitt. Efter rättningen fungerade klick mitt på knappen i Chromium och ett vanligt klick i tvåkontoprovet. Se omprov nedan. |
| Omladdning, nätavbrott och paus | Godkänt | Spelaren laddade om med 7 KP. Vid 4,62 s avsiktligt avbrott bytte SL tur. Båda visade Mira vid kontroll 8,5 s efter återkomst. Ingen dubbel attack. SL sparade utkast (5, 1) under paus. Samma strid återupptogs med vakten på (1, 4) och Nattvind på (0, 5). |
| Dubbelstart och senare Play | Godkänt | Dubbelklick gav ett startanrop. Upprepade serveranrop i databasprovet gav samma ID även vid paus. Nästa riktiga strid fick nytt ID med 7 KP, slutpositioner och bevarad historik. |
| Rapport och återgång | Godkänt | Båda öppnade rapporterna vid avslut och såg dem sedan i historiken. Första rapporten visade två ronder, tre anfall och 5 KP skada. Andra visade ett anfall, en parering och 7 KP skada. Dold vakt saknades. Samma Bystrid efter avslut. Två avslutade instanser med varsin rapport. |
| Stabilitet vid normal anslutning | Underkänt | HTTP 500, SQLSTATE 57014 vid läsning av spelarens kartkonfiguration och senare bl.a. spelarens tur och stridsinstansen. Turbyte i rond två avbröts. Efter återhämtning kontrollerades serverläget före nytt försök. |
| Ändrad dörr, ny upptäckt och rörlig dold ljusbärare i tvåkontoprovet | Ej provat | Behöver egen kontrollerad testuppställning och slutprov. Inga sådana resultat härleds ur en oförändrad karta. |

**Tid.** Ett prov från klick på Lås förflyttning till första positionsändringen över 3 px gav 1 623 ms för spelaren och 2 224 ms för SL. Samtidig skärminspelning, regelhantering, nät, synk och rendering ingår. Ingen slutsats om ren nätfördröjning, p95 eller separat tid till skademarkör. Inspelningen i leveransen har kortats och är inte ett tidmätningsunderlag.

## Omprov och kompletterande kontroller

En ny fristående DEV-kampanj med samma utsnitt, mask och sju startfigurer användes för omprov. Använd profiler som bara är med i rätt testkampanj. Ordinarie klientval kan annars öppna den första kampanjen. Parametern för att välja Kandra gäller just Kandra.

- Ett nytt klickprov gav 1 258 ms till rörelse på spelarskärmen och 1 864 ms hos SL. Båda såg (0, 5). Spelaren slog 7 mot FV 4, missade och avslutade sin tur. Båda fick Mira på tur efter ett nätavbrott och efter omladdning. Försök att avsluta Miras tur som annan ägare nekades med 403. SL pausade och återupptog samma strid.
- SL:s utkast gick att granska privat. Knappen för spelarens förhandsvy fick först 403 på en odelad karta. Servern lämnar inga spelar-ID:n innan kartan är delad. SL har därför en privat, neutral hexvy av startfigurer markerade för visning. Efter delning hämtas både spelarbild och tillåtna ID:n från servern. DEV-provet visade samma sex markerade individer med och utan kartbild. Vakt 4 saknades i båda. Chromium-proven på båda bredderna testar att förhandsvisning före delning varken hämtar kartbild, tar med dold figur eller sparar utkastet.
- Under omprovets tredje rond slog vakt 1 åtta mot FV 8. Spelaren kunde klicka mitt på försvarsknappen och slog nio mot FV 4. Båda såg 4 KP skada och 8 KP kvar. Rapporten visade tre anfall och en parering. Båda hittade rapporten i historiken och återkom till samma karta. Övergången från sista turen i andra ronden till första turen i tredje tog cirka 18 s inklusive initiativ, animation och testets väntetid. Det är ingen ren nätmätning.
- Hela stridskedjan kördes mot DEV med de korrigerade försvarskontrollerna. Den sista ändringen i privat förhandsvisning provades separat. Provet omfattar en lokal klient och riktiga DEV-tjänster. Ingen gemensam DEV-publicering gjordes.
- I en isolerad PostgreSQL 17-kopia med hela migrationskedjan bevarades en ny upptäckt efter avslut och rapport. Sparande under aktiv respektive pausad strid behöll positionerna. Servern nekade aktivering under paus. Ett privat statiskt ljus uteblev i spelarprojektionen medan ett publikt ljus syntes. Båda uteblev på okänd mark. Utomhus är effektivt grundmörker noll.
- I den helt utforskade rektangeln tog lokal läsning av den klippta masken cirka 1,09 s för 865 425 punkter. Resultatet var identiskt med källans 2 297 intervall. Detta motiverar ett separat försök med förenklad beräkning för helt kända kartor utan skymmande geometri. Det fastställer ingen generell orsak till tidsgränserna i DEV.

## Återanvänd provet

Kör samma prov i nästa isolerade kampanj. Läs [SL-flödet](PLACE_MAPS.md). Använd följande lokala kontroller och kör SQL-frågan med läsbehörighet före ändring, efter paus och efter båda avsluten. Den visar även privata positioner och hör aldrig hemma i spelarklienten.

```sh
npx vitest run tests/place-map-setups.test.mjs tests/place-preflight.test.mjs
ALEA_BUILD_ENV=development npm run build
# Servera dist lokalt på 127.0.0.1:5187 för Chromium-provet.
node scripts/place-map-browser.cjs http://127.0.0.1:5187
psql -v campaign_id="$TEST_CAMPAIGN" -v map_id="$TEST_MAP" -f scripts/acceptance/place-map-audit.sql
```

- **Scenberoenden.** Redigerarens läsning och sparande listar möjliga äldre scener. Den uttryckliga importen använder scenens figurer, terräng och kontrollsumma. Aktiveringsskydd och äldre kartor använder fortfarande scenflödet. Grundens öppning, stridsstart och återkomst behöver ingen scen. Spelade figurer, hälsa och historik ska alltid ha företräde.
- **Nästa karta.** Bekräfta rätt plats och granska avvikande hinder före aktivering. Att ersätta alla hinder med enbart masken eller enbart hexarna ger olika fel. Behåll båda med manuell avstämning, och bygg nästa jämförelse som ett läsbart lager i befintlig redigerare. Prova en dörr, en oupptäckt yta, en dold ljusbärare och en stor figur. Registrera RP som mötesdeltagare före samling.
- **Stabilitet.** Mät serverkö, databasfråga, överföring och första bildruta separat. Längre klienttimeout löser inte ett avbrutet databasjobb. Undersök först siktberäkningen mot en helt utforskad rektangel och samtidig turhämtning i en isolerad databas. Kräv identisk spelarprojektion innan en eventuell optimering tas vidare. Ingen delad migration ingår.
- **Återgång.** Stäng förhandsvisningen och använd ordinarie DEV. Lämna pilotkampanjen, omprovet, rapporterna och testkontona orörda. En extra orefererad bildkopia ligger i samma isolerade testutrymme. Använd inte Avaktivera på spelad karta. Före första besök kan en oanvänd grund avaktiveras. Ingen datarensning eller nedgradering krävs.
