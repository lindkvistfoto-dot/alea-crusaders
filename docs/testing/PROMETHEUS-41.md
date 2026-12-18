# PROMETHEUS 41 · Eldsalamandern i DEV

Prova **Figurer → Auto** i en inbäddad DEV-strid. Framkalla en eldsalamander med Lyra och placera den från reserven. Prova även fyra grad 1 från Dödsbringaren. En befintlig synlig eldande ska stå i vila efter omladdning. Bekräfta med en SL- och en spelarklient. En dold figur, reserv eller saknad synlig eldpose får ingen 3D-ersättning.

- Kontrollera den stigande elden i bröstkorgen. En figur som förflyttas följer kartans bana. Prova en bekräftad närstridsattack och ett försvar, med och utan KP-förlust. Den ordinarie markören tar över vid nedkämpning. När varaktigheten löper ut ska upplösningen följa den befintliga kamerarörelsen och tidtagningen.
- Kontrollera fyra grader. Rörelsen skalar efter kartans befintliga tabell, oberoende av rutorna 1/1/3/4 och ljusradien 2/3/4/5. Prova Sparläge, 2D, minskad rörelse, dold flik och dold varelse under en animering.
- Fyra andar delar samma geometri, arbetstråd och eldmaterial, med egna faser. Kartan äger ljuset, positionen, den blå markeringen och klickytan. Inga ändrade spelregler, databasreferenser, bildlänkar eller uppladdningar till Supabase.

## Underlag

Eldmodellen och materialet utgår från PROMETHEUS 34.3. Överkroppens HM08 kommer från MakeHuman Community via MPFB2, CC0 enligt källprojektets dokumentation. Ljus och eldstråk för kartan renderas mot transparens. Den gemensamma riggen har åtta källklipp. Sju används för vila, rörelse, anfall, försvar, träff, frammaning och upplösning.

För nytt modellbygge, kör `python3 src/model.py` i Kallkod i version 34.3 efter att ha skapat katalogen work. Kör sedan `python3 scripts/prometheus/pack-fire.py /sökväg/till/Kallkod features/map/prometheus/element-41.bin` från ALEA. Testa med `npm test -- tests/prometheus`.
