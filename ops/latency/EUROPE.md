# Europeiskt kortprov i Kandra DEV

Provet använder samma 64 kommandon som steg 26 och 27. Fyra värmer upp klienterna. De följande 60 växlar mellan direkt REST och SL-kommandot med sex anslutna spelarvyer. Samma tidsmål, behörigheter, kontroller av speldata och städning gäller.

## Val av körmiljö

Administratören kan ange en befintlig betrodd körmiljö med repository-variabeln `KANDRA_EU_RUNNER`. Värdet ska vara en unik runner-etikett som bara matchar den avsedda europeiska miljön. Använd en isolerad, tillfällig Linux x64-miljö för betrodd DEV-kod, med Chrome, psql, jq, curl, Python 3 och bash. Den måste vara godkänd för samma DEV-hemligheter som Kandra-jobbet. Använd aldrig en publik, delad eller okänd runner eller en proxy för att kringgå platskontrollen.

Utan variabeln kontrolleras platsen på GitHubs vanliga Ubuntu-maskin. Standarden garanterar ingen europeisk placering. Körningen avslutas före inloggning och skapande av kampanj om antingen utgående land, Cloudflares nod eller noden för DEV-anropet är okänd eller utanför den europeiska listan. Ingen automatisk ny körning startar.

## Start och resultat

På en granskad ändring till development väljer exakt `mode=step28` på första raden i endurance-run.txt Europaprovet. Ändra också markörens beskrivning vid nytt prov. Om manuell körning finns, välj development och europe. Ordinarie manuell körning utan valet är fortfarande två timmar. Ersätt hela markören för nästa standardprov.

Kontrollera `region.json` först. Ett avslag är ett placeringshinder och säger inget om spelprestanda. Under provet granskas nodkoden i varje förflyttningssvar och klienternas API-svar. Godkänd rutt kräver 64 förflyttningssvar och minst ett verifierat svar per spelare. Se `location` i summary.json. Rapportera en ofullständig eller blandad rutt separat. Ingen platsinformation från testerna ska användas för att identifiera spelare.

Nodkoderna avser HTTP-trafiken. De bevisar varken fysisk serverplacering i en viss stad eller vilken nod varje WebSocket använde. Jämför först med Supabases aggregerade DEV-logg för provets tider. Jämför därefter median, p95, skillnad mellan spelare och bortfall. Samla aldrig hela nätverksspår eller anropshuvuden i testartefakterna.

## Blandat kontrollprov 40F

Med `mode=step28` och `series=europe40` på de två första raderna körs samma inledande platskontroll. Efter godkänd kontroll används två block med tio täta rörelser och tolv grupper med fyra handlingar, en av varje sort. Varje figur går efter slag, skada och turbyte lika många gånger under båda halvorna. Tidsmålen är oförändrade. Inga simulerade nätfel ingår.

Kräv 32 flyttar, 12 tärningsslag, 12 skadehändelser och 12 turbyten från SL samt giltig väg för synk eller kartläsning från alla sex spelare. En missad, okänd eller icke-europeisk mätväg under körningen underkänner platskontrollen. Kontrollera `location` separat från tidsmålen. En skaderad här visar en KP-indikator. Den mäter inte hela regelkedjan för en attack.

Jämför med `mode=step30` och `series=matrix40` för tidsmätning av databasens delmoment i den vanliga testmiljön. Den körningen har inga geografiska krav. Den tillfälliga instrumenteringen återställs av jobbet. Jämför först täta och blandade händelser inom varje körning. Skillnader mellan körmiljöerna kan inte ensamma tillskrivas ändrad kod.
