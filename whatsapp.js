const crypto = require("crypto");

const DB = process.env.FIREBASE_DB_URL;
const DB_SECRET = process.env.FIREBASE_DB_SECRET || "";
const ADMINS = (process.env.ADMIN_NUMBERS || "").split(",").map((s) => s.trim()).filter(Boolean);

const FALLBACK_TEAMS = {
  umz: "Umlazi Rovers", kwa: "KwaMashu Stars", ina: "Inanda United",
  cha: "Chatsworth City", lam: "Lamontville Lions", cle: "Clermont FC",
};

// Set HASH_SALT in Vercel to a long random phrase. It makes the stored codes impossible to turn back into phone numbers.
const hash = (n) => crypto.createHmac("sha256", process.env.HASH_SALT || "kickoff-mzansi").update(String(n)).digest("hex").slice(0, 16);
const dbUrl = (p) => `${DB}/${p}.json${DB_SECRET ? `?auth=${DB_SECRET}` : ""}`;
const dbGet = async (p) => (await fetch(dbUrl(p))).json();
const dbPut = async (p, v) => fetch(dbUrl(p), { method: "PUT", body: JSON.stringify(v) });
const dbPatch = async (p, v) => fetch(dbUrl(p), { method: "PATCH", body: JSON.stringify(v) });
const dbDelete = async (p) => fetch(dbUrl(p), { method: "DELETE" });
const codes = (t) => Object.entries(t).map(([k, v]) => `${k} = ${v}`).join("\n");

