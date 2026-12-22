# PROMETHEUS 87 i DEV

Välj **Figurer** i den ordinarie stridsvyn. En ny användare i DEV börjar på **3D · Hög**. Ett tidigare val på enheten finns kvar. **Auto**, **Mellan**, **Sparläge** och **2D** finns kvar för jämförelser. Kandra med snabbprotokollet går utanför denna grafikväg.

| Profil | Måltakt under hugg | Bildpunkter per hexradie | Längsta sida | Skuggor på modeller |
| --- | ---: | ---: | ---: | --- |
| 3D · Bas | 30 | 64 | 1 280 | Av |
| 3D · Hög | 60 | 96 | 1 920 | Av |
| 3D · Realism | 60 | 144 | 2 560 | Hög |
| 3D · Film | 60 | 192 | 3 840 | Ultra |

Måltakten är ett tak. **Bildflyt i DEV** visar vilken renderare som användes, antal figurer och upplösning. Mät bildintervall och P95 under flera fulla hugg. CPU-tiden beskriver arbetet fram till inlämning av bilden. GPU-tiden för den delade scenen mäts inte. Antalet rutor i en programvarurenderad testmiljö går inte att översätta till spelarens grafikkort.

## Ansvar och övergångar

- Äventyrsvyn äger kartläget, inbäddningen och bytet av vy. När en strid visas igen ritas de aktuella figurerna om utan en ny bekräftelse av det senaste utfallet. Paus frigör scen, arbetstrådar och timer.
- Vanliga stridsmotorn äger lagliga mål, synlighet, sikt, rörelse, KP och turordning. Scenen läser befintliga synliga markörer och tar inga klick. Originalet ligger kvar tills första bilden kan visas. Ingen ny databasläsning eller skrivning tillkommer.
- WebGPU provas först, därefter WebGL 2. Vid fel på båda vägarna återfår den tidigare visningen markörerna. Prova igen med knappen vid kvalitetsvalet. Reducerad rörelse och rörelseplanering lämnar kartans vanliga markörer synliga.
- Astrid använder riggen från steg 86 och en separat sköld. Vapenhanden kommer från utrustningen. Den diagonala svingen innehåller tyngdöverföringen. Färger och hår är förenklade för realtid. Detaljerad mimik och separat hårfysik ingår inte. Källfiler för ompackning finns i scripts/prometheus/87.
- Skelettvakter kan dela geometri och ha egna poser. Den delade scenen visar Astrids utgående hugg mot vakt vid träff, miss och parad. Inkommande attacker, Gravgasten och nedkämpande behåller sina tidigare sekvenser. Lyra, Evalin och eldsalamandern får gemensamma viloposer på marken. Förflyttning, flygning och aktiva specialrörelser använder befintliga lager och handankare.

## Spelprov på två klienter

1. Kontrollera SL och spelare i samma aktiva strid med en synlig och en dold vakt. Zooma och markera mål. Kontrollera att den dolda vakten saknas ur spelarscenen.
2. Slå ett hugg, invänta eventuell parad och kontrollera att KP och effekt visas en gång. Upprepa under pågående omritning.
3. Växla till äventyr och tillbaka på samma karta och på separat stridskarta. Kontrollera kamera, tur, spelarens handlingsval och att inget tidigare hugg upprepas. Prova även paus medan modeller laddas.
4. Prova rörelseplanering, flygning, eldsalamander och nedkämpande. Växla under provet till 2D och tillbaka. Kontrollera att inga dubbletter eller osynliga markörer blir kvar.
5. Upprepa med Bas och Hög. Anteckna renderare, skärmupplösning, antal figurer och P95 för aktiva rörelser. Håll rundresan mellan SL och spelare åtskild från lokala bildintervall.
