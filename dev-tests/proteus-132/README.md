# PROTEUS 132 · Strid i Kryptan

Öppna `/dev-tests/prometheus-89/?proteus=132` i ett DEV- eller grenbygge. Välj den uppackade Lyra_131_Proteus.html och tryck Starta 3D. Sidan verifierar filens SHA-256 och läser enbart modeller, rörelse och material som data. Inget ur dess skript körs. Den fristående lokala distributionen har samma data inbäddade från början.

Det här är ett isolerat test av DEV:s createScene med förutbestämda roller och rörelser. Ingen spelinloggning, skrivning, kampanjläsning eller anslutning till Supabase. Kartan visar Lyra, Astrid och sex skelettvakter. Kamera 2 ritar en separat instans av Lyra med samma rörelsetid. Den valbara lyraFactory används bara av denna provsida. Övriga anrop använder ordinarie Lyra. Rörelsen gäller förberedelse, inte gång eller andra stridsklipp.

## Körning

1. Använd en aktuell Chrome eller Edge med hårdvaruacceleration. Börja med WebGPU, 1500 pixlars kartbredd, 3D på kartan, MAX i Kamera 2 och kastskuggor på. För jämförbarhet använder du morgon, fackla och Eld. Ändra grafikvalen högst upp med Starta 3D.
2. Klicka Spela. Kontrollera händer, eld, skuggor och bildstabilitet. Pausa vid 1,50 s. Jämför Eld, Eldelementar, Eldväg och Utan eld. Prova natt, fackla av och på samt en sidovinkel i Kamera 2.
3. Återställ till Eld, morgon, fackla och 12°. Kör testserien och håll fliken synlig. Fem prov med två sekunders uppvärmning och minst en minut mätning vardera. Räkna med minst 5 minuter och 10 sekunder plus inläsning. Serien börjar på BAS och går via 3D, dubbelvy och MAX till Auto 60. De två första kör bara kartan. Dubbelvy och Auto 60 startar i 3D + MAX. MAX kör båda vyerna i MAX. Spara JSON.
4. Kör valfritt Mät valt läge med samma inställningar på 1920 pixlar, eller utan kastskuggor. En ny mätning läggs till föregående prov tills sidan laddas om. Spara JSON igen.

## Tolkning

- Använd samma maskin, fönster, upplösning, energiläge och scen för jämförelsen. Kartbredden anger faktisk intern rendering. Kamera 2 använder en kvadrat med 66 procent av kartbredden.
- 60-målet följer kriterierna från Labb 05. Minst 57 fps, P95 högst 18,5 ms och högst en procent intervall över 50 ms. Bara kompletta hårdvaruprov med alla figurer räknas. Avbrutna, dolda eller mjukvarurenderade test klarar aldrig målet.
- Bildintervallet omfattar båda kamerorna och väntan på ledig grafikkö. CPU avser inlämning av bildarbete. GPU-tid samplas per kamera där drivrutinen medger det. Minnet uppskattar Pixis buffertar och texturer per vy. Det är inte totalt processminne eller totalt grafikminne. Geometri redovisas per vy, inklusive synliga effekter vid mätpunkt.
- Auto reglerar den samlade takten. Den sänker kartan först och höjer Kamera 2 först. Vid byte behålls föregående bild medan berörd vy byggs om. Det kan bli en paus. Byteskostnad ingår i intervallen och sparas i changes. Enskilda mätningar låser alla inställningar förutom den valda automatiken.
- Nivåerna använder Lyra 131:s egna shaders och samma MA01C. Astrid använder DEV:s ordinarie profil per nivå. Skelettvakterna delar geometri. BAS har kontaktskuggor. 3D och MAX kan också använda stridsmotorns kastskuggor. Lyra har egen ljusberäkning och tar inte emot motorns kastskuggor. Facklans bidrag på Lyra är approximativt. Den ordinarie kartan, stridssystemet och LIVE ändras inte av provet.
