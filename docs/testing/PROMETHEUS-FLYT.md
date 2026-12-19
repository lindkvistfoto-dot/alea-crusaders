# Mät bildflyt i DEV

Öppna en vanlig aktiv DEV-strid med 3D och rörelser påslagna. Kandra-snabbtestet och vissa isolerade prov använder en annan visningsväg. Välj **Mät flyt** vid **Figurer** i kartans kameraverktyg. Mätningen är lokal på den aktuella enheten och är avstängd från början.

1. Prova Astrid mot skelettvakten några gånger. Inkludera en parering. Välj **Stoppa och visa** och läs av duellens måltakt och tider. Kontrollera att vila mellan anfall saknas i statistiken.
2. Gör en ny mätning med en aktiv rörelse för Lyra, Evalin eller Eldsalamandern. Kontrollera att WebGL-raderna visas. En stödd GPU-mätning kan behöva flera bilder innan det första svaret kommer.
3. Upprepa på SL:s och spelarens enheter. Håll zoom och grafikläge lika vid jämförelser. Prova först efter laddning och sedan med uppvärmda modeller. Notera antalet prover. Enstaka bilder räcker sällan för slutsatser.
4. Prova att växla flik och avsluta striden. En ny mätning ska börja tom. Vanliga kontroller, turväxling och grafikkvalitet ska fungera som tidigare.

## Läs rapporten

- **Bildpuls** avser webbläsarens animationsanrop under duellen. **Bildintervall** avser tiden mellan bilder som kopierats till kartlagret under samma rörelse. En 60 Hz-skärm kan ha 16,7 ms i bildpuls och en duell på 30 bilder/s samtidigt ha 33,3 ms i bildintervall. Ett långt intervall överstiger 1,5 gånger duellens målintervall. Räknaren avser hela mätningen.
- **CPU-arbete** är förfluten tid för beräkning, ritning och kopiering i duellens bakgrundstråd. **Tur och retur** mäts från begäran till svar, inklusive väntan i klienten. **Bildkopiering** är tiden för kartlagrets bildbuffert. Viloläge och den särskilda slutsekvensen för myntet ingår inte i dessa rader.
- **WebGL** avser aktiva rörelser och magiförberedelser. Arbetstrådens tid omfattar bland annat kommandon och skapande av bild. Tid till kartan omfattar hela vägen från begäran till applicerad bild och kan inkludera första laddningen.
- **GPU** är uppmätt tid för ritkommandon via EXT_disjoint_timer_query_webgl2. Bara färdiga, giltiga svar räknas. Utan stöd eller utan svar visas en förklaring. Enbart en processorrenderad duell ger inga GPU-prover.
- Tiderna överlappar. De visar förfluten tid i millisekunder och säger inget säkert om processorns procentbelastning, fysisk skärmpresentation eller nätverkstid. Tabellen visar de senaste 300 värdena per rad. P95 är värdet vid den 95:e percentilen. Jämför med median och max för att hitta enstaka hack.

Mätningen gör inga nätverksanrop och lagrar inga person- eller stridsuppgifter. Under ett prov kan den som felsöker även läsa `window.aleaPrometheus.measurement.snapshot()` i stridsramen. Ny mätning nollställer statistiken.
