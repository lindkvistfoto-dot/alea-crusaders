# ARCANE AWARDS V3

## Modulär rendering · DEV-kandidat 30 november 2026

| Led | Spårbart resultat |
|---|---|
| Beslut | [#839](https://github.com/lindkvistfoto-dot/alea-crusaders/issues/839) och [#841](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/841) anger ett cirkelmotiv och tre fasta metallramar. [#808](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/808), [#810](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/810) och [#864](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/864) innehåller tidigare färganalys, palett och stenarnas exakta montering. |
| Producerad grafik | Zeus valde originalet 28076.png till Förödande slag. Fyra diamantstenar och en rund kronsten använder samma accent. Alla fem återanvänder separata bilder. Badges återanvänder den separata stjärnmastern. |
| HERMES | DEV-registret har tre transparenta 1254 × 1254-ramar, 15 par stenar och stjärnan på 1316 × 1195. Förödande slags DEV-bild har SHA-256 `b2d0a024e68039f8250286949b32e8a6c4c675bcf6259e1a7511fdd516f0463f`. [#895](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/895) publicerade stenarna och [#990](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/990) förde det valda motivet till LIVE. |
| Tidigare implementation och release | [#697](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/697) integrerades i development. Dess LIVE-kandidater [#700](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/700) och [#814](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/814) är öppna. [#987](https://github.com/lindkvistfoto-dot/alea-crusaders/pull/987) återställde äldre publicerade referenser och detaljvyn. På DEV-baslinjen 222a9c38 var utmärkelseväggen hårdkodad till brons och badgevyerna använde textstjärnor. |
| Denna kandidat | Admin, vänstervägg, förstoring och läsbara Golden Message-tilldelningar använder samma montering. Bildens accent beräknas vid visning. Ett manuellt palettval sparas med det ordinarie formuläret. Höger vägg och detaljvisning använder samma stjärnfunktion. En separat DEV-jämförelse finns på `/preview/honours/`. |
| Tilldelningar | Valören skrivs på en ny manuell tilldelning efter ett uttryckligt val. Den nya kolumnen är frivillig för äldre klienter och automatiska källor. Historiska tilldelningar utan valör visar motivet och ”Valör ej registrerad”. Antal, namn och kriterietext används aldrig för att tilldela en metall. Återkallade eller dolda tilldelningar behåller sin meddelandetext och sin länk. |
| Verifieringsgränser | Kandra har tre uppmätta stjärnnivåer för Kurirens öga. De tre gamla provdefinitionerna för Portens försvarare har en ram som motiv och saknar utdelad valör. Alla tre metaller jämförs separat med samma Förödande slag och uttryckliga provnivåer. Den låsta infattningen kommer från tidigare 2048-ramar. Eventuell ytterligare passformsjustering på nuvarande ramar behöver ett nytt designbeslut. |

### Materialkontroll för ramarna på 1254 px

HERMES-nycklarna och de namngivna arkivfilerna från 15 november har förskjutna material. Vi jämförde de levererade pixlarna med de tre tidigare verifierade, namngivna HERMES-ramarna på 2048 px. Medianen nedan är RGB för synliga, belysta rampixlar (alfa över 220, största RGB-kanal över 0,2). Form, färg och filinnehåll bevaras. Renderingen identifierar endast dessa tre kända filrevisioner med deras fullständiga SHA-256. Andra revisioner använder den ordinarie valörnyckeln.

| Valör | Aktuell nyckel med rätt material | Publicerad SHA-256 | Median RGB, 0–1 |
|---|---|---|---|
| Brons | `arcane-award-frame-silver` | `6ed080a3d384641a6fc78a1d68e26e1fa3aa587ec4ef87cf471a7d1a19c20a05` | 0,518 / 0,278 / 0,169 |
| Silver | `arcane-award-frame-gold` | `e86359cb41f7d66cdbac90a26468c7a112ccf61a5664f6abf78fcdb9a077bdc7` | 0,592 / 0,588 / 0,588 |
| Guld | `arcane-award-frame-bronze` | `c59bb2128a313b85972fc63fc50b2726925256d3308ed02eed30302c8db73876` | 0,867 / 0,620 / 0,157 |

## Historisk baslinje · fasta ramar i #841

Award administration and the Trophy Room resolve every award tier through the shared `ArcaneAwardRenderer` mapping. Per-award `badge_frame_assets` values are ignored for awards; they remain stored for compatibility and are not edited by the award form.

| Tier | Asset key | DEV path | LIVE path | SHA-256 |
|---|---|---|---|
| Bronze | `arcane-award-frame-bronze` | `hermes/system-asset/arcane-award-frame-bronze/a66f6d01b25777dbd2c761606ffb8f6e87f822e0752a9287711dbd3921a61d3c.webp` | `hermes/system-asset/arcane-award-frame-bronze/a66f6d01b25777dbd2c761606ffb8f6e87f822e0752a9287711dbd3921a61d3c.webp` | `a66f6d01b25777dbd2c761606ffb8f6e87f822e0752a9287711dbd3921a61d3c` |
| Silver | `arcane-award-frame-silver` | `hermes/system-asset/arcane-award-frame-silver/2a8cbbfea7707cc3dafb364792c5b865fddfbbc07ae78db38938b0e99bf823a8.webp` | `hermes/system-asset/arcane-award-frame-silver/2a8cbbfea7707cc3dafb364792c5b865fddfbbc07ae78db38938b0e99bf823a8.webp` | `2a8cbbfea7707cc3dafb364792c5b865fddfbbc07ae78db38938b0e99bf823a8` |
| Gold | `arcane-award-frame-gold` | `hermes/system-asset/arcane-award-frame-gold/aafb0d8223b4a158131e443a253b399e8a1c9e730cbb36d181bfcb26516a5c0a.webp` | `hermes/system-asset/arcane-award-frame-gold/aafb0d8223b4a158131e443a253b399e8a1c9e730cbb36d181bfcb26516a5c0a.webp` | `aafb0d8223b4a158131e443a253b399e8a1c9e730cbb36d181bfcb26516a5c0a` |

All three records are 2048 × 2048 and preserve true alpha. The fixed assets have now been published to LIVE through HERMES CORE and read back from the LIVE `arcane_system_assets` registry. The public asset paths are the same in DEV and LIVE because both environments use the same verified originals and content hashes. The legacy `arcane-laurel-badge-{bronze,silver,gold}` portrait assets are not used as award frames.

## Data and upload behavior

- `honor_definitions.image_asset_id` remains the single active award motif pointer.
- Existing definitions and `honor_grants` are unchanged. No schema migration is required.
- Award tier criteria and tier assignment are deferred to the next phase. This change does not invent thresholds, add a tier field, or alter grant history; existing highest-tier/count display behavior is preserved.
- Award image upload and replacement continue through the existing HERMES ALEA `definition` target. Activation updates the reference only after upload verification succeeds; a failed upload leaves the old reference intact.
- Existing relief rows and legacy frame metadata are retained in storage. They are not exposed as award configuration and are not deleted by this change.
- No database migration or asset deletion is included. HERMES CORE created the three missing LIVE registry rows and immutable Storage objects; it changed no grant, definition, or history rows.
