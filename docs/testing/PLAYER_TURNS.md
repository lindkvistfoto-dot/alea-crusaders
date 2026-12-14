# Spelarturer och framkallade SLP i äventyrsvyn

SL har stridsvyn öppen under spel. Spelaren använder de vanliga knapparna på sin tur. Förflyttning förhandsvisas lokalt. SL:s stridsmotor kontrollerar vägen, målet och återstående handlingar och utför slaget. Vid en dold blockering kan spelaren behöva välja en kortare väg. Vid motstånd, ritualer och manuella effekter gäller samma SL-beslut som tidigare. En fri handling förbrukar handlingen och antecknas i loggen.

Avsluta drag går vidare i initiativordningen. Sista draget startar ordinarie rondbyte. En försvarare kan reagera utanför sin tur. När flera olika spelare kan använda antimagi kan bara SL avstå för hela gruppen.

## Figurer och speltid

Varje lyckad framkallning skapar en ny SLP från kampanjens aktiva elementarmall. Varje individ får eget ID, KP, PSY, position och egen tur. SL placerar nya figurer från reserven under Stridande. Framkallarens nuvarande ägare styr figuren. En publicerad standardpose används när den finns. Reservbilden är SLP-bilden i strid och besvärjelsens symbol under utforskning.

För S×1 SR räknas en rond per FV i besvärjelsen. Framkallningsronden räknas som rond 1. En påbörjad kvarvarande rond följer med vid stridsslut. Om besvärjelsen saknar giltigt FV stoppas framkallningen. I fri utforskning använder SL **Framkallade SLP → Räkna av tid** för förfluten speltid i kampanjen. Om kartans rundräkning används räknas dess rondbyten automatiskt. Ingen tid löper medan spelet står stilla.

På gemensam karta stannar figuren på sin hex. Efter en separat strid återgår den till utforskningen, i första hand vid framkallaren om den saknar tidigare position. Finns ingen lämplig plats kan SL använda **Placera här**. På en ny separat stridskarta följer den med sin framkallare. Om grannhexarna är upptagna hamnar den i reserv. Under utforskning kan ägaren använda **Flytta en hex** och välja en synlig grannhex.

När tiden tar slut eller SL skickar bort varelsen upphör kontrollen. Den historiska stridsraden finns kvar. En ny framkallning får alltid en ny individ.

## Drift och verifiering

Spelaren skickar ett avgränsat val till en privat kö för striden. Databasen kontrollerar deltagande, ägare, synlighet och aktuell tur vid både inlämning och hämtning. Bara SL får hämta ett val för körning. Realtime väcker klienterna och periodiska läsningar täcker missade signaler. Ett ohämtat val förfaller efter 15 sekunder. Ett påbörjat val spelas aldrig automatiskt upp igen. Stridsmotorn kan göra flera skrivningar per handling. Om SL tappar kontakten mitt i ett slag behöver gruppen kontrollera loggen innan den försöker igen.

Kör `npm test` och `npm run build`. Databasproven i `tests/adventure-player-turns.test.mjs` använder separata identiteter och en isolerad PostgreSQL-miljö. För mobilprovet krävs Playwright och Chromium. Starta Vite lokalt och kör `node scripts/adventure-player-turns.cjs http://127.0.0.1:5173`. Sätt vid behov CHROMIUM_PATH. Tre webbläsarkontexter använder den inbäddade stridsvyn med simulerad transport och förutbestämda slag.
