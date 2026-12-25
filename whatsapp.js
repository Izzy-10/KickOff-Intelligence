const crypto = require("crypto");

const DB = process.env.FIREBASE_DB_URL;
const DB_SECRET = process.env.FIREBASE_DB_SECRET || "";
const ADMINS = (process.env.ADMIN_NUMBERS || "").split(",").map((s) => s.trim()).filter(Boolean);

const FALLBACK_TEAMS = {
  umz: "Umlazi Rovers", kwa: "KwaMashu Stars", ina: "Inanda United",
  cha: "Chatsworth City", lam: "Lamontville Lions", cle: "Clermont FC",
};

const hash = (n) => crypto.createHash("sha256").update(String(n)).digest("hex").slice(0, 16);
const dbUrl = (p) => `${DB}/${p}.json${DB_SECRET ? `?auth=${DB_SECRET}` : ""}`;
const dbGet = async (p) => (await fetch(dbUrl(p))).json();
const dbPut = async (p, v) => fetch(dbUrl(p), { method: "PUT", body: JSON.stringify(v) });
const dbPatch = async (p, v) => fetch(dbUrl(p), { method: "PATCH", body: JSON.stringify(v) });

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

  const c = cmd.match(/^(confirm|dispute)\s+(\w+)$/i);
  if (c) {
    const id = c[2], res = await dbGet(`results/${id}`);
    if (!res) return reply(from, `I can't find result ${id}. Check the code and try again.`);
    const priv = (await dbGet(`private/${id}`)) || {};
    if (c[1].toLowerCase() === "dispute") {
      await dbPatch(`results/${id}`, { status: "disputed" });
      await dbPatch(`private/${id}`, { disputedBy: me });
      return reply(from, `Result ${id} is marked as disputed. The league admin will check it.`);
    }
    if (res.status === "verified") return reply(from, `Result ${id} is already verified.`);
    if (priv.by === me) return reply(from, "A different person must confirm this result, such as the other team's manager.");
    await dbPatch(`results/${id}`, { status: "verified" });
    await dbPatch(`private/${id}`, { confirmedBy: me });
    return reply(from, `Verified. ${teams[res.home]} ${res.hs} - ${res.as} ${teams[res.away]} now counts towards the table.`);
  }

  const m = cmd.match(/^(?:result\s+)?(.+?)\s+(\d{1,2})\s*[-:]\s*(\d{1,2})\s+(.+)$/i);
  if (!m) {
    return reply(from, "KickOff Mzansi score bot.\nSend a result like:\nUmlazi Rovers 2-1 KwaMashu Stars\n\nTo confirm someone else's result: CONFIRM <code>\nTo dispute one: DISPUTE <code>\nTo edit your club profile: EDIT\nAdmins add a manager with: MANAGER <club code> 27XXXXXXXXX");
  }
  const home = findTeam(m[1], teams), away = findTeam(m[4], teams);
  if (!home || !away || home === away) {
    return reply(from, `I couldn't match those teams. Teams I know:\n${Object.values(teams).join("\n")}`);
  }
  const id = "r" + Date.now().toString(36);
  const trusted = ADMINS.includes(from);
  await dbPut(`results/${id}`, {
    home, away, hs: +m[2], as: +m[3],
    status: trusted ? "verified" : "pending", at: Date.now(),
  });
  await dbPut(`private/${id}`, { by: me });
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
