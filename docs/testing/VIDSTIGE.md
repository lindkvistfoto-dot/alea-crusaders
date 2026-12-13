# Vidstige: gångna hexsteg

* Den gemensamma händelseloggen får en `play.walked`-post för en lyckad, markbunden förflyttning av en rollperson. Den innehåller faktiskt gångna hexsteg, inte terrängkostnaden. Strid använder antalet utförda steg även om en effekt avbryter resten av rutten.
* Placering, kartbyte, knuff, flygning och förflyttning av SLP räknas inte. Ångrat drag korrigerar bara den återställda kombattantens steg i den ronden. Ersatta Kandraövningar filtreras bort av befintlig statistiklogik. Experimentella separata Kandra-RPC:er loggar inte Vidstige.
* Stridsrapportens rollpersonskort visar registrerade steg under Striden, Spelmötet och Karriär. Äldre perioder utan stegposter visas som ”Inte registrerat”, inte 0. Spelmötet inkluderar utforskning. Karriär är inom samma kampanj och omfattar de avslut som läsaren har åtkomst till. Rutten visas inte.
* Ingen retroaktiv uppskattning och ingen automatisk utdelning i denna ändring. Gränserna 100/500/1 000 ändras inte.

## DEV-prov innan LIVE
1. I utforskning, gå en väg som svänger. Prova ogiltig väg och därefter vanlig placering. Bara den gångna vägen ska räknas.
2. I strid, gå två hexar med en terrängkostnad större än två. Prova en väg som avbryts under en yteffekt. Loggen ska bara spara faktiskt utförda steg.
3. Ångra det senaste draget innan nästa kombattant börjat. Kontrollera steg för den återställda rollpersonen, en annan rollperson och föregående rond separat. Nollställ därefter en Kandraövning och verifiera att ersatt övning inte räknas.
4. Avsluta striden och kontrollera alla tre vyer som SL och spelare. En äldre strid utan registrerade steg ska inte visa noll. Granska behörighet för avslut i annan kampanj.
5. Jämför samma stridsrutt med och utan ändringen. Ingen ny nätverksbegäran, men den transaktionella loggpostens kostnad behöver mätas i drift.
