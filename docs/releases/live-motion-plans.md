# LIVE – rörelse och direktsynk

Bas #1315, 8ab285b. Urval från #1297, #1312 och #1316. Efter en synlig rörelsesignal läser spelaren stridens filtrerade huvuduppgifter samtidigt med ordnad synk. Är revisionen en annan eller saknas rörelsen i svaret gäller den ordinarie läsningen. Trupp, logg och handlingar går genom befintliga synlighetskontroller. Kort rörelse börjar på mottagningstid. Återhämtning vid tillfälliga fel läser bara data.

## Installation

1. Kontrollera produktionsbeslut, grön CI och torrkörning på wbmosmkirsitkonejzpg. Efter 260 versioner till och med 20261214192547 ska endast [den nya SQL-filen](../../supabase/migrations/20261214212000_live_motion_and_cue_plans.sql) tillkomma. SHA-256 är `7bedcebc02e61c7df5419db1375473b162a59cb9e63e67c6bd4f5b303e138e9f`.
2. Installera mellan strider före klienten. En aktiv eller pausad strid avbryter installationen. Endast den privata tabellen movement_mask med radskydd får härledda data. Geometri, positioner, kartobjekt och spelvärden lämnas oförändrade. Funktionen salamander_ground använder förberäknade intervall enbart vid identiska maskdata och behåller den tidigare beräkningen vid avvikelse. adventure_notify, adventure_emit och adventure_push_cue återanvänder frågeplaner. Ingen ny publik funktion eller klientbehörighet.
3. Bekräfta SQL-kontrollsumma, registrerat versionsnummer, privata rättigheter, aktiva triggers, likvärdig mask och oförändrade kampanjdata. Anpassa versionsreferenser efter registreringen och verifiera en tom torrkörning. Publicera klienten och jämför med publicerade filer.
4. Vid klientproblem kan föregående klient användas. Vid databasproblem kräver återgång en separat granskad migrering som återställer salamander_ground från #1306 och adventure_notify från 20261208203000, återställer inställningen plan_cache_mode för adventure_emit och adventure_push_cue samt avvecklar den härledda masken efter kontroll av beroenden.

## Kontroll

Kör Vitest, produktionsbygge och scripts/adventure-player-turns.cjs med --server samt --grades. Prova snabba drag, dold figur och återanslutning. Mät första synliga respons och bekräftad karta var för sig. Lokala prov med fördröjda svar kan bekräfta läsordningen. Tidsmålet för riktiga spelare kräver spelprov.
