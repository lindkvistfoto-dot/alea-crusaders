# Stridsbakgrund, Platser och ARCANE-mynt

Paketet tar in #1225, #1243 med kartstödet från #1235 samt #1286 ovanpå #1323. Äldre stridsscener finns kvar. Inga kartor kopplas, delas eller aktiveras vid installation.

## Installation

1. Kontrollera att databasen i LIVE är `wbmosmkirsitkonejzpg` och att torrkörningen bara visar `live_place_battles`. Installera mellan strider. Ändringen låser kort stridstabellen och avbryter om en aktiv eller pausad strid finns eller om någon av de berörda funktionerna har ändrats.
2. Jämför registrerad SQL och behörigheter, kontrollera att kartor, uppställningar, strider och rollpersoner är oförändrade. Kontrollera tom torrkörning före merge. Publiceringsjobbet verifierar och för över myntets WebP-fil från HERMES CORE innan klienten publiceras.
3. Prova som SL och spelare i en separat kampanj. Under **Figurer** kan SL dela en sparad stridsbakgrund för aktuellt möte. Kontrollera att andra möten och rum behåller sin egen synlighet. Läs [anvisningarna för Platser](../testing/PLACE_MAPS.md) och [myntprovet](../testing/DEFEAT-COIN.md).

## Återgång

Återpublicera den föregående klienten mellan strider om inga kartor har börjat använda Platser. Avaktivera först eventuella oanvända kartgrunder. För spelade kartor behöver SL granska positioner och sparade individer innan övergång till en äldre klient. Behåll tabeller och historik. Radera inga spelade uppställningar.
