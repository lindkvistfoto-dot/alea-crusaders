# Spelarturer utan öppen SL-vy i DEV

En spelare kan flytta sin egen rollperson på marken, välja **Annan handling** eller avsluta en vanlig tur. Servern kan lämna över till nästa deltagare och slå initiativ inför en enkel ny runda. När turen går till en fiende behöver SL fortfarande spela fienden. Testlägena i Kandra behåller sina egna flöden.

Servern kontrollerar medlemskap, ägare, synlighet, aktiv tur och version. Den räknar stegen mot kartan och sparar position, förbrukad förflyttning, statistik, ångraläge och kvitto i samma transaktion. Vid ett förlorat svar läser klienten om läget. Den skickar aldrig om draget automatiskt. SL kan öppna striden i efterhand och läsa det sparade läget.

## När SL fortfarande behövs

Anfall, parering, magi, framkallade varelsers turer, flygning och särskilda regelbeslut använder fortsatt SL:s hantering. Exempel är en väntande reaktion, en aktiv områdeseffekt, ett förberett kartvillkor vid rörelse och beslut om att avsluta striden. En giltig begäran som behöver SL ligger kvar i den ordinarie kön. En ogiltig direktförflyttning återställs helt.

## Reproducerbart lokalt prov

Kör `npx vitest run tests/player-server-turns.test.mjs tests/player-server-client.test.js`. Bygg med `ALEA_BUILD_ENV=development npm run build` och servera `dist` på 127.0.0.1 port 5187. Ange vid behov sökvägen till Chromium med `CHROMIUM_PATH`.

1. Kör `node scripts/adventure-player-turns.cjs --server`. Två spelarfönster använder den riktiga turfunktionen i en isolerad PostgreSQL-miljö med simulerad inloggning och lokala läsvyer. SL öppnar först när båda spelarna har lämnat över. Kontrollera att Lyra står på den nya rutan, att exakt ett steg räknats och att vakten har turen.
2. Kör `node scripts/adventure-player-turns.cjs` för att kontrollera det äldre köflödet med SL, inklusive besvärjelser och framkallning.

Proven mäter inte nätfördröjning i en publicerad miljö. DEV-klienten väljer servervägen efter miljö och behöver migreringen `20261214101500_player_server_turns.sql` för direkt bekräftelse. En äldre server fortsätter använda den ordinarie kön. LIVE kräver en egen kontroll av beroenden och ett separat databasbeslut.
