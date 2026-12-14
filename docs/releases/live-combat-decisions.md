# LIVE – färre anrop vid närstrid och rondbyte

Urval från DEV #1276 och #1279 på main `1ffecebf767cb6738298273ff3974436d1427527` efter #1304. Omfattningen är SL:s inbäddade äventyrsstrid. Spelarnas vanliga serverstyrda turer i #1300 är oförändrade. Anfall och försvar kräver fortfarande SL-vyn.

## Vad som sparas

- Vid en parerbar närstridsträff sparas anfall, logg och eventuell ERF tillsammans. Vid misslyckad parering sparas beslut, skada, KP och logg i en transaktion efter skadeslaget. De två tidigare skrivningarna för själva pareringen är kvar. Ändrade KP, en gammal tur och dubbla beslut avvisas. Den befintliga ERF-motorn avgör om viloperioden spärrar en ny tilldelning.
- Vid en ny rond sparas turens slut som tidigare. Därefter återställs förflyttning och ronden byts i ett anrop. Striden läses om innan initiativ, placering i turordningen och logg sparas i nästa anrop. En figur utan kartposition ingår inte. Efter avbrott kan SL fortsätta ett väntande initiativ utan att åter avsluta föregående tur.
- Klienten använder tidigare skrivväg bara när den första funktionen bekräftat saknas i API-schemat. Vid timeout eller oklart kvitto sker ingen automatisk upprepning av beslutet.

## Installation och verifiering

1. Kontrollera PR, grön CI, godkännande av produktionsändringen och torrkörning mot LIVE `wbmosmkirsitkonejzpg`. Från version `20261214115747` ska endast [20261214122538_live_combat_decisions.sql](../../supabase/migrations/20261214122538_live_combat_decisions.sql) tillkomma. SHA-256 är `f0a6a3cad05064921e1eff47506ca8f179b923cd92413caa2a66909d67ca87cb`.
2. Kör SQL-blocket i en transaktion. Tre nya funktioner i public använder anroparens behörigheter, tom sökväg och befintliga radregler. Endast inloggade klienter får köra dem. `melee_decision` och `round_transition` kontrollerar SL eller administratör. `combat_erf` delegerar till `award_character_erf` med dess befintliga behörigheter. Installationen ändrar inga kampanjrader, tabeller, utlösare eller åtkomstpolicyer.
3. Verifiera funktionernas källkod, behörigheter, migrationshistorik och oförändrade speldata. Merga efter verifiering. Kontrollera publicerad commit och ladda om öppna flikar. Vid avvikelse innan merge lämnas befintlig klient kvar. Efter publicering kan klienten återställas separat. Låt funktionerna finnas kvar för öppna flikar och ta vid behov bort dem senare genom en granskad migrering. Kontrollera väntande initiativ och sparade slag före en ny handling.

## Lokala prov

Kör Vitest, bygg med `ALEA_BUILD_ENV=live npm run build` och kör `scripts/combat-feedback-replay.py` med lokal Chromium. `tests/live-round-transition.test.js` jämför samma sju deltagare med fasta slag i isolerad PostgreSQL, inklusive återupptaget initiativ, behörigheter och ogiltiga värden. Den provar även en misslyckad parering med befintliga KP- och PSY-utlösare. `tests/live-melee-decision.test.js` provar bland annat återställning om loggen inte kan sparas.

Rondbytet gick från 18 till 3 skrivande anrop med samma logg, initiativ och rörelse. Läsningar, aktiva effekter och ångrasparningar ingick inte i den jämförelsen. I webbläsarprovet gick en misslyckad parering från 6 till 3 skrivningar totalt, varav 4 till 1 efter skadeslaget. Provet har simulerad nätverkstrafik. Tid till sista spelarskärmen behöver mätas vid gemensamt spel.
