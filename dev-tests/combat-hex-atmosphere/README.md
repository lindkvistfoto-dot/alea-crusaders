# Levande stridshexar • DEV-pilot

Syntetisk Askporten-scen utan autentisering eller skrivningar till speldata. Prova **Platt / Levande** och **Förflyttning / Målval**. Båda lägena använder samma hexar och demo-regler. En grön punkt betyder gångbar ruta, cirkel betyder giltigt mål och kryss betyder spärrat. Piltangenter flyttar fokus och Enter väljer. **Återställ** återställer provscenen.

Stenytans kontrast, djup och statiska markeringar ligger i HTML/CSS. PixiJS är ett separat transparent, passivt lager, klippt till kartan och bakom markörerna. WebGL hämtas först när det behövs; en lätt 2D Canvas-reserv målar samma ljuseffekt om WebGL saknas. Vid avstängd rörelse, grafikfel även i Canvas eller `?still` fungerar samma bana helt statiskt. Aktiv ruta får långsam, varm kontur och sex små motes; bara ett godkänt klick eller tryck ger en kort ring. Högst två samtidiga ringar, 30 fps och max 1,5× DPI. Animationen stannar när sidan eller kartan inte syns, samt i Platt-läget. Resize-observatören och renderaren frigörs när sidan stängs.

Piloten ändrar inte stridsvyn eller regelmotorn. Före integration behövs mätning på riktiga spelkartor och verifiering av att kamera, dimma, stridstillstånd och bildlager fortfarande fungerar. Grafikfynd kan återanvändas utan att kopiera demo-reglerna.
