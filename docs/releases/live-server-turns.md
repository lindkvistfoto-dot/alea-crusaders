# Spelarturer utan öppen SL-vy

Urval från DEV d115bd17f3bcfc3234f2a74f397739d5227134f2, PR #1299. LIVE utgår från main 329699047639918cbc029d1dfa6e868f29ed186a. Den här grenen använder LIVE:s befintliga kartkontroll, fotavtryck och ångralägen. Den kräver varken Kartakademins nya lagring eller ICARUS från DEV.

## Vad spelaren kan göra

Spelaren kan flytta sin egen rollperson på marken, välja Annan handling och lämna över en vanlig tur. Servern kan slå initiativ vid en enkel ny runda. Turen stannar hos SL när en fiende står på tur. Anfall, försvar, magi, framkallade varelser och särskilda regelbeslut behöver fortfarande SL. Pågående effekter, reaktioner eller kartvillkor kan också kräva SL.

## Förkontroll och installation

1. Kontrollera PR-huvud, grön CI och att main är oförändrad. Läs migreringshistoriken i LIVE, projekt `wbmosmkirsitkonejzpg`. Senaste version vid granskning är `20261214093258_live_player_turns`. Kontrollera att de fyra privata funktionsnamnen är lediga och att befintlig turfunktion, åtkomstkontroll, turordning, rörelse, fotavtryck och stegstatistik finns.
2. Kör lokalt `npx vitest run tests/adventure-player-turns.test.mjs tests/player-server-turns.test.mjs tests/player-server-client.test.js`. Proven kör befintlig turfunktion och kandidatens migrering i isolerad PostgreSQL med simulerad inloggning och ett avgränsat kartschema. Bygg LIVE med `npm run build` och servera `dist` på 127.0.0.1 port 5187. Kör `node scripts/adventure-player-turns.cjs --server` och upprepa utan flaggan för äldre klienter. Provet med server ska visa en förflyttning, en annan handling och två turbyten innan SL ansluter.
3. Efter separat godkännande installeras enbart `supabase/migrations/20261214113500_live_server_turns.sql` i LIVE i en transaktion. Den skapar `private.turn_checkpoint`, `private.turn_walk`, `private.turn_advance` och `private.dispatch_player_turn`, ändrar anropet inuti `public.adventure_player_turn(uuid,text,jsonb)` och begär omläsning av API-schemat. Den publika signaturen behålls. Inga tabeller, befintliga speldata eller behörighetspolicyer ändras vid installation. Inga DEV-migreringar ska köras i LIVE.
4. Kontrollera migreringsposten, att anonym åtkomst saknas och att hjälpfunktionerna för ångraläge, förflyttning och turbyte saknar direkt körbehörighet för spelare. Kontrollera att den befintliga privata turfunktionen är oförändrad. Publicera sedan klienten från samma PR och verifiera publicerad version.

## Vid problem

Avbryt före publicering om någon kontroll avviker. Äldre klienter skickar inga direkta serverorder. För återgång efter publicering kan klientändringen återställas och den publika SQL-funktionen i en ny migrering åter anropa `private.adventure_player_turn(fight_id,operation,args)` med samma signatur och behörigheter som före införandet. Spela inte om redan bekräftade handlingar. Kontrollera sparad position, aktiv tur och logg.
