# Förbered en plats i Kartakademin

## Prova i Revolutionen i Kandra i DEV

Öppna **Platser → Värdshusets sal → Kartor → Den spruckna lyktan → Figurer och ingångar**. Det går att granska uppställningen under ett pågående spelmöte utan att påverka gruppen.

Exemplet använder Kandras egna figurer. Fyra portvakter delar mall och har egna identiteter. Skymningsskytten är dold och upptar tre hexar i en triangel. Välj **Granska planerad synlighet** på en privat karta. På delad karta väljer du **Förhandsvisa som spelare**. På den vanliga startkartan ska bara de fyra vakterna synas. Gränsen mellan synligt och dolt följer kampanjens aktuella utforskning. Den andra ingången går via Stadsvaktens skrivkammare. Utforska den sidan innan gruppen flyttas dit.

## Förbered utan spelmöte

1. Skapa kartan i Kartakademin och ställ in skala, sikt, ljus och objekt.
2. Välj **Kartor** på platsen, välj kartan och tryck **Koppla och förbered**. Flera platser kan leda till samma karta. En plats kan också sakna karta.
3. Välj **Markera ingångar** och tryck på lediga hexar i ankomstordning. Lämna minst en ledig hex per rollperson vid varje ingång som ska ta emot hela gruppen.
4. Välj en figur ur registret och placera exemplar på kartan. Ställ in namn, form, riktning, sida, synlighet och deltagande vid stridsstart. Välj automatisk pose från registret eller namnmarkör.
5. **Spara utkast** visar fel i uppställningen. Kontrollera spelarbilden, rätta felen och välj **Aktivera grund**. Om en annan SL hunnit spara behöver du läsa om kartan.

## Spela och återvänd

- **Öppna i äventyret** visar kartan för SL. **Spelarvy i spelet** visar det sparade läget. Före delning kan SL granska planerade synliga startfigurer på ett neutralt hexnät. Efter delning visar redigeraren utkastets starthexar med spelarens kartbild och utforskade yta.
- Under ett spelmöte kan SL välja **Ta hit gruppen via …** i SL Control Board medan gruppens ursprungskarta är aktuell. Detta tar kartan i bruk, flyttar gruppen, gör kartan aktuell och sparar vägen tillbaka. Hela flytten avbryts om någon saknar plats. Avsluta pågående strid före kartbyte.
- Vid manuell placering väljer SL **Öppna eller återuppta kartan** och sedan **Gör aktuell**. När kartan tas i bruk kan spelarna se synliga figurer på utforskad yta.
- Välj **Play** när striden börjar. Avsluta striden och fortsätt utforska. **Återvänd med gruppen** använder sparade positioner efter ett ingångsbyte.
- Återbesök och nya spelmöten fortsätter från spelade positioner och individuella värden. Besegrade motståndare finns kvar i stridshistoriken. En ny aktivering uppdaterar ingångarna och bevarar de spelade figurerna. Anpassa de figurerna i äventyret.

## Växla en karta i taget

Äldre scener fortsätter fungera på övriga kartor. Importera den äldre scenen i utkastet, granska terräng och ingångar och matcha tidigare deltagare individuellt. Kontrollera särskilt flera exemplar med samma namn. En ändrad förlaga kräver ny jämförelse. Flera scener på samma karta behöver separeras före bytet. Fristående scener behåller sina bilder och kopplingar.

Aktiveringen låser den äldre scenen. **Återgå till äldre väg** är tillgänglig fram till första användningen. Därefter kräver återgång separat granskning av spelat läge. Ingen massflytt eller radering ingår.

Versionerna omfattar uppställningen, ingångarna och importerade terränghexar. Kartbild, Kartakademins geometri, ljus och objekt är fortfarande gemensamma. Använd en separat karta om även dessa behöver ändras under jämförelsen. Kontrollera skala, hinder och sikt före bytet. Behåll Gravkapellet i den äldre vägen tills de blockerade starthexarna är rättade.

## Reproducerbara prov

- `npx vitest run tests/place-map-setups.test.mjs` provar bland annat två strider och två möten i en isolerad databas med förenklade kringfunktioner. Provet tar bort de äldre scentabellerna där innan första spelstarten.
- `node scripts/place-map-browser.cjs http://127.0.0.1:5187` mot ett lokalt DEV-bygge provar redigeraren med simulerade nätverkssvar i Chromium. Ange vid behov sökvägen via `CHROMIUM_PATH`.
- `scripts/verify-place-setups.sql` provar befintliga funktioner med SL- och spelarroller på en ren Kandra-installation före exemplet. Kör hela skriptet i samma anslutning. Alla ändringar rullas tillbaka.
- `scripts/kandra-place-example.sql` lägger separat till det permanenta exemplet i DEV om kartan är oanvänd. Upprepning bevarar ändringar. Skriptet startar inget spelmöte och byter ingen aktuell karta.
