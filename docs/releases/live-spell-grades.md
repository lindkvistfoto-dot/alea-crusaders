# LIVE – effektgrader, koncentration och snedtändningar

Urval från DEV #1309 och #1311 efter LIVE #1314 (`093f3ce`). Samma fördelning av styrka, räckvidd och varaktighet för SL och spelare. Total EG används för CL och PSY. SL kan justera SR. Vid snedtändning lagras tärningar och följdslag för det aktuella kastet. SL tillämpar tabellens konsekvenser. Äldre kast slås inte om. ÖPPNA och Stenvägg ingår inte.

## Installation

1. Kontrollera CI, godkännande och torrkörning mot LIVE `wbmosmkirsitkonejzpg`. Efter 259 versioner till och med 20261214130637 ska endast [magiändringen](../../supabase/migrations/20261214192547_live_spell_concentration_mishaps.sql) tillkomma. SHA-256 `0e6038f9bc23f99d77c1eed3091d7e637c17c3b0c01e84f7b1c1a17e8744d1cc`.
2. Installera mellan strider före klienten. En aktiv eller pausad strid avbryter installationen. Två privata triggerfunktioner utan direkt klientåtkomst och två triggers på combatants respektive combat_actions. Ingen import, ändring av radskydd eller uppdatering av befintliga rader. Avbrott förbrukar högst 1 PSY för en överlevande kastare med egen kostnad. Kvicka kast och redan påbörjade upplösningar undantas.
3. Verifiera registrerad version, kontrollsumma, triggerstatus, behörigheter och oförändrade speldata. Vid nytt versionsnummer från Supabase ska filnamn, manifest och test följa registreringen. Kontrollera då att en ny torrkörning saknar väntande installationer.
4. Publicera klienten och ladda om befintliga flikar. Vid avvikelse återställ klienten till föregående release. Äldre klienters fummel loggas med en manuell instruktion. Om även reglerna för avbrott måste återställas krävs separat granskad återställning av triggers och funktioner. Bevara stridslogg och avgjorda slag.

## Prov

Kör Vitest och produktionsbygge. Kör scripts/adventure-player-turns.cjs med --grades respektive --server mot lokal Vite. Provet med --grades låter en spelare lägga en extra EG på varaktighet vid FV 12 och kontrollerar 24 SR och 2 PSY. Använd simulerade roller och transport. SQL-proven omfattar bland annat samtidiga KP/PSY på rollbladet, åtkomst, dolda figurer, avbrott och engångsloggning.
