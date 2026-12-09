# Living Hex i Äventyrsvyn

## Geometri och figurer

Kartakademins kalibrering ger rutnätets spetsiga hexagoner och befintliga axiala koordinater `q, r`. I V1 ritades bara pekarens målhex. Hero Class-bilden kompletterades med bronsbasen i figurresolverns äventyrsgren och en vald figur fick en gul ellips genom CSS. Äventyrsgrenen visar nu fristående Hero Class-masterbilder eller publicerade HERMES-friläggningar. För en aktör som saknar friläggning används tillgängligt porträtt eller initialer. Kartakademins och den äldre Stridsvyns bildval ligger kvar.

Under kartan växlar SL mellan **Utforskning** och **Strid**. Utforskning pausar den taktiska rundan. Strid tar upp den igen med samma återstående rörelse. Första gången börjar runda ett. I SL Control Board återställer **Nästa runda** rörelsebudgeten och **Avsluta strid** avslutar mötets taktiska rundor på kartan. Under **Hexagonernas utseende** finns rutnätets visningsläge, markeringar, färdväg och intensitet. Inställningarna delas inom kartan och spelmötet.

## Förflyttning

Första placeringen väljer en ledig giltig hex. Flytt av en redan placerad figur söker kortaste gåbara väg med A*, stridens sex grannar, Kartakademins rörelsegeometri, den målade golvmasken och objektens roterade, skalade fotavtryck. En stängd dörr som är markerad **Solid** blockerar även en övergång mellan två fria hexcentrum. Öppna vägglinjer med egenskapen rörelsehinder gör samma sak. Kartbilden i sig ger ingen kollisionsinformation. En sökning som tar mer än en bildruta kan avbrytas när pekaren flyttas. Föremålen har kvar sin fria placering.

Utforskning har obegränsad rörelse. I stridsläge kostar varje steg på vanligt kartgolv ett rörelsesteg. Källan till rundans budget följer Stridsvyns förflyttningsvärde. SL ser återstående steg och om halva förflyttningen passerats. Initiativ, handlingar och attacker tillhör den befintliga stridsmotorn och omfattas inte av rörelseprovet.

## Visning och synk

Hexlagret ligger i befintlig SVG-vy ovanför den Pixi-belysta kartan. Ett upprepat SVG-mönster täcker kartan med konstant antal element även vid utzoomning. Aktörernas konturer, planerade steg och destinationer delar hexgeometri. Vägen och ljusvågen använder tidsbegränsade animationer. Reducerad rörelse respekteras.

Den additiva migrationen `adventure_living_hex` lagrar runda, visningsinställningar och rörelseförbrukning per spelmöte och karta. SL:s transportkommando låser karttillståndet, kontrollerar startposition, angränsande steg, hinder, upptagna hexar och återstående budget, och sparar destinationen i den ordinarie figurraden i samma transaktion. Endast kartans befintliga revisionssignal skickas över Realtime.

Spelaren och SL:s spelarpreview använder samma projektion. Tillhörighet för andra aktörer än rollpersoner visas neutralt. Spelaren får endast återspela en nyligen genomförd rak rörelse som var synlig längs hela vägen och fortfarande är synlig vid läsning. När den raka linjen korsar en rumsgräns eller när figuren tar en omväg visas nästa tillåtna position. Detta täcker även smala hemliga områden mellan två utforskade hexcentrum. SL:s sökväg, hemliga tillhörigheter och andra aktörers budgetar ingår aldrig i spelarsvaret. Den redan skyddade kartbilden maskerar det taktiska lagret.

## Mästerskapsprov

`scripts/adventure-figures-visual.mjs` använder en isolerad spelsession i DEV-preview, publicerade HERMES-bilder för Astrid, Lyra och Evalin och en kalibrerad karta. Testet körs med mus och pekinmatning. Underlaget finns i GitHub Actions-artefakten **living-hex-desktop-mobile** och innehåller skärmbilder samt korta kartinspelningar när FFmpeg finns tillgängligt. PostgreSQL-testen provar den faktiska migrationen, en spärrad dörrpassage, positionskonflikter, budget, kartbehörighet och spelarprojektion.

## Terräng i den inbäddade stridskartan

I överblicksläget följer en kort glimt den sammanhängande terrängens ytterkant. Den röda konturen markerar hinder och den streckade guldfärgade konturen svår terräng. Kartan syns mellan glimtarna. Med standardinställningarna varar varje glimt ungefär två sekunder och återkommer efter 8,4 sekunder. En gångbar öppning mitt i ett område får en egen kontur.

När den aktiva deltagaren väljer **Förflyttning** ligger markeringarna kvar tills valet avslutas. Ett kryss markerar blockerad terräng och en tvåa markerar dubbel stegkostnad. Befintliga markeringar för räckvidd, valbar destination och planerad väg används fortfarande. En ruta utanför räckvidden kan vara fri terräng. Vid flygning följer tecknen stridsmotorns undantag för terräng. Väggar och faktiska golvhinder förblir spärrade.

Visningen använder kartans befintliga hexgeometri och samma klippning för spelarens upptäckta områden. Den arbetar lokalt med terräng som klienten redan har fått. Exempelvis kan SL ha information om privata golvytor och objekt som saknas hos spelaren. Inga nya kartuppgifter skickas. Redigeringsläget i Kartakademin och reglerna för förflyttning är oförändrade.

Reglaget för sken styr glimtens intensitet. Noll döljer glimten. Med reducerad rörelse eller noll animationsintensitet visas bara tunna konturer i överblicken. Förflyttningens tecken fungerar i alla lägen.
