# LIVE – Eldsalamandern och elementarernas första tur

Utvalda ändringar från DEV #1241, #1248, #1258, #1263 och #1277. Basen är main efter #1305, `4fa3f7cec3ff5c6250e5f4410c2137a54f074113`.

Eldsalamandern använder den publicerade standardposen. Graderna 1–4 upptar 1, 1, 3 och 4 hexar och har ljusradier på 2, 3, 4 och 5 hexbredder. Varje framkallad varelse har ett eget ljus. Den tillfälliga ljuskällan sparas aldrig i kartans grundinställningar. Spelarens befintliga kartmask och upptäcktsregler gäller.

[Husregeln](../rules/framkallade-elementarer.md) gäller eld, luft, jord och vatten i äventyrsstrid. Framkallningsronden ingår i tiden. Elementaren agerar sist med halvrörelse förbrukad och slår eget initiativ från nästa rond. SL behöver fortfarande hantera magi och placering. Reducerad rörelse hoppar över den animerade övergången.

För S × 1 SR används besvärjelsens FV före avdrag för EG. Det gäller även föremålets fasta FV. Den generella beräkningen för S × n SR följer samma regel. Saknas giltigt FV stoppas framkallningen före slag och kostnad. Tid som redan sparats på ett avslutat kast bevaras. Inga spelvärden fylls i vid installationen.

## Databas och publicering

1. Kontrollera PR, godkännande, grön CI och torrkörning för LIVE `wbmosmkirsitkonejzpg`. Efter `20261214122538` ska endast [20261214130637_live_salamander_rounds.sql](../../supabase/migrations/20261214130637_live_salamander_rounds.sql) tillkomma. SHA-256 är `f583c6d08bc2a608db9b82a155807fdec5cbac6231c01e45c98a0775b4f07b05`.
2. Installera i en transaktion före klienten. Skriptet utökar figurgeometrin med en romb, förmedlar grad och fotavtryck via befintlig följeslagarlista och bevarar återstående tid för nya kast. Två privata hjälpfunktioner utan direkt klientåtkomst kontrollerar alla berörda hexar vid rörelse och placering. De använder LIVE:s befintliga kartkontroll och länken till föregående stridsfigur. Ändrade anrop i befintliga rutiner kräver en entydig matchning. Inga nya publika API:er, tabeller, ändringar i radskydd, importer från DEV eller skrivningar till kampanjdata ingår.
3. Verifiera migrationshistorik, behörigheter, geometri och oförändrade speldata. Merga först efter kontroll. Kontrollera publicerad commit och ladda om öppna flikar. Vid avvikelse före merge behåll befintlig klient. Efter publicering kan klienten återställas separat. Låt SQL-stödet finnas kvar för öppna flikar och redan skapade figurer. Eventuell återställning av funktionerna kräver en separat granskad migrering.

## Prov

Kör Vitest och LIVE-bygget. Lokala webbläsarprov använder simulerade kampanjdata. Kör `scripts/eldsalamander-pose-acceptance.mjs` med lokal webbadress och den publicerade WebP-filen. Kör också `scripts/adventure-player-turns.cjs` både med och utan `--server`. Kontrollera SL, spelare, omladdning, dolda figurer, återgång till utforskning och utebliven repris. Ett verkligt kast med rollpersonernas egna värden återstår.
