# PROMETHEUS 169 A–J · provstrid med två kameror

Målet är minst 59,5 bilder/s i varje aktiv kamera och minst 59,5 samtidiga bildpar/s vid 60 Hz. Kamerorna måste samtidigt visa rätt scen i minst samma kvalitet. Ett grönt enhetstest eller två svar från WebGPU räcker aldrig för att godkänna skärmbilden.

## Versioner och provmiljö

Jämför samma sekvens med DEV vid `f5529cfd`, 168 vid `f7bccbab` och den granskade versionen av 169. Använd [Kandra](KANDRA.md) för inloggade prov på betrodd DEV-kod. Anteckna versions-id, GPU, webbläsare, energiläge, skärmfrekvens, zoom, DPR, fönstermått och faktisk renderingsstorlek. Börja på speldatorn och redovisa kontorsdatorn för sig.

Välj Bystrid, GAIA, Film 1 888 × 1 888 vid 80° och Kamera 2 i Realism 706 × 528. Håll båda synliga, med samma terräng, föremål, figurer, skuggor och effektval. Använd normal rörelse. Kör minst tre kalla och tre varma förlopp per slutkandidat. Redovisa varje körning separat.

## Genomförande

1. **Kallstart** · Starta tidtagning före inläsning. Notera första synliga respektive spelbara bild. Gå omedelbart med Evalin, byt till Lyra och kasta första elden. Kontrollera när fonden blir klar. Spara även långsammaste texturbyten. Jämför med en varm körning.
2. **Rörelse** · Välj **Mät flyt** före första steget. Gå, vänd och stanna med varje hjälte. Håll två statister i bild. Zooma åt båda håll. Inkludera tiden då bara kameran rör sig. Välj **Stoppa och visa** efter minst 60 s sammanlagd aktiv rörelse. Upprepa om rapporten visar för kort aktiv tid.
3. **Duell och magi** · Gör ett separat rörelseprov på minst 60 aktiva sekunder. Ta med lyckad och misslyckad parering, träff, fall, framkallning och misslyckad eld. Börja före första försvarsbeslutet och sluta efter återgången. Stäm av antalet synliga försvar mot stridsloggen. Följ samma slag i båda vyerna från gard via kontakt till återgång. Redovisa återskapade kontakter separat.
4. **Byten** · Byt flik, fönsterstorlek, rum, sikt och roll i separata prov. Kontrollera vald flik och att samma kamerayta finns kvar vid behörig omritning. Ingen gammal bild får visas efter indragen sikt. Rotera över bildkanter och upprepa efter 45 och 60 minuter. Följ minne och resursbyten.

## Fyra köprov i DEV

Välj en rad per körning genom att sätta nyckeln `alea.dev.prometheus.169.queue` i flikens sessionStorage för spelets ursprung. Ladda om före nästa prov. Ta bort nyckeln efteråt. Valet läses vid kartstart enbart i development. Kontrollera faktiskt delad eller separat enhet i rapporten. Delning kräver en kompatibel GAIA-scen på fysisk WebGPU med Film eller MAX på kartan och Realism i närbild. Andra kombinationer får sin vanliga reservväg.

| Värde | WebGPU-enhet | Tidigt omförsök för kartan |
| --- | --- | --- |
| Nyckeln saknas | Delad när det går | På |
| `shared-no-retry` | Delad när det går | Av |
| `separate` | Separata | På |
| `separate-no-retry` | Separata | Av |

## Läs rapporten

- **PROMETHEUS 169** visar inskickade par av planerade, enbart karta, enbart närbild, helt missade par, omförsök och uppskattade pulser vid tidigt köstopp. Ett omförsök använder den ursprungliga bildpulsen. När webbläsaren helt uteblir syns luckan i intervallen. Verklig vila på 15 bilder/s räknas separat.
- **Tidsmål vid 60 Hz** · Minst 60 s rörelse med oförändrad konfiguration, fysisk WebGPU i båda vyerna och minst 360 fullständiga köbesked. Minst 59,5 bilder/s per aktiv vy och 59,5 par/s. P95 högst 18,5 ms, P99 högst 25 ms och inget intervall över 50 ms. Inga missade par. P95 från första arbetet till båda köbeskeden högst 11 ms och från pulsen högst 16,67 ms. Kontrollera även det separata strikta partestet. Redovisa andra skärmfrekvenser för sig.
- **Bildkrav** · Granska samma poser i slutlig visningsstorlek. Kontrollera Evalins skugga vid fokusbyte, Astrids kontakt mot marken och Lyras ansikte, hår, stav och lokala eldljus. Granska också skärpedjup, bakgrund och statister. Ingen ny klippning, dubbel skugga, plötslig kvalitetsväxling, tillfällig fond eller utebliven kontakt. Kontrollera klick på hela figuren, fri sikt till figuren och kvarvarande hexmarkering utan guldkontur.
- **Förstorad Realism** · Jämför först ordinarie lilla närbilden. Prova sedan 480 × 360 och 700 × 525 CSS-pixlar som separata körningar. Vid DPR 1 är måtten på fysisk WebGPU 960 × 720 respektive 1 182 × 887. Anteckna avvikande mått och mät om även rörelse och kötid. Jämför aldrig olika bildstorlekar som samma belastning.

För varje körning, spara profil och mått, aktiv tid, frekvens för karta, närbild och par, P95/P99/max, missar, omförsök, kötid, texturbyten, antal korrekta försvar och visuella avvikelser. Kontrollera verklig presentation med en separat bildspårning på datorn. Underkänn en snabbare variant om den tappar bildkvalitet eller rörelse. Behåll mätningen och återgå till föregående godkända inställning.

## Regressionstester

Kör `npm test -- tests/prometheus-169-battle.test.js tests/prometheus-169-dom.test.js tests/prometheus-169-lens.test.js tests/prometheus-169-shadows.test.js` efter installation och sedan `npm run check` med hela projektet. De simulerade klockorna, köbeskeden och enskilda modellproven isolerar fel i koden. Den fysiska provstriden ovan krävs fortfarande.
