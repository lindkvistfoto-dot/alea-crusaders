# PROMETHEUS 175 · MAX + MAX på dator

Öppna `/dev-tests/prometheus-173/index.html?plan=175` i förhandsversionen och välj **Starta MAX + MAX**. Låt fliken vara synlig. Efter nio prov väljer du **Spara JSON**. Serien tar 12 minuter plus laddning och uppvärmning. Ett kort funktionstest tar 18 sekunder plus förberedelser och ger inget prestandabesked.

Kartan och närbilden använder båda MAX på samma WebGPU-enhet med den gemensamma kön från 174 A. Varje prov spelar samma lokala strid i Skelettbyn med åtta figurer, gång, hugg, parering och eld. Ordinarie spelinställningar och kampanjdata påverkas inte.

| Prov | K1 · karta | K2 · närbild | Syfte |
|---|---|---|---|
| 1 | 1014 × 1014 | 706 × 528 | Referens med båda kamerorna i MAX |
| 2 | 1440 × 1440 | 706 × 528 | Större karta |
| 3 | 1888 × 1888 | 706 × 528 | Referens för närbilden |
| 4 | 2560 × 2560 | 706 × 528 | Största kartan |
| 5 | 1888 × 1888 | 883 × 660 | Närbildens ordinarie MAX-upplösning i labbet |
| 6 | 1888 × 1888 | 1059 × 792 | Större närbild |
| 7 | 1888 × 1888 | 1412 × 1056 | Största närbilden |
| 8 | 2560 × 2560 | 1412 × 1056 | Båda i högsta provade upplösning |
| 9 | 1014 × 1014 | 706 × 528 | Upprepa referensen och kontrollera förändring |

## Så läser du resultatet

Formatet avser renderade pixlar före visning på skärmen. Ritytans mått kontrolleras för varje inlämning. Kamerornas utsnitt och underlaget för detaljval hålls fasta. Därför står `config.size` kvar på 1014 i protokollet. `rasters` anger beställda storlekar och `dimensions` de uppmätta. Före tidtagningen kontrolleras båda kamerorna vid 1, 10 och 15,4 sekunder. Provet kräver läsbara bilder, samma antal figurtrianglar och samma upplösning på solskuggan vid motsvarande ögonblick. Olika upplösningar ger olika pixlar.

- Varje kombination får en ny scen. Efter uppvärmning med utvalda poser mäts ett sammanhängande varv på 20 sekunder separat i `first`. Sedan mäts 60 sekunder med samma renderare och nya räknare.
- Jämför prov 1–4 för kartan och 3, 5, 6, 7 för närbilden. Prov 8 kan jämföras med 4 eller 7. Om bildtakten eller den tillgängliga GPU-medianen i 9 avviker mer än 10 % från 1 flaggas serien som osäker.
- `trace.gaps` visar de tolv längsta intervallen över 50 ms i respektive mätfönster. Händelser före och efter hjälper oss hitta rätt del av striden. De fastställer inte orsaken. `peakPair` räknar figurtrianglar från samma bildpar. Mark och andra miljölager ingår inte i det måttet.
- GPU-tid för ett bildpar summerar de två uppmätta kameratiderna för samma puls. Latens går från bildpuls till sista kökvitto. Mätningen avser inlämning och kvitton. Skärmens slutliga bildvisning mäts inte.
- Enbart den följande minuten prövas mot 60/60 enligt [174](PROMETHEUS_174.md). Alla tre serier, K1, K2 och par, måste klara gränserna. Bedöm varje upplösning i `results`. Fältet `firstComplete` avser bara det första varvet. Fältet `withinTarget` gäller följande minut även om båda vyerna inte blev klara varje gång under det första varvet. `verified` gäller hela serien och kräver även stabila kontroller. Ett streck betyder att måttet eller beviset saknas.

En dold flik eller förlorad WebGPU-enhet avbryter körningen. Färdiga prov kan exporteras och sparas tillfälligt per flik där det stöds. Filen innehåller mätdata utan bilder eller kampanjinformation.
