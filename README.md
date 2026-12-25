# KickOff Mzansi

Landing page (`index.html`), live league site (`league.html`, styled by `style.css`) plus the WhatsApp score bot (api/whatsapp.js), in one Vercel project.

## 1. Firebase (project kickoff-mzansi)

1. Firebase console, Build, Realtime Database, Create database. Pick the region closest to you and start in locked mode.
2. Copy the database URL shown at the top of the Data tab.
3. In `league.html`, set `DB_URL` (first line of the script) to that URL, with no trailing slash. Use the same URL for `FIREBASE_DB_URL` below.
4. Rules tab: paste the contents of `database.rules.json` and publish. Anyone can read the league, fixtures and results. Nobody can write from a browser, and the `private` area (hashed sender codes) cannot be read by anyone. Only the bot, using the database secret, can write.
5. Data tab: three dots, Import JSON, choose `seed.json`. This loads the demo league.
6. Project settings, Service accounts, Database secrets: copy the secret for `FIREBASE_DB_SECRET`.

## 2. Vercel

1. Push this whole folder to GitHub and import it into Vercel.
2. Add every variable from `.env.example` in Settings, Environment Variables.
3. Deploy. The site is the root URL. The bot webhook is `/api/whatsapp`.
4. Finish the Meta webhook setup, using the callback URL above.

## 3. Check it works

1. Open the site, then tap "See the demo league". You should see the table and fixtures from `seed.json`.
2. Send the bot `Umlazi Rovers 2-1 KwaMashu Stars` from an admin number. Within 30 seconds the result and table update.

## Notes

- The page reads Firebase over its REST address, so no Firebase SDK or Analytics script is loaded. That keeps pages light on slow data.
- Your web app config (apiKey and so on) is not needed for this setup. It is safe to keep private anyway.
- Fans' predictions are stored on their own phone for now. A shared leaderboard comes later.
- Until the database is connected, the league page shows sample data with a note saying so. If you still see that note after setup, check `DB_URL` in `league.html`, that the rules were published, and the browser console for the error.

Made by Izzy, https://izzy-10.github.io

## Files

- `index.html` landing page, `league.html` live league, `privacy.html` POPIA privacy notice, `404.html` not-found page
- `style.css` shared theme, `site.js` menu behaviour, `favicon.svg` and `manifest.webmanifest` for the icon and installable app
- `robots.txt`, `vercel.json` (security headers), `.gitignore` (keeps your `.env` secrets out of GitHub)
- `api/whatsapp.js`, `seed.json`, `database.rules.json` for the bot and database

Still to add: a social share image (1200x630 PNG), `sitemap.xml` once you have your final domain, and PNG app icons (192 and 512) for installing on Android.

## Menu and themes

- The menu has six colour themes (red, blue, white, green, black, yellow) plus the default flag colours. The choice is saved on each visitor's phone.
- The menu links to `KickOff-Intelligence/index.html`. Copy your KickOff-Intelligence folder (its `index.html` and `README.md`) into the root of this project so that path works. If that app calls an `/api/...` proxy function, copy that function into this project's `api/` folder too, and add its environment variables in Vercel.

## Firebase rules

- `database.rules.json`: Realtime Database (the one this project uses). Paste it in Realtime Database, Rules, then Publish.
- `firestore.rules` and `storage.rules`: lock Firestore and Storage completely. If you enabled either in the console, paste these in too, because new projects often start in test mode, which is open to everyone. You don't need to turn them on at all.
- The bot saves who sent or confirmed a result under `private/`, so the public `results/` data holds only the match, never the sender codes.

## Menu inside KickOff-Intelligence

Copy `KickOff-Intelligence/menu.js` next to your app's `index.html`, then add this line just before `</body>` in that `index.html`:

    <script src="menu.js" data-base="../"></script>

It adds a floating Menu button at the top right and doesn't change your app's own styling. `data-base` is the path from the app back to the site root. If the app is hosted somewhere else, use the full site address instead, for example `data-base="https://your-site.vercel.app/"`.
