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
- `api/` (bot, profiles, predictions, leaderboard, sign-in session, AI proxy), `signin.html`, `config.js`, `seed.json`, `database.rules.json`

Still to add: `sitemap.xml` once you have your final domain, and PNG app icons (192 and 512) for installing on Android.

## Menu and themes

- The menu has six colour themes (red, blue, white, green, black, yellow) plus the default flag colours. The choice is saved on each visitor's phone.
- The menu links to `KickOff-Intelligence/index.html`, which has the same menu and themes.

## Firebase rules

- `database.rules.json`: Realtime Database (the one this project uses). Paste it in Realtime Database, Rules, then Publish.
- `firestore.rules` and `storage.rules`: lock Firestore and Storage completely. If you enabled either in the console, paste these in too, because new projects often start in test mode, which is open to everyone. You don't need to turn them on at all.
- The bot saves who sent or confirmed a result under `private/`, so the public `results/` data holds only the match, never the sender codes.

## KickOff-Intelligence (the AI predictor page)

- `KickOff-Intelligence/index.html` now has the same menu, six colour themes and footer as the rest of the site. It loads `../site.js`, so keep `site.js` in the project root.
- Its proxy is `api/predict.js`. It needs `GROQ_API_KEY` in Vercel and optionally `GROQ_MODEL`. It calls Groq running Llama 3.3, **not IBM Granite**, so don't describe it as Granite unless you change the proxy.
- The fan predictions function is separate (`api/fanpredict.js`), so the two never clash.

## Club and admin profiles

