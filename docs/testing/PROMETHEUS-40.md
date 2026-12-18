# PROMETHEUS 40 · Lyra Gråväv

I en vanlig inbäddad DEV-strid väljer du **Figurer → Auto**. Placera en synlig Lyra Gråväv på kartan. Hon ska andas och bära staven från Bystrid 33.5. Prova att markera henne och planera förflyttning. Kartan styr fortfarande fotavtryck, flyghöjd via ICARUS och klickytor.

1. Förbered Eldsalamander över en rundgräns. Kontrollera att handen stannar vid kraftsamlingen och att ett bekräftat lyckat kast utlöser gesten en gång. Vid misslyckande ska kraften klinga av. Prova också Luftväg, Undin och Stenvägg. Övrig magi använder luftgesten som neutral gest.
2. Prova ett stavslag mot en synlig motståndare och invänta pareringen. Kontrollera både SL- och spelarklienten. Staven ingår i modellens utseende. Endast en registrerad stavattack startar slaget.
3. Byt tur, ladda om vyn och växla till 2D. Inget gammalt slag eller avslutat kast ska spelas upp igen. Sparläge använder vanliga markörer mellan händelser.

Underlaget är a33 i PROMETHEUS 33.5. Skapa om den komprimerade modellen med `node scripts/prometheus/pack-lyra.cjs /sökväg/till/a33 features/map/prometheus/lyra-40.bin`. Klienten samplar skelettets sex klipp med upp till fyra vikter per hörnpunkt. Kameran ligger på 80°. Rörelser påverkar aldrig utfall eller väntetider för spelreglerna. Ingen ny databasreferens. Om WebGL 2 i en arbetstråd saknas eller är långsamt återställs ordinarie visning. Prova med `npm test -- tests/prometheus`.
