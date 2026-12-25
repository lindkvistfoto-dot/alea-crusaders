# Tärningsvalvet · MAX 122

Öppna `/dev-tests/dice-max-122/` i DEV. Prova t.ex. `?die=100&stone=ruby&value=37`.
Valvet använder en gemensam 3D-yta och laddar geometrin för den valda tärningen.
Smaragd, rubin och safir delar geometri. Utan WebGL 2 visas en närbild med högsta utfallet.
Provkast är lokala och påverkar aldrig en strid eller kampanj.

## Modeller

T3 är en kub med två sidor per värde.
T4 har tre siffror per sida. Läs utfallet vid den översta spetsen.
Samma siffra syns på de tre sidor som möts där.
T100 använder en tiotalstärning 00–90 och en entalstärning 0–9. Paret 00 och 0 ger 100.
Den ordinarie T10 behåller 1–10. Den och T20 återanvänds från
`src/features/dice/initiative` och `dev-tests/emerald-118`.

## Återskapa de sju nya modellerna

Kör från projektroten med Python 3, NumPy, SciPy, fontTools, GEOS C 3.13 och
Blender 4.3 på sökvägen. Använd fullständig Cormorant Garamond Bold med raka siffror (.lf).

```sh
DICE_FONT=/path/to/CormorantGaramond_700Bold.ttf python3 scripts/dice-max/build.py --out src/features/dice/max
npm test -- tests/dice-max.test.js tests/dice-max-models.test.js
```

Välj en enskild modell med exempelvis `--model t100-tens`.
För redigerbara grundformer kan du lägga till `--blend` och ange en separat utdatakatalog.
JSON-filerna innehåller varje sidas utfall, normal, uppåtriktning och guldets djup.
På T4 avser `value` utfallet när den aktuella sidan vilar mot bordet. Vektorn
`-normal` pekar då mot den översta spetsen. Sidans tre gravyrer finns i `marks`,
där varje `up` är en enhetsvektor i sidans plan från mitten mot rätt hörn,
angiven i modellens koordinater.
Spelets ädelsten och patinerade guld skapas i `src/features/dice/initiative/material.js`.
