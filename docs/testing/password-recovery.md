# DEV – lösenordsåterställning med självservice

## Varför

I DEV har återställningsmejl levererats men länken har gått direkt till vanlig inloggning. Auth-loggen i det rapporterade fallet visade ett tokenfel vid verifiering, inte att lösenordsfältet saknas. GET-länkar kan också förbrukas av e-postskannrar.

Den här ändringen ger användaren en tydlig "Glömt lösenord?"-väg direkt från inloggningen. Konton, profilkopplingar, kampanjbehörigheter, LIVE och befintliga sessionsnycklar ändras inte.

## DEV:s mejlmall (aktivera först efter publicerad och verifierad DEV-kod)

Kontrollera i DEV-projektet att Site URL och Redirect URLs tillåter `https://development.alea-crusaders.pages.dev/`. Spara en kopia av nuvarande **Reset Password**-mall innan den ändras. Använd denna mall endast i DEV:

```html
<h2>Återställ ditt ALEA-lösenord</h2>
<p>Du kan välja ett nytt lösenord för ditt ALEA DEV-konto.</p>
<p><a href="https://development.alea-crusaders.pages.dev/?recovery=1#type=recovery&amp;token_hash={{ .TokenHash }}">Återställ lösenord</a></p>
<p>Om länken inte fungerar: öppna ALEA DEV, välj Glömt lösenord och ange din e-postadress samt koden <strong>{{ .Token }}</strong>.</p>
<p>Om du inte begärde en återställning kan du bortse från detta mejl.</p>
```

Länken öppnar ALEA direkt; en explicit knapptryckning POST-verifierar hashvärdet. Ett eventuellt mejlfilter som bara öppnar länken förbrukar den därför inte. Koden utgör reservväg när länken blir omskriven eller fragmentet försvinner. Koden och hashvärdet hör till samma engångsåterställning. Dela aldrig länken eller koden med någon annan.

Gå inte till LIVE med den här mallen. Ändra inte SMTP, tokens livslängd eller andra Auth-inställningar som bieffekt.

## Acceptans

1. Kontrollera "Glömt lösenord?" från utloggad DEV. Begär återställning för ett godkänt separat testkonto. Okänd e-post ska inte avslöjas genom ett annat svar. Inga mejl skickas automatiskt av testerna.
2. Öppna den första länken med hash utan klick på Fortsätt; kontrollera att ingen verifieringsbegäran sker och att hemliga URL-parametrar rensas. Klicka därefter Fortsätt, välj nytt lösenord, återgå till inloggning och logga in med det.
3. Prova fel eller förbrukad länk, ny beställning direkt i panelen, fel kod samt giltig kod. Återställningsbehörighet måste verifieras av Supabase, aldrig härledas enbart från URL-markören.
4. Prova från iPhone/Android och en dator i deras vanliga webbläsare. Normal inloggning, utloggning och de befintliga rollpersonskopplingarna ska fungera oförändrat.
5. Ingen ändring av LIVE innan separat godkännande.

Källor: [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates), [verifyOtp](https://supabase.com/docs/reference/javascript/auth-verifyotp), [production checklist](https://supabase.com/docs/guides/deployment/going-into-prod).