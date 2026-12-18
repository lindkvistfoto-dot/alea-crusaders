# PROMETHEUS 42 · Evalin Hugger från Caddo

Prova **Figurer → Auto** i en inbäddad DEV-strid med både SL och spelare. Kontrollera en synlig, aktiv rollperson med namnet Evalin Hugger eller Evalin Hugger från Caddo. Modellen följer kartans 80°-kamera. Spelregler, lager, tärningar, klickytor och nedkämpningsmarkör sköts av den vanliga stridsvyn.

1. Ge Evalin ett kastspjut och lämna andra handen fri. Kontrollera rätt hand, vändning vid ett hörn samt att han landar i rätt hex. Prova vänster hand och höger hand. En okänd utrustning eller sköld behåller kartans ordinarie figur.
2. Kasta mot en synlig motståndare. Kontrollera att ett slutligt synligt avståndsslag bara ger ett kast. Första delen av flykten syns i figurens bildyta. När stridsvyn visar slut på kastspjut ska handen vara tom efter kastet. Testa också att ett tappat eller trasigt spjut försvinner. Renderaren gör inga egna lagerändringar.
3. Prova inkommande träff med och utan KP-förlust. Vänta in en eventuell parering. Byt tur, ladda om, växla till dold flik och byt till 2D. Inget tidigare slag ska spelas upp på nytt. Prova Sparläge, minskad rörelse och samtidig visning med Lyra och Eldsalamandern.

Bystrid 33.5 har fyra närstridsrörelser för spjut. De kräver ett motsvarande närstridsresultat. ALEA klassar Evalins nuvarande vapen som kastvapen. Bekräftat avståndsslag använder därför det nya överhandskastet. Fummel hanteras av den ordinarie stridsvyn.

## Modell och prov

Återskapa modellen med `node scripts/prometheus/pack-evalin.cjs /sökväg/till/a33 features/map/prometheus/evalin-42.bin` från det betrodda originalet i PROMETHEUS 33.5. Modellen har 68 leder och två vikter per hörnpunkt. Spjutet har ett eget indexintervall. Det extra bladet från repetitionsmodellen ingår inte. Lyra och Evalin delar kod för skelettanimering i WebGL 2. Modellerna laddas vid behov från klientbygget. Inga nya databasreferenser eller filer i Supabase Storage.

Kör `npm test -- tests/prometheus tests/combat-background.test.js` för riktade tester.
