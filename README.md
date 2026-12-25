# KickOff Mzansi WhatsApp score bot

League admins and club managers send results on WhatsApp. The bot saves them to Firebase and handles the second confirmation for the Verified badge.

## How people use it

- Send a result: `Umlazi Rovers 2-1 KwaMashu Stars`
- Admin numbers (ADMIN_NUMBERS) are verified straight away.
- Anyone else: the bot replies with a code. A different person (the other team's manager) replies `CONFIRM r1abc` and it becomes Verified.
- Wrong score: reply `DISPUTE r1abc`.
- Only verified results should count towards the table.

## Setup

1. Push this folder to a GitHub repo and import it into Vercel.
2. Add every variable from `.env.example` in Vercel, Settings, Environment Variables.
3. Create a Firebase Realtime Database. Add your teams at `league/teams`, for example `{"umz":"Umlazi Rovers","kwa":"KwaMashu Stars"}`. Without it the bot uses the six demo teams.
4. In Meta Developers, WhatsApp, Configuration: Callback URL `https://YOUR-APP.vercel.app/api/whatsapp`, Verify token = WHATSAPP_VERIFY_TOKEN, then subscribe to `messages`.
5. Message your WhatsApp test number.

## If replies never arrive

- Test numbers only message people on the allowed recipient list. Add your number in Meta, API Setup.
- Use a permanent system user token, because the temporary one expires after 24 hours.
- Check WHATSAPP_PHONE_NUMBER_ID is the phone number ID, not the business account ID.
- Open Vercel, Logs, and look for "WhatsApp send failed".
- If the signature check blocks real messages, check WHATSAPP_APP_SECRET, or leave it empty while testing.

## Privacy

Phone numbers are never stored, only a short one-way hash. Use first names and initials for under-18 players.

Made by Izzy, https://izzy-10.github.io
