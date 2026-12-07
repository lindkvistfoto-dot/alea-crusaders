# Äventyrsvyn: stridsförberedelse utan kartbyte

Det här är första delen. Migrationen tillför ett privat utkast per karta i ett aktivt
spelmöte; den ändrar inte befintlig strid, utforskningsvy eller spelardata.
SL Control Board har ingången **Öppna stridskarta**. Den anropar
utkastfunktionerna och visar en separat kartvy för figurplacering, med
möjlighet att läsa in en scen som redan är länkad till kartan. Den startar
inte striden. Förhandsvisningen på `/dev-tests/adventure-battle-setup/` använder
samma komponent men en isolerad testkarta och webbläsarens lokala lagring.
Den anropar inte DEV-databasen eller den riktiga kampanjen.

- `read_adventure_battle_preparation(campaign, session)` läser SL:s utkast.
- `save_adventure_battle_preparation(campaign, session, map, revision, figures)`
  ersätts av `save_adventure_battle_preparation_for_map` i klienten. En äldre flik måste ladda om.
- `read_adventure_battle_preparation_for_map(campaign, session, map)` läser
  kartans eget utkast vid kartbyte. Revision 0 skapar kartans första
  uppställning. Positiv revision gäller endast senare ändringar på samma karta.
  När SL öppnar dialogen från början väljs senast sparade karta.
- Utkastet är inte en strid eller en ny uppsättning utforskningsfigurer. Det
  innehåller endast en kartreferens och separata startpositioner med synlighet.
  Endast behörig SL/admin får läsa eller ändra det. Spelare får inte veta att
  detaljkartan valts genom ändrade kart- eller realtidsmarkeringar.
- Kartan kan vara dold. Ett sparat utkast synliggör den inte. Figurkällor
  valideras i samma kampanj, liksom hexar, blockerande geometri och objekt
  som kartan redan har. Validera scenens egna blockerade rutor och hela
  figurens fotavtryck vid start också. Inga kartobjekt eller fällor läggs till
  av detta utkast-API.

## Rollpersonens stridsplats

En andra migration reserverar en unik stridsplats per kampanj och rollperson.
Den ser både gamla Strid och Äventyrsvyn. Paus behåller platsen; avslut eller
borttagen deltagare släpper den. Inga befintliga strider ändras vid migreringen.
Historiska krockar blockerar en ny tilldelning eller återupptagning men hindrar
inte att en redan öppen strid pausas eller avslutas. Kontroll mot historiska
rader kompletteras med en unik databaskolumn för samtidiga nytilldelningar.

## Nästa steg och grind inför provspel

1. SL Control Board: **Strid här** på utforskarkartan, **Öppna stridskarta**
   för befintligt detaljutsnitt och **Slumpa stridskarta** bland godkända mallar.
   När ingen karta är vald, erbjud även **Öppna utforskarkarta**. Fördefinierade
   startpositioner ska kunna laddas till utkastet och justeras. Slumpen väljer
   en mall, inte en pågående strid.
2. Placera rollpersoner från porträttlisten (dra eller tryck och placera på
   mobil), SLP, fiender och objekt i förberedelsen. Förberedda fällor ska
   inte exponeras för spelare. Att ångra/avbryta förberedelsen får inte
   ändra utforskningen.
3. **Starta strid** är ett separat kommando. Validera den version av
   utkastet som startas, deltagare, terräng och hela uppställningen i
   samma transaktion. Spara stridspositioner i stridens kombattanter.
   Använd den atomära kampanjspärren och verifiera den över två
   samtidiga transaktioner. Befintliga dubbletter avslutas inte automatiskt.
4. Spela samma scenario i två klienter (SL och spelare), från val av
   Bystrid via första förflyttning, paus/återupptagning och avslut.
   Kontrollera att den sparade översiktspositionen inte flyttas, att en
   dold fälla inte syns, samt att dubbletter blockeras även vid samtidiga
   starter. Kontrollera samma-karta-strid separat. Ingen automatisk
   aktivering i LIVE.