- **League admins** are the numbers in `ADMIN_NUMBERS`. An admin adds a club manager by sending the bot: `MANAGER umz 27712345678` (club code, then the manager's number starting with 27).
- **Managers and admins** send `EDIT` to the bot. It replies with a private link to `edit.html` that works for 30 minutes. Admins can pick any club. Managers can only edit their own.
- The edit page saves through `api/profile.js`, which checks the link before writing. Browsers never write to Firebase directly.
- Profiles show on each club page in the league (about, ground, colours, squad).
- Add `SITE_URL` (your Vercel address, no trailing slash) in Vercel's environment variables, then redeploy.
- Re-import `seed.json` or paste `database.rules.json` again, because both changed (new `clubs` data and rule).

## Updating the app

1. **Change the site or bot:** edit the files, commit and push to GitHub. Vercel redeploys on its own in about a minute.
2. **Change data (teams, fixtures, results):** use the WhatsApp bot, or edit it in the Firebase console, Realtime Database, Data tab. No redeploy is needed.
3. **Change a secret or setting:** Vercel, Settings, Environment Variables, then redeploy.
4. **Test first:** open a branch, push it, and Vercel gives you a preview link before you touch the live site.

## Admin commands on WhatsApp

Only numbers in `ADMIN_NUMBERS` can use these:

- `FIXTURE umz v ina Sat 2 Jan 15:00` adds a fixture (club codes or full names work) and writes an AI preview straight away.
- `FIXTURES` lists upcoming fixtures with their codes.
- `PREVIEW f1abc` rewrites the AI preview for a fixture, for example after new results come in.
- `RESCHEDULE f1abc Sat 9 Jan 15:00` changes the date or time, for example after a postponement.
- `CANCEL f1abc` removes a fixture.
- When a result is verified, that fixture leaves "Next up" automatically.
- `MANAGER umz 27712345678` links a club manager, as before.

The AI preview uses only verified results (each team's last five and the head-to-head), so it never invents facts. Set `AI_API_KEY` and `AI_MODEL` in Vercel. `AI_BASE_URL` defaults to the Anthropic API. If your IBM Granite layer is Anthropic-compatible, put its address in `AI_BASE_URL` and its model name in `AI_MODEL`. Without these settings, fixtures still save and the preview is skipped.

## Fan leaderboard

- Fans save a prediction with a nickname on any upcoming match. It is sent to `api/fanpredict.js` and stored under `predictions/` in Firebase, which nobody can read from a browser.
- `api/leaderboard.js` scores every prediction against the first verified result for the same two teams that came after it: 3 points for the exact score, 1 point for the right result (win, draw or loss).
- The leaderboard page is `league.html#leaderboard`, and it is in the menu. Only nicknames and points are shown. Nobody sees anyone else's picks.
- A fan is identified by a random code stored on their phone, so clearing site data or switching phones starts them fresh. There is no login yet.
- Predictions lock automatically at kickoff, using the time in the `FIXTURE` command (South African time, 24-hour). The server rejects late picks, so changing a phone's clock doesn't help. A fixture added without a time never locks by itself, and the bot says so. A fixture also closes when its result is sent.
- Paste the updated `database.rules.json` again.

## Kickoff times

Format: `Sat 2 Jan 15:00`. The weekday must match the date and the bot checks it, so a wrong day or month is caught. The year is worked out automatically: dates already past this year roll into next year, and a kickoff time that has already passed is refused.

## Who can send and confirm results

- **Admins** (`ADMIN_NUMBERS`): can send any result, and it is verified straight away. They can also confirm or dispute any result.
- **Club managers** (linked with `MANAGER`): can send a result only for a match their own club played, for example `Umlazi Rovers 2-1 KwaMashu Stars`. The bot replies with a code, and the result stays pending.
- **Confirming:** the other club's manager, or an admin, replies `CONFIRM <code>`. The sender can never confirm their own result. Pending results never count towards the table, the leaderboard or a fixture.
- **Disputing:** an admin, or a manager of either club in that match, replies `DISPUTE <code>`.
- **Anyone else** gets a polite refusal, so strangers can't fill the league with fake scores or close fixtures.

## Testing

`tests/e2e.js` runs the whole flow in one go with a fake Firebase, WhatsApp and AI: webhook security, managers, profiles, fixtures, predictions, results, the leaderboard, and the real pages in a simulated browser. Run it with:

    cd tests
    npm install
    npm test

## Logo

- The logo is the name with the six-colour line, with no icon. It sits inline in every page header, and it follows the theme: KICKOFF takes the text colour and MZANSI takes the highlight colour.
- `logos/` holds the stacked and one-line versions for dark and light backgrounds, as SVG (transparent) and PNG (solid background).
- `og-image.png` is the 1200x630 picture shown when the site link is shared on WhatsApp or social media. It points at `https://kick-off-mzansi.vercel.app/og-image.png`, so change that address in `index.html` if your domain changes.

## Appearance (System, Light, Dark)

- The menu has an Appearance row. **System** follows the phone's light or dark setting and updates live. **Light** and **Dark** override it. The choice is saved on the phone, and the browser bar colour follows it.
- It works together with the six colour themes, so any colour can be used in light or dark.

## Sign up and sign in with WhatsApp

WhatsApp is the only way to sign up. There are no emails or passwords, and the first time someone sends `LOGIN` (or `SIGNUP`) their account is created automatically. How it works:

1. The visitor taps **Sign in** (top of the menu) and then **Sign in with WhatsApp**, or sends `LOGIN` to the bot.
2. The bot replies with a link that works once, for 10 minutes.
3. Tapping it signs them in on that phone for 30 days. **Sign out** is on the same page and deletes the session.

What signing in gives:
- **Fans:** their predictions follow them to any phone they sign in on.
- **Club managers and admins:** an **Edit my club** link in the menu, with no need to ask for a new link each time.

Setup:
- Put your bot's WhatsApp number in `config.js` (international form, no plus, for example `27712345678`). Without it, the page just tells people to send `LOGIN`.
- Set `HASH_SALT` in Vercel to a long random phrase. It keeps the stored codes from being turned back into phone numbers. Change it only before launch, because changing it later makes everyone's code different, which breaks manager links and fan history.
- `api/session.js` handles the exchange. Sessions live under `private/sessions` in Firebase, which no browser can read.

Good to know:
- A session keeps the role it was created with for 30 days. If you remove someone from `ADMIN_NUMBERS` or change a manager, delete their entry under `private/sessions` in the Firebase console to cut them off at once.
- WhatsApp only lets the bot reply to people who have messaged it recently, which is why sign-in starts from the person sending `LOGIN`. That also means there are no codes to send out and no SMS costs.

## Demo account (practice league)

- `demo.html` lets anyone practise running a league, with no WhatsApp, no sign-in and no server. It is saved only on that phone, so the real league is never touched.
- From the menu (**Sign in**, then **Open the demo account**), pick **Start from the sample league** or **Start empty**. Then edit the league details, add or remove teams, add fixtures (with a date and kickoff time) and save results. Verified results count in the table straight away.
- While the demo league is switched on, the league page shows it instead of the built-in sample and says so at the top. Switch it off, or delete it, and the site goes back to the real league (or, if the database isn't connected, the built-in sample).
- The built-in sample stays in the code as the fallback. It is never deleted, only hidden while your demo league is on.
- Demo predictions are saved on the phone only and do not reach the real leaderboard.
- Once a demo league exists, **Manage demo league** appears in the menu.

## How the pieces fit together

- **Visitors** see the league pages with no sign-in: table, fixtures, results, club pages, AI previews.
- **Fans** can sign in with WhatsApp so their predictions follow them between phones.
- **Club managers** (linked by an admin) send their club's results on WhatsApp and edit their club page.
- **Admins** (numbers in `ADMIN_NUMBERS`) add fixtures, previews and managers on WhatsApp.
- **Demo account** is for practising. It needs nothing from the server.
- Data lives in Firebase. The pages read it directly. Only the `api/` functions on Vercel can write to it.

## Site check

Open `https://YOUR-SITE.vercel.app/status.html` and tap **Run check**. It shows, in plain words, which pages and `api` functions are deployed, which Vercel settings are missing (names only, never the values), and whether the database is reachable. **Copy results** puts a plain-text summary on the clipboard to paste into a chat. `status.html` is a normal page, so it can sit at the repo root. `api/health.js` is the small function that reports which settings exist.

## Menu: Getting started

- The menu has a colourful **Getting started** button. Pressing it opens **Sign in**, **Edit my club** (managers and admins only) and **Manage demo league** (only once a demo league exists). They no longer sit loose in the menu.
- Hidden links stay hidden. A global `[hidden]{display:none!important}` rule in `style.css` makes sure the menu styling can't show them by accident.

## Adding people by hand in Firebase

You never have to wait for anything to add a club manager. Two ways:

1. **By WhatsApp (admins):** send the bot `MANAGER umz 27712345678`.
2. **By hand in Firebase:** in the Realtime Database, Data tab, add a node at `private/invites/27712345678/club` with the value `umz` (the club code, then the number starting with 27). The first time that number messages the bot, it is linked to the club automatically and the invite, with the plain number, is deleted. If the console won't take a full path in one go, add `private`, then `invites`, then the number, then `club`, one level at a time.

Where the codes come from:
- **Club codes** (like `umz`) are chosen by you. They are the names of the entries under `league/teams` in Firebase, for example `umz: "Umlazi Rovers"`. AI is not involved.
- **Sign-in and edit links** are made by the bot when someone sends `LOGIN` or `EDIT`. They are random, one-time and not AI.
- **Admins** are the numbers in `ADMIN_NUMBERS` in Vercel. Add a number there and redeploy.
- **Fans** sign up themselves with WhatsApp. They cannot, and need not, be added by hand.
- Phone numbers are stored only as coded IDs, so you cannot type a number straight into `private/managers`. Use an invite instead.

## Sign in with email (optional)

WhatsApp stays the only way to **sign up**. Email is a second way to **sign in** for people who already have an account.

- A signed-in person adds their email on the sign-in page. Firebase emails them a link, they tap it, and the email is linked to their account. They can sign in with an email link or email and password.
- From the sign-in page, **Set or reset password** sends a Firebase password-reset link so a linked user can create or change their password.
- An email that is not linked gets a clear message telling the person to sign up with WhatsApp first, so email can never create an account.
- Emails are stored only as coded IDs. A manager or admin keeps their role when they sign in by email. To cut someone off, delete their entry under `private/emails` in Firebase.

Setup (one time):
1. Firebase console, **Authentication**, **Get started**, **Sign-in method**: enable **Email/Password** (including password sign-in) and turn on **Email link (passwordless sign-in)**.
2. Authentication, **Settings**, **Authorized domains**: add `kick-off-mzansi.vercel.app`.
3. Vercel: add `FIREBASE_API_KEY` with your Firebase Web API key (Project settings, General, Web API Key). Redeploy.
4. `config.js` already holds the same public key for the pages. Remove it to hide email sign-in.
