# LIVE – synk och svarstider för Bystrid

Utgåvan bygger på #1322. Den samlar parallella läsningar och försvarsval från #1264, SL:s synkpanel från #1223, frågeplaner från #1226, SL-förflyttning från #1256 och samordnad kartsynk från #1265. DEV-piloterna #1243 och #1286 ingår inte.

## Installation

1. Kontrollera projekt wbmosmkirsitkonejzpg. Från version 20261214215747 ska torrkörningen bara visa [den nya migreringen](../../supabase/migrations/20261214234500_live_encounter_sync.sql). Kör den före klientbytet. Transaktionen låser stridstabellen kort och avbryter vid aktiv eller pausad strid eller ändrad funktionskod.
2. Jämför registrerad kontrollsumma, grants och speldata. Kontrollera att anonyma anrop är spärrade. Kontrollera att nästa torrkörning är tom före merge.
3. Verifiera den publicerade klienten med två konton i en separat kampanj. Kontrollera att spelaren ser rätt figurer före och efter återanslutning. Gå ett steg, gör ett slag, pröva försvar, KP-förlust och turbyte. Bekräfta samma position och tur på båda skärmarna. SL:s snabbare rörelse gäller separat stridskarta när steget bekräftats utan avbrott. Övriga fall använder ordinarie omläsning.

## Tolka synkpanelen

Öppna **Synk** vid porträtten som SL under strid. Vänta på första spelarens kontakt och klockkalibrering. Kontrollera antalet rapporterande spelare mot dem som deltar. Panelen uppskattar tiden från serverns utskick till ett tillfälle då den synliga fliken har kunnat rita händelsen. Den omfattar bara rapporterande klienter. En tom tid eller ett uteblivet kvitto räknas aldrig som en snabb leverans.

Notera händelsetyp, högsta tid, ofullständiga kvitton och återanslutningar under den senaste minuten. Kontrollera fördröjningen från klick till resultat på båda skärmarna separat. Rapporten innehåller inga slagvärden, kartkoordinater eller personnamn.

## Återgång

Återpublicera klienten från #1322 mellan strider vid behov. De tidigare läsanropen finns kvar. Vid databasfel kan en granskad följdmigrering återställa de åtta tidigare funktionerna och avveckla de fyra nya funktionerna när den nya klienten är ur bruk. Behåll speldata, historik och befintligt radskydd.
