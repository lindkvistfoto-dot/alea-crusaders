# PROMETHEUS 05 – Astrid i äventyrsvyn

Det här är ett avgränsat DEV-prov av kartanimeringen. Den ordinarie inbäddade striden aktiverar provet på grenen när miljön är development. Snabbspåren för isolerade mätningar lämnas utanför. Inga nya tabeller, anrop till Supabase, spelregler eller turspärrar tillkommer.

## Händelsekedja

1. Efter ordinarie läsning av striden och omritning anropar `features/combat/runtime.js` funktionen `confirmed`. Vanliga omritningar kan bara återansluta ett pågående klipp. Första läsningen i en runda eller efter byte av användare sätter utgångsläget.
2. `features/map/prometheus/events.js` granskar den synliga attackraden, aktuell aktör, kampanj, strid, runda, mål och resolution. En attack kan redan ha status `resolved` medan den väntar på parering. Om det finns en reaktionsreferens måste den stämma med den synliga pareringsraden. Ofullständiga eller motstridiga slutbesked spelas inte. Ingen slutsats dras av enbart ändrade KP.
3. Provet omfattar Astrid Eldhjärta med Dödsbringaren och rundsköld och en angränsande skelettvakt. Båda ska vara synliga, markbundna och uppta varsin hex. Rigg och rörelse roteras tillsammans i sex riktningar. Astrids hand hämtas från utrustningen. I de kontrollerade DEV-resultaten var hon vänsterhänt och vakten bar kortsvärd. En bekräftad parering använder rätt rekvisita för kortsvärd eller sköld. Fummel och andra figurer har inget eget klipp. Beteckningarna jämförs med namn i stridens ögonblicksbild. Namnbyten kan därför göra att provet uteblir.
4. `controller.js` skickar bara klippnamn, vinkel, hand, rekvisita, tid, lokalt löpnummer och återanvänd bildbuffert till en lokal Web Worker. Den laddar statisk geometri och poser när båda figurerna finns i vyn. Vid saknat stöd, avstängd rörelse, laddfel eller ännu inte färdig rigg fungerar den vanliga kartan. Inget bildarbete körs mellan klippen efter förladdning.
5. `renderer.js` projicerar den ledade modellen i 80° med djupbuffert och skugga. Varje bild är 352 × 352 pixlar med transparens. En bild i taget får vänta på svar. `layer.js` placerar den i befintlig kartgeometri med klick genom lagret. Vid nedkämpning använder landningen den befintliga kartmarkören efter fallet. Om ARCANE-bilden saknas används kartans ordinarie reservsymbol. När klippet slutar eller avbryts återställs de ursprungliga figurerna.

## Prov på betrodd DEV-kod

Kör `npm test -- tests/prometheus-05.test.js` och `npm run build` med projektets vanliga beroenden. För ett inloggat tvåklientsprov används den godkända testmiljön enligt [Kandra](KANDRA.md). Det kräver en provuppställning med rätt figurer, utrustning och synlighet.

- Jämför samma handling på SL-skärmen och spelarskärmen. Kontrollera att väntande parering inte utlöser animeringen. Kontrollera att samma sparade resolution bara visas en gång även vid omläsning.
- Vid sköldparering ska klingan stanna mot skölden. Vid vapenparering med kortsvärd ska de två klingorna mötas. Vid miss ska vakten undvika slaget. Vid träff ska vakten stå kvar. Enbart vid bekräftad nedkämpning ska vakten falla och markören landa.
- Prova flera riktningar. Byt tur, dölj målet, aktivera minskad rörelse, ladda om och klicka på en figur mitt under klippet. Kontrollera att kartan svarar och att inga markörer blir kvar dolda.
- Kontrollera i nätverkspanelen att riggen laddas under förberedelsen och att ingen ny resurs krävs per attack. Jämför vanliga kartläsningar, bildtider och tid till nästa handling på en riktig mobil och dator. En lokalt renderad film mäter inte klientprestanda.

## Bygg om riggen

Kör `python guard.py` och `python export.py` i katalogen `PROMETHEUS_04/p4` från källpaket 04 med dess Python-beroenden och befintliga kataloger `data` och `build`. Kör sedan `python scripts/prometheus-05-pack.py /sökväg/till/PROMETHEUS_04/p4` i projektroten. Detta är ett fristående verktyg för modellarbete. Spelet behöver ingen Pythoninstallation.

`astrid-05.bin` är gzip-komprimerade modell- och rörelsedata. Okomprimerat ligger två 32-bitars heltal för version och antal hörn först, följt av 58 indexantal, hörn om 14 byte, sorterade 16-bitars index och 4 × 129 × 58 transformationer om 16 byte. Varje transformation har en kvaternion, tre koordinater och axiell skala. Alla tal använder little-endian. De fyra spåren är parering, nedkämpning, träff och miss. Hand och föremål delar transformation på samtliga bildrutor.
