# Alea Crusaders – arbetsinstruktioner för automatiserade agenter

## Bilder: Protokoll HERMES

**HERMES CORE** är standard för utvecklarinitierade systembilder via Google Drive och den befintliga CORE-kedjan. Börja med [HERMES CORE-manifestet](hermes/core/manifest.json). Om åtkomst är osäker, följ den icke-destruktiva [hälsokontrollen](hermes/core/healthcheck.md). Läs därefter [operativt kontrakt](features/hermes-core/OPERATIONAL_ACCEPTANCE.md) och [kökontrakt](hermes/core/queue/README.md). Läs Drive-mål ur konfigurationen; välj aldrig mappar på gissning.

**HERMES ALEA är den enda standarden för användar- och administratörsinitierade bilder från ALEA-gränssnittet.** Samma klient, publiceringskedja, asset resolver och grundläggande behörighetsmodell används överallt. Bildprofiler, målpekare och rättigheter får variera; publiceringsarkitekturen får inte. Anpassa ALEA:s miljö och konsumentvyer till HERMES ALEA, aldrig med en lokal publiceringsväg för en viss bildtyp eller vy. Följ [HERMES ALEA-besluten](docs/hermes-alea/DECISIONS.md).

Nya HERMES ALEA-bilder får inte dubbelpubliceras till legacy-buckets och får inte använda äldre publika Storage-sökvägar. Gamla `image_path`-värden är endast läsreserv tills de republishats via standardflödet. HERMES ALEA-display lagras privat och visas genom den gemensamma resolvern med begränsad signerad åtkomst. Återinför inte HERMES 4.1, dess OAuth-refresh-token eller motsvarande workerflöde.

- Det gäller **framåt**. Flytta inte gamla bildfiler, byt inte ut äldre lagringskopplingar och genomför inte massmigrering utan ett uttryckligt uppdrag.
- Respektera låsta visuella original (t.ex. ARCANE IVORY), originalets transparens och dess bakgrund **innanför** ramen.
- För ARCANE IVORY: använd [docs/design/arcane-ivory-image-pipeline.md](docs/design/arcane-ivory-image-pipeline.md), [config/hermes-profiles.json](config/hermes-profiles.json) och `node scripts/hermes-verify.mjs`.
- Ändra inte spelvärden, besvärjelseregelverk, bildfält som inte ingår i uppdraget eller åtkomstpolicys som bieffekt.
- Ange verifierade filvägar, relevant GitHub-commit, teststatus och exakt ändrad DB-referens. Ange vad som **inte** kunde verifieras.

## Testkampanj i DEV

Använd [Revolutionen i Kandra](docs/testing/KANDRA.md) för varaktiga testidentiteter, spelprov, klientkontroller och säkra återställningsprov.

### Obevakat DEV-arbete

- Utgå från mandatet i uppdraget. Kör lokala regressionstester under utvecklingen. Återanvänd permanenta testkonton och det granskade Kandra-jobbet på betrodd DEV-kod för återkommande autentiserade prov när jobbet är tillgängligt.
- Om ett rutinprov möter en obligatorisk bekräftelse, lämna just det momentet vilande. En utgången eller nekad bekräftelse avslutar försöket. Starta inte om samma begäran. Fortsätt med oberoende arbete som ryms inom mandatet, exempelvis isolerade databasprov, bygge och läsning av CI-status.
- När mänskligt ingripande behövs, samla kvarstående beslut i en status till Zeus. Ange vilket steg som kräver ingripande, vad det ändrar och vad som redan har verifierats. Plattformen kan fortfarande kräva en separat bekräftelse per åtgärd. Behåll godkännandena för merge och publicering enligt uppdraget.