async function clearFixture(home, away) {
  const all = (await dbGet("fixtures")) || {};
  const fid = Object.keys(all).find((k) => all[k].home === home && all[k].away === away);
  if (fid) await dbDelete(`fixtures/${fid}`);
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const cap = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();

// Reads "Sat 2 Jan 15:00" (South African time, UTC+2). The time is optional.
function parseKickoff(text) {
  const m = text.trim().match(/^([a-z]{3})[a-z]*\s+(\d{1,2})\s+([a-z]{3})[a-z]*(?:\s+(\d{1,2})[:h.](\d{2}))?$/i);
  const bad = { error: "I couldn't read the date. Use a format like: Sat 2 Jan 15:00" };
  if (!m) return bad;
  const wd = m[1].toLowerCase(), mon = MONTHS[m[3].toLowerCase()], day = +m[2];
  if (!DAYS.includes(wd) || mon === undefined) return bad;
  const hasTime = m[4] !== undefined, hh = hasTime ? +m[4] : 0, mi = hasTime ? +m[5] : 0;
  if (hh > 23 || mi > 59) return { error: "That time doesn't look right. Use 24-hour time, like 15:00." };
  const sa = new Date(Date.now() + 2 * 3600e3);
  let year = sa.getUTCFullYear();
  if (Date.UTC(year, mon, day) < Date.UTC(year, sa.getUTCMonth(), sa.getUTCDate())) year += 1;
  const d = new Date(Date.UTC(year, mon, day));
  if (d.getUTCMonth() !== mon || d.getUTCDate() !== day) return { error: "That date doesn't exist." };
  if (DAYS[d.getUTCDay()] !== wd) return { error: `${day} ${cap(m[3])} ${year} is a ${DAY_NAMES[d.getUTCDay()]}, not a ${cap(m[1])}. Check the date.` };
  const out = { date: `${cap(m[1])} ${day} ${cap(m[3])}` };
  if (hasTime) { out.time = `${String(hh).padStart(2, "0")}:${String(mi).padStart(2, "0")}`; out.ko = Date.UTC(year, mon, day, hh - 2, mi); }
  return out;
}

async function makePreview(home, away, teams) {
  if (!process.env.AI_API_KEY || !process.env.AI_MODEL) return null;
  try {
    const all = Object.values((await dbGet("results")) || {})
      .filter((r) => r.status === "verified").sort((a, b) => (b.at || 0) - (a.at || 0));
    const line = (r) => `${teams[r.home]} ${r.hs}-${r.as} ${teams[r.away]}`;
    const form = (k) => all.filter((r) => r.home === k || r.away === k).slice(0, 5).map(line).join("; ") || "no verified results yet";
    const h2h = all.filter((r) => (r.home === home && r.away === away) || (r.home === away && r.away === home)).slice(0, 5).map(line).join("; ") || "none yet";
    const prompt =
      `Write a 3 to 4 sentence match preview for a South African grassroots football league fixture: ${teams[home]} (home) v ${teams[away]} (away).\n` +
      `Use only the verified results below. Do not invent players, injuries or any other facts.\n` +
      `${teams[home]} recent results: ${form(home)}\n${teams[away]} recent results: ${form(away)}\nHead to head: ${h2h}\n` +
      `Use plain, upbeat language. If there is little data, say so. End with one sentence starting "Lean:" that gives a cautious lean.`;
    const r = await fetch(`${process.env.AI_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.AI_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.AI_MODEL, max_tokens: 300, messages: [{ role: "user", content: prompt }] }),
    });
    if (!r.ok) { console.error("AI preview failed", r.status, await r.text()); return null; }
    const j = await r.json();
    return ((j.content || []).map((c) => c.text || "").join("").trim().slice(0, 700)) || null;
  } catch (e) {
    console.error("AI preview error", e);
    return null;
  }
}

async function reply(to, text) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } }),
  });
  if (!r.ok) console.error("WhatsApp send failed", r.status, await r.text());
}

function findTeam(q, teams) {
  const s = q.trim().toLowerCase();
  const keys = Object.keys(teams);
  return (
    keys.find((k) => k === s) ||
    keys.find((k) => teams[k].toLowerCase() === s) ||
    keys.find((k) => teams[k].toLowerCase().includes(s) || s.includes(teams[k].toLowerCase().split(" ")[0]))
  );
}

async function readRaw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

function validSignature(raw, header) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return true;
  if (!header) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleText(from, text) {
  const teams = (await dbGet("league/teams")) || FALLBACK_TEAMS;
  const me = hash(from);
  const cmd = text.trim();

  // Manual invites: an admin can type private/invites/<number>/club = <club code> in Firebase.
  // The first time that number messages the bot, it is linked to the club and the plain number is deleted.
  const invite = await dbGet(`private/invites/${from}`);
  if (invite && invite.club && teams[invite.club]) {
    await dbPut(`private/managers/${me}`, { club: invite.club });
    await dbDelete(`private/invites/${from}`);
  }

  if (/^(login|sign ?in|sign ?up|register|join)$/i.test(cmd)) {
    const admin = ADMINS.includes(from);
    const mgr = admin ? null : await dbGet(`private/managers/${me}`);
    const known = await dbGet(`private/users/${me}`);
    if (!known) await dbPut(`private/users/${me}`, { created: Date.now() });
    const code = crypto.randomBytes(16).toString("hex");
    await dbPut(`private/logins/${code}`, { uid: me, role: admin ? "admin" : mgr ? "manager" : "fan", club: mgr ? mgr.club : null, exp: Date.now() + 10 * 60 * 1000 });
    return reply(from, `${known ? "Tap to sign in to KickOff Mzansi." : "Welcome to KickOff Mzansi! Your account is ready. Tap to finish signing up."} The link works once, for 10 minutes:\n${process.env.SITE_URL}/signin.html?c=${code}`);
  }

  if (/^edit$/i.test(cmd)) {
    const admin = ADMINS.includes(from);
    const mgr = admin ? null : await dbGet(`private/managers/${me}`);
    if (!admin && !mgr) return reply(from, "No club is linked to your number yet. Ask your league admin to add you.");
    const token = crypto.randomBytes(16).toString("hex");
    await dbPut(`private/tokens/${token}`, { role: admin ? "admin" : "manager", club: mgr ? mgr.club : null, exp: Date.now() + 30 * 60 * 1000 });
    return reply(from, `Edit your club profile here. The link works for 30 minutes:\n${process.env.SITE_URL}/edit.html?t=${token}`);
  }

  const mm = cmd.match(/^manager\s+(\w+)\s+(\d{9,15})$/i);
  if (mm) {
    if (!ADMINS.includes(from)) return reply(from, "Only league admins can add club managers.");
    const code = mm[1].toLowerCase();
    if (!teams[code]) return reply(from, `Unknown club code. Codes:\n${Object.entries(teams).map(([k, v]) => `${k} = ${v}`).join("\n")}`);
    await dbPut(`private/managers/${hash(mm[2])}`, { club: code });
    return reply(from, `Done. That number can now send EDIT to update ${teams[code]}.`);
  }

  const fx = cmd.match(/^fixture\s+(.+?)\s+(?:v|vs)\s+(.+?)\s+((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\s.+)$/i);
  if (fx) {
    if (!ADMINS.includes(from)) return reply(from, "Only league admins can add fixtures.");
    const home = findTeam(fx[1], teams), away = findTeam(fx[2], teams);
    if (!home || !away || home === away) return reply(from, `I couldn't match those teams. Club codes:\n${codes(teams)}`);
    const k = parseKickoff(fx[3]);
    if (k.error) return reply(from, k.error);
    if (k.ko && k.ko < Date.now()) return reply(from, "That kickoff time has already passed.");
    const id = "f" + Date.now().toString(36);
    await dbPut(`fixtures/${id}`, { home, away, ...k });
    const pv = await makePreview(home, away, teams);
    if (pv) await dbPatch(`fixtures/${id}`, { pv });
    const when = `${k.date}${k.time ? " " + k.time : ""}`;
    const lock = k.ko ? "Predictions lock at kickoff." : `No kickoff time, so predictions won't lock by themselves. Add one: RESCHEDULE ${id} ${k.date} 15:00`;
    return reply(from, `Fixture added: ${teams[home]} v ${teams[away]}, ${when}.\nCode: ${id}\n${lock}\n${pv ? "AI preview written." : `No AI preview yet. Send PREVIEW ${id} to try again.`}`);
  }

  const pm = cmd.match(/^preview\s+(\w+)$/i);
  if (pm) {
    if (!ADMINS.includes(from)) return reply(from, "Only league admins can write previews.");
    const f = await dbGet(`fixtures/${pm[1]}`);
    if (!f) return reply(from, `I can't find fixture ${pm[1]}. Send FIXTURES to see the codes.`);
    const pv = await makePreview(f.home, f.away, teams);
    if (!pv) return reply(from, "I couldn't write a preview. Check the AI settings in Vercel.");
    await dbPatch(`fixtures/${pm[1]}`, { pv });
    return reply(from, `Preview updated for ${teams[f.home]} v ${teams[f.away]}.`);
  }

  const rs = cmd.match(/^reschedule\s+(\w+)\s+(.+)$/i);
  if (rs) {
    if (!ADMINS.includes(from)) return reply(from, "Only league admins can reschedule fixtures.");
    const f = await dbGet(`fixtures/${rs[1]}`);
    if (!f) return reply(from, `I can't find fixture ${rs[1]}. Send FIXTURES to see the codes.`);
    const k = parseKickoff(rs[2]);
    if (k.error) return reply(from, k.error);
    if (k.ko && k.ko < Date.now()) return reply(from, "That kickoff time has already passed.");
    await dbPatch(`fixtures/${rs[1]}`, { date: k.date, time: k.time || null, ko: k.ko || null });
    return reply(from, `Rescheduled: ${teams[f.home]} v ${teams[f.away]}, ${k.date}${k.time ? " " + k.time : ""}.`);
  }

  const cm = cmd.match(/^cancel\s+(\w+)$/i);
  if (cm) {
    if (!ADMINS.includes(from)) return reply(from, "Only league admins can cancel fixtures.");
    const f = await dbGet(`fixtures/${cm[1]}`);
    if (!f) return reply(from, `I can't find fixture ${cm[1]}.`);
    await dbDelete(`fixtures/${cm[1]}`);
    return reply(from, `Cancelled: ${teams[f.home]} v ${teams[f.away]}.`);
  }

  if (/^fixtures$/i.test(cmd)) {
    if (!ADMINS.includes(from)) return reply(from, "Only league admins can list fixtures.");
    const list = Object.entries((await dbGet("fixtures")) || {}).map(([id, f]) => `${id}: ${teams[f.home]} v ${teams[f.away]}, ${f.date}${f.time ? " " + f.time : ""}`);
    return reply(from, list.length ? list.join("\n") : "No upcoming fixtures. Add one: FIXTURE umz v ina Sat 2 Jan 15:00");
  }

  const c = cmd.match(/^(confirm|dispute)\s+(\w+)$/i);
  if (c) {
    const id = c[2], res = await dbGet(`results/${id}`);
    if (!res) return reply(from, `I can't find result ${id}. Check the code and try again.`);
    const priv = (await dbGet(`private/${id}`)) || {};
    const isAdmin = ADMINS.includes(from);
    const mine = isAdmin ? null : await dbGet(`private/managers/${me}`);
    if (c[1].toLowerCase() === "dispute") {
      if (!isAdmin && !(mine && (mine.club === res.home || mine.club === res.away))) {
        return reply(from, "Only a league admin or a manager of one of these clubs can dispute this result.");
      }
      await dbPatch(`results/${id}`, { status: "disputed" });
      await dbPatch(`private/${id}`, { disputedBy: me });
      return reply(from, `Result ${id} is marked as disputed. The league admin will check it.`);
    }
    if (res.status === "verified") return reply(from, `Result ${id} is already verified.`);
    if (priv.by === me) return reply(from, "A different person must confirm this result, such as the other team's manager.");
    const other = priv.club === res.home ? res.away : res.home;
    if (!isAdmin && !(mine && mine.club === other)) return reply(from, "Only a league admin or the other team's manager can confirm this result.");
    await dbPatch(`results/${id}`, { status: "verified" });
    await dbPatch(`private/${id}`, { confirmedBy: me });
    await clearFixture(res.home, res.away);
    return reply(from, `Verified. ${teams[res.home]} ${res.hs} - ${res.as} ${teams[res.away]} now counts towards the table.`);
  }

  const m = cmd.match(/^(?:result\s+)?(.+?)\s+(\d{1,2})\s*[-:]\s*(\d{1,2})\s+(.+)$/i);
  if (!m) {
    return reply(from, "KickOff Mzansi score bot.\nClub managers and admins can send a result like:\nUmlazi Rovers 2-1 KwaMashu Stars\n\nTo confirm someone else's result: CONFIRM <code>\nTo dispute one: DISPUTE <code>\nTo sign up or sign in on the website: LOGIN\nTo edit your club profile: EDIT\nAdmins add a manager with: MANAGER <club code> 27XXXXXXXXX\nAdmins add a fixture with: FIXTURE umz v ina Sat 2 Jan 15:00 (also FIXTURES, PREVIEW <code>, RESCHEDULE <code> Sat 9 Jan 15:00, CANCEL <code>)");
  }
  const home = findTeam(m[1], teams), away = findTeam(m[4], teams);
  if (!home || !away || home === away) {
    return reply(from, `I couldn't match those teams. Teams I know:\n${Object.values(teams).join("\n")}`);
  }
  const trusted = ADMINS.includes(from);
  const mgr = trusted ? null : await dbGet(`private/managers/${me}`);
  if (!trusted && !(mgr && (mgr.club === home || mgr.club === away))) {
    return reply(from, "Only league admins, or the managers of the two clubs, can send a result. Ask your league admin to link your number.");
  }
  const id = "r" + Date.now().toString(36);
  await dbPut(`results/${id}`, {
    home, away, hs: +m[2], as: +m[3],
    status: trusted ? "verified" : "pending", at: Date.now(),
  });
  await dbPut(`private/${id}`, { by: me, club: mgr ? mgr.club : null });
  if (trusted) await clearFixture(home, away);
  return reply(from, trusted
    ? `Saved and verified: ${teams[home]} ${m[2]} - ${m[3]} ${teams[away]}.`
    : `Saved: ${teams[home]} ${m[2]} - ${m[3]} ${teams[away]}.\nTo get the Verified badge, the other team's manager or the admin must reply:\nCONFIRM ${id}`);
}

module.exports = async (req, res) => {
  if (req.method === "GET") {
    const q = req.query || {};
    if (q["hub.mode"] === "subscribe" && q["hub.verify_token"] === process.env.WHATSAPP_VERIFY_TOKEN) {
      return res.status(200).send(q["hub.challenge"]);
    }
    return res.status(403).send("Forbidden");
  }
  if (req.method !== "POST") return res.status(405).send("Method not allowed");

  const raw = await readRaw(req);
  if (!validSignature(raw, req.headers["x-hub-signature-256"])) return res.status(401).send("Bad signature");

  try {
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const msgs = (body.entry || []).flatMap((e) => (e.changes || []).flatMap((c) => (c.value && c.value.messages) || []));
    for (const msg of msgs) {
      if (msg.type === "text") await handleText(msg.from, msg.text.body);
    }
  } catch (e) {
    console.error("Webhook error", e);
  }
  return res.status(200).send("ok");
};

module.exports.config = { api: { bodyParser: false } };
