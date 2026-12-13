# Realtid i strid, steg 4–6 i DEV

## Vad räknas som levererat?

I ett isolerat prov mäter vi från en bekräftande klickhändelse hos avsändaren tills den sista av alla angivna mottagarvyer uppfyller villkoren vid två på varandra följande bildrutor. Avsändarens lokala resultat mäts separat. Det är en uppskattning av när informationen kunnat visas.

- Förflyttning kräver rätt koordinater, återstående rörelse och en synlig, uppdaterad markör utan pågående förflyttning.
- Turbyte kräver rätt aktiv figur och rond samt en ensam synlig turmarkering från kartan. Den tillfälliga markören räcker inte.
- Skada kräver att rätt loggrad är inläst och att figurens synliga statusfält har rätt KP eller skadevärde.
- Tärningar kräver rätt rubrik, tärningstyper, värden och utfall i det synliga kortet.

`armDelivery` i `scripts/encounter-delivery-probe.mjs` tar redan öppna Playwright-ramar i en och samma webbläsare. Ange ett entydigt knappval, samtliga berörda mottagare och ett känt förväntat utfall. Funktionen returnerar en insamlare. Anropa den efter ett enda separat, godkänt klick. Observatören skickar inga spelhandlingar. Använd separata försök med en förändring i taget. Ett resultat som redan visas diskvalificerar försöket. Dold vy, saknat resultat, utgången tidsgräns eller en tid före klicket ger inget godkänt värde för sista klient. Utskriften innehåller bara antal, tider och måluppfyllelse. Klockorna är jämförbara inom samma webbläsare. Separata enheter kräver egen klockkalibrering.

## Jämförelse den 13 december 2026

Lokalt i Chromium med en sändarvy och tre mottagarvyer. Tabellen visar median och längsta tid till sista mottagaren i millisekunder. Fem körningar per version och fall. Underlaget är för litet för P95.

| Fall | Före, median | DEV, median | Före, max | DEV, max |
|---|---:|---:|---:|---:|
| Förflyttning | 515 | 215 | 523 | 217 |
| Turbyte | 514 | 214 | 515 | 215 |
| Skada | 515 | 214 | 515 | 225 |
| Tärningsutfall | 115 | 114 | 115 | 115 |
| Överlappande läsningar | 258 | 248 | 261 | 264 |

När en extra förgrundsläsning startade under en schemalagd uppdatering minskade antalet fulla inläsningar från 30 till 15 över fem försök. I de tre ordinarie kartfallen behövdes fortfarande en läsning per mottagare. Vid fullständigt mottagna tärningsserier sjönk antalet omedelbara synkläsningar från 15 till 0. Den periodiska kontrollen finns kvar.

I ytterligare ett försök per fall och version fördröjdes en av tre mottagare med 350 ms. Alla tio försök överskred gränsen trots två snabba mottagare. DEV tog 479–596 ms i de fallen. Alla vyer visade rätt resultat inom provets tidsgräns.

## Reproduktion utan speltrafik

Kör från projektroten med installerade projektberoenden, tillgång till baskommitten och Playwright Core. Ange vid behov sökvägar i miljövariablerna CHROMIUM och PLAYWRIGHT_CORE.

```sh
node scripts/encounter-delivery-replay.mjs
ALEA_REPLAY_SLOW=1 node scripts/encounter-delivery-replay.mjs
```

Baskommitten är 8776b09. Provet kör spelarvyns mottagning, samordning av läsningar, tärningskort och statusmarkörer med förenklad karta och simulerade svar. De tre mottagarna har 25–45 ms signaldröjsmål, 40–70 ms synktid och 65–105 ms kartläsning. Den tredje mottagaren saknar direktmeddelandet vid förflyttning, turbyte och skada. Tärningsfallet har tre direkthändelser med 24 ms mellanrum. Riktig tärningsanimation, autentisering, serverarbete, verkligt nät och full bildrendering ingår inte. Använd resultaten för att jämföra klientkod. Det återstår att verifiera 300 ms med riktiga anslutningar.

## Säkerhetsgränser

Den nya schemaläggningen gäller ordinarie DEV. Kandra har en separat försöksväg. Klienten hämtar samma behörighetsfiltrerade karta som tidigare. En signal får starta läsningen tidigare. Resultatet kopplas bara till en matchande, ordnad synk i samma användarsession och vy. Vid osäkerhet används ordinarie läsning. Endast en framgångsrik rendering kan täcka en köad uppdatering som föregår läsningen. Ett tillfälligt turbesked ger ingen behörighet att agera.
