# Astrid 77 och skelettvakten i DEV

## Kontrakt för spelmodeller

Blender-originalet är källa för form, kurvor och material. Behåll riggens vilopos, benaxlar och längder i exportadaptern. Varje modell anger en formatversion, en egen revision och vilka leder som får påverka dess vertexar. En ändrad rörelse kräver ingen ny modell. Vapen och andra tillbehör binds separat. För en annan kroppsform ska fotkontakt och räckvidd anpassas innan samma rörelse återanvänds.

Denna pilot använder den redan granskade duellens 58 matriser, inklusive utrustning och motståndare. De utgör tillsammans en palett för två figurer. De är inte ett nytt ledantal för den planerade gemensamma 55-ledsriggen. Vid export till den riggen behövs en explicit översättning mellan ben och matriser. En matris kan bära längd i sin tredje axel. Normaler använder enhetsaxlar.

### Binärt leveransformat PSK2

Gzip, little endian. Fyra uint32 i filhuvudet ger signaturen 0x324b5350, revisionen, antalet vertexar och antalet index. För Astrid är revisionen 77. Efter vertexarna följer trianglar som uint32-index. Laddaren validerar storlek, profil, leder, ytor och gränser före uppladdning. Spelmotorn läser formatet genom duel-model.js.

| Byte i vertex | Typ | Betydelse |
|---|---|---|
| 0–11 | 6 × int16 | Två ledlokala positioner i steg om 1/8192 |
| 12–14 | 3 × uint8 | Två ledindex inom 0–39 samt andra ledens vikt i steg om 1/255 |
| 15–18 | 4 × uint8 | Grundfärg sRGB samt metallandel |
| 19–21 | 3 × int8 | Normal i dominerande ledens lokala bas, signerad och normaliserad |
| 22–23 | 2 × uint8 | Ytklass samt råhet i steg om 1/255 |
| 24–29 | 3 × int16 | Viloposition i steg om 1/8192 för ytstruktur. Astrids ögon ligger vid z = 0 och ansiktet är vänt mot +y |
| 30–31 | 2 × uint8 | Lokal omgivningsskuggning och reserverad byte |

Ytklass 0–7 anger bas, hår, hud, öga, metall, läder, tyg och päls. Spelmodellen använder bakad grundfärg per vertex för utvalda nyckelytor. Övriga detaljer använder materialprover, kurvor och geometri. Ögonblänk tillkommer vid rendering. Ingen studioscen, spellogik eller persondata ligger i formatet.

## Återskapa modellen

Använd den låsta studioposen i Blender 4.3.2 och en separat Python-miljö med numpy, scipy och fast-simplification. Kör från projektroten. Använd en privat arbetskatalog utanför Git för mellanresultaten.

```sh
WORK=$(mktemp -d)
SOURCE=/path/Astrid_77.blend
blender -b "$SOURCE" --python-exit-code 1 -P scripts/prometheus/extract.py -- "$WORK/geometry.npz"
blender -b "$SOURCE" --python-exit-code 1 -P scripts/prometheus/bake77.py -- "$WORK/surfaces.npz"
blender -b "$SOURCE" --python-exit-code 1 -P scripts/prometheus/strands77.py -- "$WORK/strands.npz"
python scripts/prometheus/detail77.py "$WORK/geometry.npz" "$WORK/surfaces.npz" "$WORK/strands.npz" features/map/prometheus/astrid-77-detail.bin
npx vitest run tests/prometheus*.test.js
ALEA_BUILD_ENV=development npm run build
```

## Visning

En gemensam ortografisk kamera täcker fem hexradier. Samma pose styr händer, vapen, båda kropparna, belysning och kontakt. WebGL2 i duellens arbetstråd bygger en skuggkarta, ritar markkontakter och testar djup i samma yta. Den färdiga bilden överförs som ImageBitmap till kartan. Beräkningen av pose och spelutfall ligger kvar utanför grafikprogrammet. Bytet till WebGL2 kräver inga nya motorberoenden i tärningslådan.

Den äldre PSK1-vägen med synkron återläsning är bortkopplad från arbetstråden. En sen PSK2-laddning får tas i bruk vid vila eller inför nästa handling. En misslyckad GPU-bild lämnar tillbaka den aktuella posen till CPU. Vid nedkämpning separeras segraren från den fallna figuren innan myntet landar. Bevaka även den omvända riktningen och se till att varje tillfällig bild släpps vid avbrott och omritning.

## Kontroll i stridsvyn

1. Välj Auto, Astrid och en angränsande skelettvakt. Kontrollera båda händerna, skölden, sex riktningar, hugg, parering, inkommande slag och nedkämpning. Granska skuggor och gemensamt djup vid kontakt.
2. Jämför samma sekvens i Mellan, Sparläge och 2D. Kontrollera att tärningar, skada, träffsignal, tur och målyta följer samma händelse. Byt grafikläge under ett slag. Inga figurer får bli osynliga efteråt.
3. Blockera hämtning av astrid-77-detail i en isolerad provklient. Kontrollera att striden kan fortsätta på CPU. Kontrollera även att en sen hämtning inte byter figur mitt i ett hugg.
4. Kontrollera Gravgasten, Lyra, Evalin och Eldsalamandern separat. De använder sina tidigare vägar. Se [Mät bildflyt](PROMETHEUS-FLYT.md) för tolkning av mätvärden.
