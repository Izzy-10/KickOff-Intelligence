# KickOff Mzansi

Live league site (index.html) plus the WhatsApp score bot (api/whatsapp.js), in one Vercel project.

## 1. Firebase (project kickoff-mzansi)

1. Firebase console, Build, Realtime Database, Create database. Pick the region closest to you and start in locked mode.
2. Copy the database URL shown at the top of the Data tab.
3. In `index.html`, set `DB_URL` (first line of the script) to that URL, with no trailing slash. Use the same URL for `FIREBASE_DB_URL` below.
4. Rules tab: paste the contents of `database.rules.json` and publish. Anyone can read league data. Nobody can write from the browser, only the bot can.
5. Data tab: three dots, Import JSON, choose `seed.json`. This loads the demo league.
6. Project settings, Service accounts, Database secrets: copy the secret for `FIREBASE_DB_SECRET`.

## 2. Vercel

1. Push this whole folder to GitHub and import it into Vercel.
2. Add every variable from `.env.example` in Settings, Environment Variables.
3. Deploy. The site is the root URL. The bot webhook is `/api/whatsapp`.
4. Finish the Meta webhook setup, using the callback URL above.

## 3. Check it works

1. Open the site. You should see the table and fixtures from `seed.json`.
2. Send the bot `Umlazi Rovers 2-1 KwaMashu Stars` from an admin number. Within 30 seconds the result and table update.

## Notes

- The page reads Firebase over its REST address, so no Firebase SDK or Analytics script is loaded. That keeps pages light on slow data.
- Your web app config (apiKey and so on) is not needed for this setup. It is safe to keep private anyway.
- Fans' predictions are stored on their own phone for now. A shared leaderboard comes later.
- If the site says it can't reach live data, check DB_URL and that the rules were published.

Made by Izzy, https://izzy-10.github.io
