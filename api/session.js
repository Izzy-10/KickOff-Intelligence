const crypto = require("crypto");
const DB = process.env.FIREBASE_DB_URL;
const SECRET = process.env.FIREBASE_DB_SECRET || "";
const API_KEY = process.env.FIREBASE_API_KEY || "";
const ADMINS = (process.env.ADMIN_NUMBERS || "").split(",").map((s) => s.trim()).filter(Boolean);
const url = (p) => `${DB}/${p}.json${SECRET ? `?auth=${SECRET}` : ""}`;
const get = async (p) => (await fetch(url(p))).json();
const put = async (p, v) => fetch(url(p), { method: "PUT", body: JSON.stringify(v) });
const del = async (p) => fetch(url(p), { method: "DELETE" });
const HEX32 = /^[a-f0-9]{32}$/;
const SESSION_DAYS = 30;
const EMAIL_HASH_SECRET = process.env.HASH_SALT || "kickoff-mzansi";

function emailHash(email) {
  return crypto.createHmac("sha256", EMAIL_HASH_SECRET).update(String(email).trim().toLowerCase()).digest("hex").slice(0, 32);
}

function identityHash(number) {
  return crypto.createHmac("sha256", EMAIL_HASH_SECRET).update(String(number)).digest("hex").slice(0, 16);
}

async function verifyEmailToken(idToken) {
  if (!API_KEY) throw new Error("Email sign-in is not set up yet.");
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(API_KEY)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: String(idToken || "") }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("This email link is invalid or has expired. Ask for a new one.");
  const u = (j.users || [])[0];
  if (!u || !u.email || u.emailVerified !== true) throw new Error("Confirm the email address through the link before signing in.");
  return String(u.email).trim().toLowerCase();
}

async function describe(s) {
  const teams = (await get("league/teams")) || {};
  let role = s.role, club = s.club || null;
  if (s.uid) {
    const manager = await get(`private/managers/${s.uid}`);
    role = ADMINS.some((number) => identityHash(number) === s.uid) ? "admin" : manager ? "manager" : "fan";
    club = role === "manager" ? manager.club || null : null;
  }
  const linked = s.emailHash ? await get(`private/emails/${s.emailHash}`) : null;
  return { uid: s.uid, role, club, clubName: club ? teams[club] || null : null, emailLinked: !!linked && linked.uid === s.uid };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    const sid = String((req.query || {}).sid || "");
    const s = HEX32.test(sid) ? await get(`private/sessions/${sid}`) : null;
    if (!s || s.exp < Date.now()) return res.status(401).json({ error: "Not signed in." });
    return res.json(await describe(s));
  }

  if (req.method === "POST") {
    const b = req.body || {};
    if (b.signout) {
      if (HEX32.test(String(b.sid || ""))) await del(`private/sessions/${b.sid}`);
      return res.json({ ok: true });
    }

    if (b.action === "linkEmail" || b.action === "unlinkEmail") {
      const sid = String(b.sid || "");
      const s = HEX32.test(sid) ? await get(`private/sessions/${sid}`) : null;
      if (!s || s.exp < Date.now()) return res.status(401).json({ error: "Please sign in with WhatsApp first." });

      if (b.action === "unlinkEmail") {
        if (s.emailHash) await del(`private/emails/${s.emailHash}`);
        delete s.emailHash;
        await put(`private/sessions/${sid}`, s);
        return res.json({ ok: true });
      }

      try {
        const email = await verifyEmailToken(b.idToken);
        const hash = emailHash(email);
        const existing = await get(`private/emails/${hash}`);
        if (existing && existing.exp >= Date.now() && existing.uid !== s.uid) {
          return res.status(409).json({ error: "This email is already linked to another account." });
        }
        if (s.emailHash && s.emailHash !== hash) await del(`private/emails/${s.emailHash}`);
        await put(`private/emails/${hash}`, { uid: s.uid, exp: Date.now() + SESSION_DAYS * 86400000 });
        s.emailHash = hash;
        await put(`private/sessions/${sid}`, s);
        return res.json({ ok: true });
      } catch (e) {
        return res.status(401).json({ error: e.message || "Could not add your email." });
      }
    }

    if (b.idToken) {
      try {
        const email = await verifyEmailToken(b.idToken);
        const hash = emailHash(email);
        const linked = await get(`private/emails/${hash}`);
        if (!linked || linked.exp < Date.now()) {
          return res.status(404).json({ error: "This email is not linked to an account. Sign up with WhatsApp first, then add your email on this page." });
        }
        const manager = await get(`private/managers/${linked.uid}`);
        const role = ADMINS.some((number) => identityHash(number) === linked.uid) ? "admin" : manager ? "manager" : "fan";
        const club = role === "manager" ? manager.club || null : null;
        const sid = crypto.randomBytes(16).toString("hex");
        const s = { uid: linked.uid, role, club, emailHash: hash, exp: Date.now() + SESSION_DAYS * 86400000 };
        await put(`private/sessions/${sid}`, s);
        return res.json({ sid, ...(await describe(s)) });
      } catch (e) {
        return res.status(401).json({ error: e.message || "Could not sign in with email." });
      }
    }

    const code = String(b.code || "");
    const login = HEX32.test(code) ? await get(`private/logins/${code}`) : null;
    if (!login || login.exp < Date.now()) return res.status(401).json({ error: "This sign-in link has expired or was already used. Send LOGIN to the WhatsApp bot for a new one." });
    await del(`private/logins/${code}`);
    const sid = crypto.randomBytes(16).toString("hex");
    const s = { uid: login.uid, role: login.role, club: login.club || null, exp: Date.now() + SESSION_DAYS * 86400000 };
    await put(`private/sessions/${sid}`, s);
    return res.json({ sid, ...(await describe(s)) });
  }

  return res.status(405).json({ error: "Method not allowed." });
};
