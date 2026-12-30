# PROMETHEUS 164 · Försvar i båda kamerorna

Öppna `/dev-tests/prometheus-164/` i förhandsversionen eller DEV.
Välj **MAX · båda kamerorna** på datorn. Kör först med **Förbered alla par**
och sedan med **Förbered första paret** för att skilja kontinuerlig belastning
från kostnaden när en ny figur kommer in i närbild. Håll fliken synlig.
Provet är fristående och skriver ingenting till kampanjen.

## A–J

| Del | Vad du kan kontrollera |
| --- | --- |
| A · Slaget | Angreppet och den synliga pareringsraden ska avse samma händelse, figurer och utrustning. Enbart färre KP räcker aldrig för att visa ett försök. |
| B · Gard | När pareringen avgörs vänder närbilden figurerna mot varandra. Väntan får varken avslöja utfall eller visa en träff i förväg. |
| C · Astrid | Vid ett misslyckat försvar lyfter hon rätt arm. Svärdet eller skölden viker undan när hugget går igenom. |
| D · Skelettvakt | Kontrollera både sköld och vapen. Vakten kan försvara sig även mot en stav, ett spjut i närstrid eller eldelementaren. |
| E · Lyra | Följ stavens grepp från gard till avvärjning. Vid misslyckande öppnar hon garden och ryggar tillbaka. |
| F · Evalin och eld | Spjut och eldarm har egna rörelser. Kontrollera skillnaden mellan en lyckad parering, ett misslyckat försök och ett avstått försvar. |
| G · Följder | Rustning som tar hela smällen ger en mildare träffreaktion. Skada, KP, fall, mynt och turordning följer samma händelser som tidigare. |
| H · Belastning | Om närbilden tappar en gard eller kontakt används nästa lediga bild för den missade posen. Kartan, tärningarna och ljudeffekterna fortsätter på sin egen tid. |
| I · Stridsmätning | Under Bildflyt visas gard, kontakt, båda momenten och återhämtade försvar per vy. Lyckade och misslyckade försvar redovisas var för sig. |
| J · Kameraprov | Tio försvar fördelade på fem figurer. Varje försvar ska ha rätt rörelse före, vid och efter kontakt i varje kamera. |

## Närbildens gränser

Kamera 2 kan spara två poser per pågående hugg. Ett byte av HTML-panel med
samma tillåtna motiv får behålla dem. En ny handling, ett annat mål, förlorad
sikt, en ändrad position eller utrustning och ett manuellt vybyte avbryter dem.
En pose tas bort efter högst 850 ms eller när hugget är över. En stängd kamera
spelar aldrig upp tidigare handlingar vid återkomst. Om ingen bild blir
tillgänglig i tid kan ett moment därför fortfarande saknas.

Ett dödande hugg mot en följeslagare kräver att båda figurerna redan syntes
i samma tur. För eld krävs dessutom samma framkallning och en tidigare
synlig låga. Ljuskällan slocknar när KP når noll. När stridsdata saknas,
figuren döljs eller framkallningen löper ut avbryts rörelsen.

## Mätning

Den lokala stridsmätningen räknar unika försvar där båda figurerna skickats
till grafiken i minst en vy. Ett försvar räknas som komplett i vyn när den
visar både gard och kontakt. För löpande klipp som saknar en exakt kontaktbild
godtas första bilden inom 0,10 enheter på figurens animationsklocka efter
kontakt. Ett fönster som var stängt under en del av mätningen kan sakna
moment. Siffrorna visar vilka poser som lämnades till grafiken.

Det fristående provet använder exakt kontakttid och kvittenser från WebGPU.
MAX kör 1 800 bildpar över 30 sekunders speltid med 1 888 × 1 888 och
883 × 660 pixlar. För godkänt krävs minst 59,5 bilder/s per kamera och
59,5 par/s, komplett försvar, inga omförsök eller intervall eller svarstider
över 50 ms och P95 för parets svarstid på högst 11 ms. Marginalen är
16,67 ms minus denna P95. Sista bildens presentation på skärmen, nätverk
och spelpaneler ingår inte. Mobilprovet använder en kamera på 1 014 × 1 014.
Mjukvarugrafik och små vyer ger enbart funktionstest.

Kör `npx vitest run tests/prometheus-164 tests/prometheus-companion-defence-164`
för att även prova köstopp, sena svar, sikt och de faktiska ledernas rörelser.
