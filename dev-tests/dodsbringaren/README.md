# Dödsbringaren i Skelettbyn

Isolerad scen för Astrid Eldhjärta och en skelettvakt. Provet utgår från development på 3f9745fbc1d2. Alla filer ligger i dev-tests/dodsbringaren. Inga ändringar behövs i spelets navigering, regler, speldata, Vite-konfiguration eller stridsloop.

## Prova lokalt

Kör kommandona från projektroten med projektets låsta beroenden installerade.

```sh
npm run dev
```

Öppna /dev-tests/dodsbringaren/index.html på den lokala Vite-servern. Knapparna 1–4 spelar miss, sköldparering, träff respektive nedkämpning. Mellanslag pausar när fokus ligger utanför kontrollerna. Tryck på ett nytt utfall även mitt i en rörelse. Den nya uppspelningen tar över direkt. Välj hexriktning och dra tidsreglaget för att granska kontakten. Under **Jämför regi och försvar** finns den kortare varianten och vapenpareringen.

```sh
node dev-tests/dodsbringaren/pack.mjs Dodsbringaren.html
npx vitest run dev-tests/dodsbringaren/duel.test.js
```

Den fristående HTML-filen innehåller Three.js, text, bilder, ljudsyntes och typsnitt. Öppna den i en webbläsare med WebGL. Inga hämtningar behövs under uppspelningen. Packningen är separat från byggsteget för spelklienten.

## Vad spelaren ser

Regi B ger ett större avstånd mellan uppladdning och kontakt än A i stridszoom. Vid 0,65 s sätter Astrid ned foten. Vid 0,84 s fångar skölden klingan och stoppar rörelsen i cirka 110 ms. Vid miss drar vakten undan överkroppen och Astrid fullföljer rörelsen. Vid vanlig träff återtar vakten balansen. I fallsekvensen glider foten först. Kroppen når marken vid 1,60 s. ARCANE-myntet börjar falla vid 1,79 s och landar vid 2,095 s. Då löper en puls ut längs de befintliga hexkanterna. Ingen automatisk kamerarörelse sker.

Kameran i board.js har ortografisk projektion och 80° höjd över kartplanet. Vertikal kompensation återger radavståndet 1,5 m och bredden √3 m i adventure-hex.js. Strid respektive Person följer nio och fyra hexbredder i adventure-figures.js. Världskoordinaterna för figurernas rötter är fasta. En grupp roterar i steg om 60°. Hand och klinga är sammanfogade under samma positiva transformation. Astrids utrustning i DEV ger vänster hand och sköld till höger. Originalets kalibrering från weapon-motion-preview.js används för grepp till spets. Blad och figurer är modellerade för provet. Bygatan är en ny scenbild inspirerad av Bystrid. Myntet är en nedskalad provkopia av ARCANE:s systemmotiv arcane-nedkampad-skull-coin-v1. Titeln använder ett delurval av Cormorant Garamond, se OFL.txt.

## Bekräftade utfall

Knapptryck spelar lokala testposter genom samma mottagare. Miss, vapenparering och fall återger relevanta fält från avslutade DEV-handlingar utan ursprungliga ID:n. Sköldparering och vanlig träff är konstruerade fall. Provet prenumererar inte på en spelgrupp och gör inga nya anrop. Ingen knapp slår tärning eller skriver till spelet.

För att prova ett sparat besked, välj först rätt handling genom window.dodsbringarenDEV.arm med id, resolution_id, actor, target och weaponHand. Skicka därefter den redan bekräftade raden från combat_actions till window.dodsbringarenDEV.committed. Anroparen ansvarar för urval och att raden är sparad enligt features/map/melee-decision.js och features/combat/runtime.js. Aktivera bara för Astrid Eldhjärta, Skelettvakt och vänster hand. Anropa cancel när vyn lämnas eller en annan handling tar över.

Spelaren ignorerar väntande parering, fel ID, ofullständigt besked, fummel och dubletter. En skyddad träff med noll nettoskada ger en kroppsrörelse utan skadevisning. Ingen animation avgör ett utfall. Ingen annan del av spelet behöver invänta uppspelningen.

## Verifiering

16 riktade tester omfattar sex hexriktningar, bägge regigreppen, fem varianter, vapenkalibrering, fasta hexar, sköldkontakt och ordningen fall–mynt. Den packade filen har även körts i Chromium med nätverket avstängt. Den ordinarie klienten och verklig synk mellan SL och spelare ingår inte i provet.
