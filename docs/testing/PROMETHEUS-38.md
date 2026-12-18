# PROMETHEUS 38 i DEV

## Skelettvakten går till anfall

I äventyrsvyn kan en synlig skelettvakt nu anfalla Astrid Eldhjärta med kortsvärd. Vakten laddar över bakre benet, kliver in och drar tillbaka klingan efter hugget. Astrid kan vika undan, ta emot med skölden eller möta hugget med Dödsbringaren. En träff som rustningen tar upp ger en kortare rekyl. Vid nedkämpning faller Astrid och ARCANE-myntet landar på hennes hex. När Astrid angriper kan en vakt med både sköld och kortsvärd parera med klingan och behålla skölden i andra handen.

Figurerna behåller sin plats och färg på kartan. Den aktiva anfallarens och målets id avgör vilka två som rör sig. Vid flera angränsande vakter visas de vanliga kartfigurerna mellan slagen. Underlaget är de ordinarie synliga stridsraderna. Inga nya anrop, ändringar i spelregler eller databasfält behövs.

## Prova i den vanliga stridsvyn i DEV

1. Välj **Figurer → Auto**. Placera Astrid med Dödsbringaren och sköld intill en skelettvakt med kortsvärd. Båda ska vara på marken och uppta varsin hex.
2. Låt vakten anfalla. Vänta med försvarsbeslutet och kontrollera att hugget väntar. Prova lyckade pareringar med båda föremålen. Kontrollera även miss, absorberad träff, skada efter misslyckad parering och nedkämpning.
3. Prova en andra vakt, gärna med annan utrustning. Växla anfallare och kontrollera att bara rätt par deltar. Prova även Astrids eget anfall mot båda.
4. Kontrollera att mynt och fall hamnar på försvararens hex och att ljudet bara hörs en gång när ljud är på. Rita om kartan och ladda om sidan. Avslutade slag ska inte spelas igen.
5. Prova **Mellan**, **Sparläge** och **2D**. Kontrollera att den ordinarie markören återställs när du byter till 2D efter ett fall. Vid hög belastning kan klienten sänka kvaliteten själv.

## Teknik och avgränsning

Vaktens rörelser i `features/map/prometheus/guard-38.js` och Astrids rörelser från steg 37 registreras i `rigs.js` mot samma modell med 58 leder. Ett utrustningsval behöver sex startbilder, en per riktning. Flera vakter med samma utrustning delar bilderna. Arbetstråden får inga spelar-id eller stridsrader.

Detta gäller vanliga inbäddade DEV-strider. Andra varelser, vapen utanför kombinationen, flerrutorsfigurer, dolda mål och särskilda testflöden ligger utanför provet. Befintliga kvalitetsval och minskad rörelse gäller fortfarande. Kontrollera synk mellan inloggad SL och spelare separat, liksom bildfrekvens på fysisk mobil.
