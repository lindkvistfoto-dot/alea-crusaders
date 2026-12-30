# PROMETHEUS 163 · Ben och eld

Öppna `/dev-tests/prometheus-163/` i DEV eller i förhandsversionen.
I spelet väljer du **Astrid MAX**. Det befintliga valet aktiverar nu även
skelettvaktens och eldelementarens nya modeller. Samma stridsregler gäller.

## A–J

| Del | Vad du kan kontrollera |
| --- | --- |
| A · Skelett | Patinerat ben och två ljuspunkter som följer skallen även från sidan. |
| B · Utrustning | Hjälm och sköld med relief, bronsspänne och slitet stål. Kontrollera fästena vid hugg och parering. |
| C · Eldkropp | 24 avsmalnande flamvolymer följer huvud, axlar, armar och fot. |
| D · Ansikte | Iris och pannruna följer rörelsen. Samma tio ansiktsformer och åtta animationsklipp som i originalet. |
| E · Framkallning | Lyra håller en mindre version med 17 flamvolymer. Den blir en egen figur med belysning på kartan. |
| F · Laddning | Kamerorna kan dela avkodade modelldata. Poser och resurser på respektive grafikenhet har separata livstider. |
| G · Geometri | Vakten använder sju ritgrupper och elementaren tre. Kartan använder färre delningar på eldslingorna än närbilden. |
| H · Bildjämförelse | Växla porträtt och helbild i fyra vinklar. Samma pose, ljus och utsnitt för båda modellerna. |
| I · Mätning | Fyra vakter, ett hugg, Lyra, framkallning, upplösning och återgång. Kör i båda ordningsföljderna för att se om uppvärmning påverkar. |
| J · Kontroll | Kör `npx vitest run tests/prometheus-163` och jämför sedan resultat och JSON från fysisk hårdvara. |

## Modellernas kostnad

| Hel modell | 162 | 163 |
| --- | ---: | ---: |
| Skelettvakt | 172 020 | 172 850 |
| Eldelementar på kartan | 155 048 | 138 512 |
| Eldelementar i närbild | 155 048 | 153 128 |

Talen gäller trianglar före eventuella urval för avstånd, utrustning och synlighet.
För vakten minskade de statiska buffertarna för geometri och träffmasker från
8 531 248 till 6 421 336 byte. Övriga resurser och processens totala minne ingår inte i dessa tal.

## Kameraklippet vid 5,5 sekunder

När elementaren tar över bilden behöver Kamera 2 Lyra på nära håll i bakgrunden.
MAX-porträttet och den enklare bakgrundsmodellen har egna poser. Kameran börjar
förbereda den senare under den synliga framkallningen och lägger till den i scenen
först när siktkontrollen släpper igenom henne. Testet kontrollerar att första
bilden efter klippet har med alla tre figurer utan en ny hämtning.

## Så läser du mätningen

Referens 162 använder de äldre modellerna i samma renderare som 163.
Håll fliken synlig. Båda kamerorna följer samma tidslinje på 12 simulerade sekunder.
Den fulla körningen har 720 bildpar med 1888 × 1888 och 883 × 660 pixlar.
Mobilexperimentet har en kamera med 1014 × 1014 pixlar. Förberedelsetiden
redovisas för sig. Det lilla funktionsprovet kör 24 bildpar med förenklad omgivning.

För godkänt 60/60 krävs minst 59,5 bilder/s i varje kamera och 59,5 par/s.
Inga omförsök, bildintervall över 50 ms eller svarstider över 50 ms tillåts.
P95 från start till den sista kvittensen i paret får vara högst 11 ms.
Marginalen beräknas som 16,67 ms minus denna P95. GPU-tiden tas som stickprov.
Små vyer och mjukvarugrafik kan bara ge ett funktionsresultat.

Ett bildintervall mäts mellan färdiga kvittenser. Den faktiska presentationen
på skärmen och arbetet med spelets paneler och nätverk ingår inte i provet.
