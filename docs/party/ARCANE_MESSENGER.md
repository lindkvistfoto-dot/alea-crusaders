# ARCANE MESSENGER V1.0

## Inventering och implementation

Utgångspunkten är Party Panel V1.2 på development. Panelen hade en mobil låda med tre lägen, en personpanel på datorn, fyra rollpersonsflikar, en meddelandeflik, ett närvaroflöde och HERMES-grafik för kuvert och räknare. I panelprovet levde breven i minnet. Inventeringen av Supabase DEV hittade ingen beständig privat meddelandehistorik att migrera.

Samma panel och personvy visar nu alla tre samtalstyper. Kontots UUID identifierar deltagaren. Aktuell rollperson ger namn och porträtt. På mobil ligger porträtten kvar till vänster om den öppna konversationen. På datorn går det att byta mottagare från porträttkolumnen medan personpanelen är öppen.

| Konversation | Deltagare och innehåll |
| --- | --- |
| DM | Ett beständigt rum per kampanj och sorterat kontopar. Båda kan skriva. |
| GROUP | Ett rum per kampanj. Nuvarande medlemmar kan läsa historiken. Varje mottagare vid sändning får ett eget kvitto. |
| SYSTEM | Ett skrivskyddat rum per kampanj och mottagarkonto. En betrodd serverhändelse kan välja en mottagarlista eller hela kampanjen. |

## Databas och realtid

Migrationen `20261128134311_arcane_messenger.sql` finns i DEV med projektref `wkiuyklzzroavclnsxna`. Den tillför fyra RLS-skyddade tabeller för konversationer, meddelanden, mottagarkvitton och personliga revisionsnummer. Ett index på konversation och sekvens används för historik, och partiella index avgränsar oläst och ännu ej levererad post.

Sändaren härleds från den autentiserade sessionen. Sekvensnummer tilldelas under lås på konversationen. Ett klientgenererat begärans-ID återanvänds vid nytt försök. Den befintliga realtidssocketen har en extra prenumeration på kontots revisionsnummer. Vid anslutning, återanslutning och revision synkas inkorgen. Text och händelsemetadata hämtas via samma RLS-skyddade läsväg som historiken.

En mottagarklient kvitterar leverans när den tagit emot meddelandets innehåll. För läsning krävs en aktiv konversation i en synlig app och ett synligt brev i historikens visningsyta. Historiken laddas i sidor om 35 brev. Fönstret börjar vid första olästa eller senaste brevet och låter läsaren fortsätta från sin plats när nya brev kommer.

## Utmärkelsepiloten

Insättning i `honor_grants` för kategorin `award` anropar `private.messenger_notify`. Mottagaren hämtas från rollpersonens ägare och kampanj. Brevet visar utmärkelsens namn, kategori och beskrivning. Den tillåtna destinationen `trophy-room` öppnar det befintliga Troférummet. Nyckeln konversation, händelsetyp och händelsereferens gör en upprepad händelse idempotent.

## Verifiering

| Prov | Utfall |
| --- | --- |
| Riktiga HTTPS-anrop i DEV med två spelare, en SL och ett konto i separat kampanj | Spelare och SL kunde skriva till varandra. SL och det andra kampanjkontot fick tom historik för spelarnas privata brev. Direktskrivning, ändring av andras kvitton och åtkomst till systemfunktionen nekades. |
| Samtidig sändning och kvitton | Sex samtidiga försök med samma ID gav ett brev. Lagring, leverans och läsning verifierades var för sig. Gruppens kvitton skiljde sig åt per mottagare. |
| Två webbläsare och nätavbrott | Ett brev mottogs utan omladdning. För en frånkopplad mottagare förblev det lagrat tills mottagaren återanslöt. Det lästes först vid öppning. En SL-klient med ofiltrerad prenumeration på revisionstabellen fick enbart egna revisioner. |
| Verklig utmärkelse i avskild DEV-kampanj | SL tilldelade en utmärkelse via ordinarie API. Spelarens personliga systemhistorik innehöll utmärkelsen och dess länk, och spelaren kvitterade brevet. Ny inloggning behöll historiken. |
| Riktade systembrev | Två utvalda konton fick varsitt brev. Utskick till hela kampanjen nådde tre konton. Kontot i annan kampanj fick inget av breven. |
| Historik och rollpersonsbyte | SQL-prov bekräftade stabil ordning, olästa luckor och bevarad historik vid ägarbyte för en rollperson. Webbläsarprov med 140 brev kontrollerade första olästa, äldre sidor, bibehållen scrollposition, återförsök och att märkt text visas bokstavligt. |
| Mobil och desktop | Chromium med 360 × 740, 390 × 844 och 844 × 390 samt desktop. Mobilens tre lägen, svep, 3 px ram, oberoende scrollning och skrivfält vid minskad viewport provades. Den fasta ljudkontrollen ligger under skrivfältet i FULL. |
| Kartregression | Det etablerade provet för utforsknings- och stridspaneler genomfördes på desktop och mobil med simulerad strid. Kartans geometri och kamera kontrollerades vid utdragning. |
| Databasprestanda | Med 5 000 temporära brev i DEV mättes i snitt 4,7 ms för en historiksida och 36,1 ms för inkorgsöversikten över tio körningar. Mätningen avser databastid. Provtransaktionen återställdes. |

`tests/arcane-messenger.test.mjs` kör migrationen med PostgreSQL-roller i PGlite. `scripts/messenger-dev-api.mjs` verifierar HTTP-gränsen mot DEV med en isolerad testkampanj. Den använder en lokal testfil med fyra syntetiska konton, två kampanjer, en rollperson och en oanvänd utmärkelse. `scripts/messenger-history-acceptance.cjs` ingår i webbläsarprovet för panelen.

## HERMES och provgränser

Gruppens cirkulära porträtt använder det publicerade motivet `ARCANE_GALLERY_ICON_GROUP` (85 × 83). Systemporträttet använder `ARCANE_PARTY_PANEL_COMPASS` (139 × 116). Båda monteras i panelens befintliga antikbronsram. Kuvertet använder `ARCANE_PARTY_ENVELOPE` (109 × 76). Alla tre webbderivat hämtades från HERMES i DEV och hade uppmätta alfavärden från 0 till 255. Inga nya original krävdes.

Tangentbordsprovet använde en reducerad mobil viewport i Chromium. Fysiska Android- och iOS-tangentbord samt bildfrekvens på fysisk spelhårdvara återstår att verifiera.
