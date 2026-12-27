# PROTEUS 133 · Kamera 2

## Kör på datorn

Packa upp PROTEUS_133_Kryptan.zip. Öppna PROTEUS_133.html i Chrome eller Edge med hårdvaruacceleration. Modellerna, kartan och PixiJS ingår. Ingen installation eller kampanjinloggning behövs.

1. Behåll WebGPU, kartbredd 1500, MAX optimerad på kartan och MAX i Kamera 2. Tryck Starta 3D och sedan Spela. Välj -8° i Kamera 2 för att matcha referensprovet från 132. Använd Eld, Morgon, fackla och kastskuggor.
2. För en snabb kontroll väljer du Bytestest på kartan och 15 s i Mättid. Tryck Mät valt läge. Håll ögonen på Lyra i Kamera 2 vid sekund 5 och 10. Kartan ska växla utan att avbryta rörelsen i närbild.
3. Välj 60 s och Kör testserien. Låt fliken vara synlig. Åtta minuter plus uppvärmning, kalibrering och modellinläsning. Spara JSON. Rapporten innehåller alla prov sedan senaste omladdningen. Ett kort prov bedöms separat.
4. För jämförelse på samma bildruta kan du pausa vid 1,50 s, välja MAX fri eller MAX optimerad på kartan och trycka Starta 3D igen. Manuella byten och förberedelser mellan testfall kan fortfarande ta tid.

## Åtta prov

| Karta | Kamera 2 | Kartbredd i pixlar |
| --- | --- | ---: |
| 3D | MAX | 1500 |
| MAX fri | Av | 1500 |
| MAX fri | MAX | 1500 |
| MAX optimerad | MAX | 1500 |
| Bytestest, 3D och MAX optimerad var femte sekund | MAX | 1500 |
| Auto 60 | MAX vid start av kalibrering | 1500 |
| Auto 60 | MAX vid start av kalibrering | 1920 |
| Auto 60 | MAX vid start av kalibrering | 2560 |

Kamera 2 är kvadratisk med sidan 66 procent av kartbredden. Kartan är 66 procent så hög som bred. 2560 anger kartbredd, inte fönstrets storlek. Testet använder samma åtta figurer som 132. I Kamera 2 syns en separat Lyra i samma rörelsefas.

## Vad som har ändrats

- A–B. Modeller, skuggor och shaderprogram värms upp före spel. Auto behåller färdiga lägre kartnivåer i reserv. Vid sänkning ritas nästa pose i den förberedda kartvyn innan den blir synlig. Kamera 2 behåller sin Pixi-instans.
- C. Auto mäter bildintervall och tillgängliga GPU-tider för varje vy. Kalibreringen prövar 3D och därefter optimerad MAX om 3D klarar målet. Bara om även BAS missar målet kan Kamera 2 i 3D prövas före spel. Under spel kan Auto sänka kartnivån efter två långsamma block om 30 intervall. Inga provuppväxlingar under spel. Ny kalibrering via Starta 3D.
- D. MAX fri använder 132:s ursprungliga inställningar. MAX optimerad bevarar antalet hårstrån men glesar ut punkter på långa strån på kartan. Astrids hår slipper kasta en egen skugga. Kartan behåller riktade skuggor och använder en enklare ljusprofil utan den extra skuggpassagen från magin. Upp till 1920 används vissa av Lyras kropps- och kläddelar från 3D med MAX-material. Vid 2560 används hela hennes ytgeometri. Kontrollera särskilt hår, huva, mantel, händer och glöd. Ingen förenkling av Kamera 2 i MAX.
- E. Vyerna delar avkodade modelldata för Lyra på CPU. Pixis GPU-resurser är separata per renderare. Reservvyer kostar minne. Rapporten visar både aktiva vyer och residentBytes för alla kvarvarande Pixi-vyer. Det är uppskattade textur- och buffertstorlekar, inte totalt grafikminne eller systemminne.
- F–G. MAX solo mäter kartan isolerat. JSON innehåller förberedelsetid, kalibrering, nivåer, bildintervall, längsta intervall, antal över 50 ms och GPU-stickprov. changes visar byten med gapBefore och gapAfter i ms. Dessa intervall avser schemalagda bildrutor, inte en direkt mätning av när skärmen uppdaterades.

Målet är minst 57 fps, P95 högst 18,5 ms och högst en procent intervall över 50 ms under en hel minut med alla figurer. Mjukvarurendering ger ingen hårdvarubedömning. Auto kräver hårdvaruacceleration. Denna testscen är isolerad från kampanj och databas.

## Grenversion

I ett grenbygge finns provet på `/dev-tests/prometheus-89/?proteus=133`. Där läses modellpaketet från den lokala Lyra_131_Proteus.html efter SHA-256-kontroll. För den fristående HTML-filen behövs ingen separat modellfil.
