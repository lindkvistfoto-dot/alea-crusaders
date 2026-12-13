# Atomisk KP: lokal webbläsarfixture

Granskningsverktyg, inte för delad DEV/LIVE eller riktig kampanj. Staplas på #1125. Testvägen kräver exakt loopback `http://127.0.0.1:4194`, den uttryckliga sökparametern `atomic-kp-fixture=1` och det exakta serverutfärdade värdet för just aktuell strid. Null bevarar det äldre flödet; fel, oväntad form eller byte av strid stoppar före skrivning. Capability skapas bara i den disponibla SQL-fixturen, inte som en migration eller delad tjänst.

Kör från en disponibel klon med projektets beroenden och Playwright:
1. `ALEA_BUILD_ENV=development npm run build`
2. `python -m http.server 4194 --bind 127.0.0.1 --directory dist`. Ändra inte resultatet.
3. `CHROMIUM_PATH=/path/to/chromium node scripts/atomic-kp-disposable-ui.mjs`

SL använder appens riktiga knapp för att avstå parering och appens renderade HELA-resultat med inmatat värde; HELA-kastet förbereds i fixturen. En separat skrivskyddad spelarkontext läser samma tillstånd efter omladdning. Inga delade databaser eller inloggningar behövs. Utanför scope: riktiga inloggningar, casting från första steget, distans/vapen utan försvarsreaktion, effekter som ändrar KP, bred gammal/ny klientkompatibilitet, Ångra, verklig realtime och release till LIVE. Andra funktioner i lokalt vald pilot är inte en del av provet.

Andra vyer får inga extra nätverksanrop. De atomiska teståtgärderna kostar ett capability-anrop och ett commit-anrop + högst ett identiskt återförsök.

På aktuell DEV-bas: förlorat första respektive båda skrivsvaren provas för både skada och HELA. Efter två tappade svar läses striden om; endast exakt samma åtgärds kvitto räknas som bekräftelse. Sköldens separata reaktionsplats, engångsanvändning, tålighet och kontroll mot den förberedda besvärjelsens ID provas i SQL. Inloggad Kandra-acceptans och annan KP-skrivning är fortsatt inte aktiverade.
