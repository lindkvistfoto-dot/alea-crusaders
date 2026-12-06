# Kampanjinnehåll och två kampanjval

Kampanjen äger sina presentationer, händelser, SLP, fiender, platsstruktur,
platser, kartor, stridsscener och kampanjbilder genom `campaign_id`.
Använd de befintliga tabellerna: skapa inte en andra kampanjkatalog.
Relationer mellan sådana poster ska bevara samma kampanj. Den här migrationen
stänger luckan mellan en stridsscen och dess källhändelse. Om händelsen tas
bort ska stridsscenen och dess kampanj ligga kvar.

- **Administrera kampanj** väljer ett behörighetskontrollerat mål för
  läsning och sparande. Bytet ändrar inte den aktiva spelkampanjen, förstasidan,
  spelarnas vy eller spelmöten. En öppen editor stängs när dess behörighet
  eller val upphör att gälla. Spara alltid med kampanj-ID och post-ID.
- **Spelkampanj** är en separat kontext för aktiva kartor, upptäckter, strider,
  journal och möten. Inget i kampanjadministrationen byter denna kontext.
- **Systembibliotek** är gemensamma definitioner. Kampanjen kan referera
  till systemobjekt eller en gemensam ljudkälla. Placering, lokal notering
  och publicering är däremot kampanjens. Karriärutfall och troféer behåller
  sina egna regler och migreras inte.
- Första verktyget med skrivstöd är privata, planerade **Händelser**.
  Ny händelse startar dold; redigering får inte aktivera eller publicera den.
  REST-uppdateringen kräver oförändrad tidigare version och databasens RLS
  kontrollerar alltid behörigheten. SLP, platser, kartor, stridsscener, fiender
  och bilder kan listas i valt sammanhang. Gamla redigerare sägs uttryckligen
  följa spelkampanjen tills de byggts om.

Prov: spela i Skelettbyn, välj Kandra administrativt och spara en privat
händelse. Växla till Skelettbyn och tillbaka. Bara Kandra får posten,
spelkampanjen förblir Skelettbyn, och en spelare får inte se utkastet.
