# LIVE – ICARUS, magi och dörrar

Utgår från #1320. Paketet omfattar #1240, #1253, #1249, #1250, #1252, #1254, #1255 och #1257. Klienten behåller spellogiken för FV, EG, PSY och snedtändningar från #1314 och #1315. Utgåvan använder de befintliga kartorna i LIVE. Piloterna #1243 och #1286 ligger utanför paketet.

## Installation och kontroll

1. Kontrollera att LIVE-projektet wbmosmkirsitkonejzpg har 261 migrationer till och med 20261214201544. Vid första torrkörningen ska endast [den nya migreringen](../../supabase/migrations/20261214220000_live_icarus.sql) visas. Kontrollsumman finns i testet för migrationshistoriken.
2. Installera SQL före klienten efter godkännande och gröna kontroller. Transaktionen låser stridstabellen kort, avbryter vid aktiv eller pausad strid och jämför de berörda funktionsdefinitionerna med den granskade versionen. För befintliga objekt är de nya flaggorna avstängda och nya valfria värden tomma. Varken scener eller kampanjkartor märks om.
3. Verifiera registrerad version, kontrollsumma, oförändrade speldata, begränsningar för anonyma anrop, radskydd för Jordväg och återanvändning av golvmasker och frågeplaner. Matcha den registrerade versionen i källträdet och kontrollera att nästa torrkörning är tom före merge.
4. Kontrollera den publicerade klienten och prova [ICARUS](../icarus-air-passage.md), Jordväg, Stenvägg, ÖPPNA samt dolda, avslöjade och öppna dörrar med SL och spelare i en testkampanj. Jämför kartor, sikt och tur efter återanslutning. Mät svarstider på båda skärmarna.

## Avgränsningar

Flygning kan passera golvhinder och tak som uttryckligen märkts med fri höjd. Sluthexen måste vara ledig och tillåten. Jordväg medger högst tre steg genom materia per stridsrunda. SL avgör placeringen om effekten upphör inne i en vägg. En avslöjad öppen lönndörr skär tillfälligt ut en passage ur rörelse- och ljuslagret.

För Stenvägg följer stridsvyn #1250 och FV-rättningen i #1308 med S/2 hexar och S/4 minuter. Registrets äldre texter om S × 2 rutor och S × 1 minuter behöver stämmas av separat. Paketet ändrar inga besvärjelsetexter i registret.

## Återgång

Vid klientfel kan föregående klient återpubliceras mellan strider. Bevara sparade objekt och stridshistorik. Vid databasfel behöver en separat granskad korrigering återställa berörda funktioner från läget vid #1320 och hantera nya beroenden, effekter, dörrdata och radskydd innan något avvecklas.
