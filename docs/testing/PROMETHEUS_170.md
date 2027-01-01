# PROMETHEUS 170 A–J · Stridsfigurer i PixiJS 3D

Jämför med [DEV 169 vid 4a2fc346](https://github.com/lindkvistfoto-dot/alea-crusaders/commit/4a2fc346076af084c2d0a6388b1ae7dbdcf14477). Målet är samma eller bättre bildkvalitet och 60 samtidiga bildpar/s. Ingen ändring av profilernas upplösning, bildfrekvens, spelregler eller synlighet ingår.

## Vad som ändrats

| Del | Beteende | Viktig kontroll |
| --- | --- | --- |
| A | Delat modellunderlag mellan vyer för Astrid 86 och Gravgasten. Sista användaren avbryter jobbet. | Stäng och öppna en kamera medan den andra laddar. Varje vy ska ha egen pose och egna Pixi-resurser. |
| B | Bakgrundstrådar packar upp geometri för Astrid och Lyra och förbereder Gravgasten. Samma källdata används vid lokal reservkörning. | Kontrollera både arbetstråd, avbrott och reservväg. En tidig pose kan fortfarande kräva beräkning på huvudtråden. |
| C | Lyras hår i 3D samlas i 22 delar i stället för 47 inom samma texturer. Alla 26 436 strån och båda ändarna bevaras i ursprunglig ordning. | Jämför hårfäste, huva och kontur vid kamerarörelse. MAX använder sina egna kurvor. |
| D | Kameran fördelar segment jämnare i håret på passiva statister. Film kan förbereda kartans detaljnivå medan modellen ännu är dold. | Byt fokus eller påbörja ett försvar mitt i ett detaljbyte. Den skyddade figuren ska få tillbaka sin ursprungliga geometri direkt. |
| E | Evalins fjädrar på hals, strupe och kropp förenklas inuti sammanhängande ytor i bakgrunden. Öppna kanter skyddas. | Kontrollera profil, näbb, blick, spjut och händer. Gå från långt avstånd till närbild. |
| F | Astrid 86 delar uppackade ytor, träffmasker och rörelsedata. Lokala index får 16 bitar där antal och justering tillåter det. | Jämför spegelvänd utrustning, midja och alla träffzoner. |
| G | Gravgasten läser bara den använda detaljnivån och delar förberäknade kedjerörelser. Väntan kommer först, sedan övriga stridsklipp. | Låt två gastar agera vid olika tider. Kontrollera första uppresningen, båda klorna och fallet. |
| H | Minnet för eldens grundform kan delas. Miniatyren i handen saknar den dolda nederdelen och fristående markflammor. | Jämför ögon, käke, eldljus, lyckad framkallning och hur misslyckad eld vissnar. |
| I | Skelettvaktens fasta ledvikter lagras exakt som byte. Där det går används kortare index även utanför MAX. | Prova flera samtidiga vakter, byte av mål, svärd, sköld och parering. |
| J | Mät flyt visar vilka modelltyper som bidrog med trianglar i samma bild vid den högsta totalsiffran i respektive mätgrupp. | Kontrollera kartan och Kamera 2 var för sig. Statister markeras separat. Lika modeller summeras utan namn eller id på kombattanter. |

## Kontrollerad jämförelse

Lokala prov med PixiJS 8.24.0 och @pixi/3d 0.2.0. Film på kartan vid 1 888 × 1 888, 80° och 90 renderade pixlar per hexradie. Kamera 2 i Realism vid 706 × 528. De geometriska jämförelserna gjordes när detaljnivåerna var färdiga. Testet i `tests/prometheus-170-detail.test.js` låser uppställningen och kontrollerar fokusskiftet.

| Mätvärde | 169 | 170 |
| --- | ---: | ---: |
| Kartans figurtrianglar, tre hjältar och fyra vakter | 2 449 651 | 2 449 651 |
| Kamera 2 med Evalin främst, Lyra och Astrid bakom | 2 979 577 | 2 772 633 |
| Därav Lyra i bakgrunden | 1 945 200 | 1 738 256 |
| Lyra med stav i fokus, trianglar | 2 513 428 | 2 513 428 |
| Evalin med spjut i fokus, trianglar | 656 720 | 656 720 |
| Evalin långt bakom Lyra i ett separat prov | 596 168 | 573 534 |
| Eldsalamandern i handen i Film, trianglar | 104 504 | 85 688 |
| Fullstor eldsalamander i Film, trianglar | 112 712 | 112 712 |
| Astrid, unika byte för geometri i två vyer | 35 925 432 | 16 075 248 |
| Skelettvakt i Film, byte för geometri inklusive träffmask | 8 531 248 | 6 983 536 |

Byte avser valda arrayer i CPU-minne. Antal modelldelar kan skilja sig från antalet ritanrop. Triangelräkningen följer figurernas valda geometri. Separat skugggeometri, fristående effekter, terräng, pixelkostnad och GPU-tid måste mätas för sig.

## Bildprov

I Chromium med WebGPU via SwiftShader jämfördes renderade RGBA-värden mot 169. De sex figurerna i vänteläge vid 1 000 ms, en i taget i båda kamerorna, gav tolv identiska bildpar. Vid dubbelbilder med Evalin eller Lyra som huvudfigur jämfördes också en passiv figur med 1,35 enheters sidoförskjutning och 1,75 respektive 8,6 enheters djupskillnad i kamerans koordinater.

| Bifigur | Kortare avstånd, ändrade pixlar | Längre avstånd, ändrade pixlar |
| --- | ---: | ---: |
| Lyra | 1 676 av 372 768 | 165 av 372 768 |
| Evalin | 347 av 372 768 | 317 av 372 768 |

Skillnaderna i dubbelbilderna behöver även bedömas i rörelse. Enstaka bilder kan inte visa om en växling flimrar. Separata kontroller av elden jämför alla tio uttryck med modellens XYZ-värden samt formerna i handen och i full storlek.

## Prov på fysisk dator

Kör `npm test -- tests/prometheus-170` och följ [protokollet för två kameror](PROMETHEUS_169.md) på samma dator före och efter ändringen. Kör Film med Realism först och MAX separat. Behåll samma ljus, utrustning, upplösning, zoom, hastighet och innehåll. Börja med kalla resurser, upprepa med varma resurser och spara resultaten var för sig.

1. Öppna **Mät flyt** före första rörelsen. Panorera, zooma och växla mellan Lyra och Evalin med två statister bakom dem. Kontrollera nya modellraden i båda vyerna. Bilden med flest trianglar behöver inte vara den långsammaste.
2. Prova fyra vakter, en duell, två gastar och lyckad respektive misslyckad eld. Testa klick på figurens huvud och fötter även utanför hexen. Kontrollera att hexmarkeringen ligger på marken och att guldkonturen förblir borta.
3. Kör minst 60 aktiva sekunder per delprov. Jämför frekvens per kamera och samtidiga par, missade par, P95, P99, längsta avbrott och kötid. Kontrollera faktisk presentation separat. Följ gränserna i protokollet för 169 och underkänn varje synlig försämring även om bildtiden blir bättre.

Mjukvarurenderingen och modelltesterna ger ingen verifierad 60/60-siffra på ett fysiskt grafikkort.
