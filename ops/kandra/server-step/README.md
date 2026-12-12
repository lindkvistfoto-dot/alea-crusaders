# Isolerat prov av ett serverkontrollerat steg

DEV-operatörsprov utanför normala produktmigrationer. Ingen automatisk aktivering. Ingen ändring av befintliga funktioner eller användarroller. Kör aldrig operatörsfilerna i LIVE.

## Avgränsning

Prova med Kandra-testkontona på en fristående tidsprovskopia som skapats av test-SL. Den permanenta Kandra-kampanjen nekas. Använd en helt visad karta, testmagikerns synliga rollperson och en angränsande hex på marken. Steget måste rymmas inom halvrörelse. Använd en påbörjad tur eller en befintlig ångrabild vid full budget.

Servern kontrollerar identitet, kampanj, version och ägarskap samt tillämpar ICARUS för geometri, beläggning och kostnad. Den sparar ett kvitto och sänder rörelsen på den befintliga privata kanalen i samma transaktion. En dublett med samma ID och parametrar ger bara kvitto. Ett avslag eller okänt utfall skickas aldrig automatiskt vidare till SL.

Aktiva effekter, väntande handlingar, flygning och aktiverade hexhändelser ligger utanför provet. Ordinarie spelväg används när provläget är avstängt. Innan bredare användning behöver regler för bland annat ångra, helrörelse och hemliga händelser ingå i samma serverväg.

## Körning

1. Kontrollera först isolerat med `npx vitest run tests/kandra-server-step.test.mjs tests/kandra-step-client.test.js`. Använd endast en registrerad DEV-databas. Om provfunktionerna saknas, installera `install.sql` i en transaktion med operatörsanslutningen. Filen kontrollerar klustret och förutsätter befintlig Kandra-installation.
2. Ange variablerna FIGHT och CAMPAIGN från den isolerade kopian. Kör `psql -X -v ON_ERROR_STOP=1 -v fight="$FIGHT" -v campaign="$CAMPAIGN" -v enable=true -f ops/kandra/server-step/trial.sql` på DEV-anslutningen. Aktiveringen varar i 30 minuter.
3. Öppna två separata profiler under samma DEV-bygge. Sätt `sessionStorage.setItem('alea:kandra-step', fightId)` i respektive profil före öppning av stridsvyn. Sessionsnyckeln ger inga behörigheter.
4. Välj samma zoom och en horisontell grannhex. Med stillastående kamera, anropa `armStep(frame, actorId)` från `scripts/kandra/step-timing.mjs` i båda Playwright-ramarna på samma dator. Kontrollerna ska visa samma starthex. Klicka på Lås förflyttning i spelarvyn och läs `readStep(playerFrame, gmFrame)` efter rörelsen. Mät första förskjutning över tre CSS-pixlar. Mät separat efter vila och vid omanslutning. Kontrollera kvitton, budget och sluthex. Varje vy måste hålla 300 ms för varje enskilt steg.
5. Kör samma operatörsfil med `enable=false`, ta bort sessionsnyckeln och öppna om vyn. Det stänger provet och bevarar både speldata och kvitton.
