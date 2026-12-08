# Stridsbadges, första regelpaketet

| Badge | Typad motståndarras | Brons | Silver | Guld |
| --- | --- | ---: | ---: | ---: |
| Skelettbane | `skelett` | 1 | 10 | 25 |
| Orcherbane | `orch` | 1 | 10 | 25 |

Siffrorna kommer från `chronicle_bane_rules`, inte textfälten i Honors.
Ett effektivt `combat.defeat` räknas för den rollperson som
besegrade motståndaren, till exempel via det avgörande anfallet eller
besvärjelsen. Det kräver en bekräftad övergång från positiva KP till 0
och en explicit markering att målet besegrades. Rasen hämtas från typad
stridsdata, inte motståndarens namn. Samma rollperson får högst en träff
per motståndare och strid. En korrigerad eller ångrad seger räknas inte.
Pilotens räknare är per kampanj.

## Definition är inte aktivering

`private.chronicle_bane_badge_defaults` förbereder kopplingen mellan
ett separat badgeutkast och en regel. Kampanjval och utdelning är
separata: inget skapas eller aktiveras i `chronicle_bane_bindings` av
denna migration. Varken bilder eller badges publiceras, och ingen äldre
stridsdata importeras. Saknas de uttryckligt identifierade DEV-utkasten
i en miljö lämnas den miljön utan förifyllda länkar.

Nästa steg i admin är att visa den förberedda regeln, hämta nivåerna
från regelregistret och förhandsgranska en vald kampanj före aktivering.
Aktivering kräver en aktiv badge, publicerat motiv och automatiskt
tilldelningsläge. Bestäm brytpunkt för nya segrar, retroaktivt
godkännande och beteende vid paus/ångring innan första kampanjaktivering.
