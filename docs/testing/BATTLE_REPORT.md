# Stridsrapport i DEV

Avsluta en strid i ett aktivt eller pausat spelmöte. SL och spelare med en närvarande rollperson får ett eget rapportfönster. Läget sparas per konto och avslut. Äldre rapporter finns under **Spelmöte → Gemensamma avslut**. En strid utan koppling till ett spelmöte behåller den äldre SL-sammanfattningen.

## Vad gruppen får se

- Rapporten sparar deltagarnas synliga slutläge vid avslutet. En synlig kartas namn används som rubrik. Annars visas tidpunkten.
- Räknare, höjdpunkter och spelarens logg använder synliga, giltiga Chronicle-händelser. Skada avser förlorade KP när före- och eftervärden finns. Förödande slag räknar skada före rustning.
- SL kan öppna den fullständiga loggen. Spelare får aldrig SL:s privata avslutstext genom rapportrutinen.
- Troférummets motiv visas per utmärkelse och nivå. Flera mottagare delar kort. Manuella utdelningar behöver kopplas till striden före avslut. Ett automatiskt banemärke visas när striden passerar en nivå. Senare rättelser kan tas med genom att öppna rapporten igen.
- Rapportens 14 systembilder finns under `arcane-report-*`. Bildkön finns i #1236. Nya installationer behöver publicera dessa resurser och ha publicerade trofémotiv.

## Konfiguration

`private.devastating_blow_rules` kopplar kampanj till definition. Migrationen lämnar tabellen tom. För varje aktiverad kampanj används den aktiva offentliga definitionen av Förödande slag med automatisk eller kombinerad tilldelning. Gränserna är 10, 15 och 20. Den högsta giltiga träffen per deltagande rollperson och strid räknas vid avslut. Manuella tilldelningar bevaras. Befintliga avslut räknas inte om.

Banemärken använder befintliga `chronicle_bane_bindings`. Konfiguration och publicering är miljöspecifika.

## Reproducerbart prov

Kör från projektroten med Playwright, Chromium och den lokalt hämtade PostgreSQL-avbildningen som anges i testköraren.

```sh
ALEA_BUILD_ENV=development npm run build
python3 scripts/acceptance/shared-endings/run.py
python3 scripts/acceptance/shared-endings/run.py --devastating-blow
```

Båda proven bygger en tillfällig databas från migrationerna. Webbläsarna använder separata syntetiska konton och en lokal ersättning för HTTP-transporten. Det andra provet testar även samtidiga avslut, trösklar, rättelser och tidigare manuella tilldelningar.

Vid spelprov i Kandra, öppna SL och spelare på varsin klient. Kontrollera att spelaren kan bläddra själv, ladda om före stängning och läsa färdigt efter att SL lämnat kartan. Jämför bilderna med Troférummet. Kontrollera också ett avslut utan utdelningar och att stängda rapporter finns i historiken.
