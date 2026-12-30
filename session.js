const crypto = require("crypto");
const DB = process.env.FIREBASE_DB_URL;
const SECRET = process.env.FIREBASE_DB_SECRET || "";
const url = (p) => `${DB}/${p}.json${SECRET ? `?auth=${SECRET}` : ""}`;
const get = async (p) => (await fetch(url(p))).json();
const put = async (p, v) => fetch(url(p), { method: "PUT", body: JSON.stringify(v) });
const del = async (p) => fetch(url(p), { method: "DELETE" });
const HEX32 = /^[a-f0-9]{32}$/;
const SESSION_DAYS = 30;
// Same salted code as the WhatsApp bot, so emails are stored only as coded IDs.
const code16 = (v) => crypto.createHmac("sha256", process.env.HASH_SALT || "kickoff-mzansi").update(String(v)).digest("hex").slice(0, 16);

async function describe(s) {
  const teams = (await get("league/teams")) || {};
  const linked = await get(`private/emailOf/${s.uid}`);
  return { uid: s.uid, role: s.role, club: s.club || null, clubName: s.club ? teams[s.club] || null : null, emailLinked: Boolean(linked) };
}

async function startSession(s) {
  const sid = crypto.randomBytes(16).toString("hex");
  const rec = { uid: s.uid, role: s.role, club: s.club || null, exp: Date.now() + SESSION_DAYS * 86400000 };
  await put(`private/sessions/${sid}`, rec);
  return { sid, ...(await describe(rec)) };
}

async function activeSession(sid) {
  sid = String(sid || "");
  const s = HEX32.test(sid) ? await get(`private/sessions/${sid}`) : null;
  return s && s.exp >= Date.now() ? s : null;
}

// Asks Firebase Authentication whether this sign-in token is real and the email is confirmed.
async function verifyEmailToken(idToken) {
  const key = process.env.FIREBASE_API_KEY;
  if (!key) return { status: 503, error: "Email sign-in is not set up yet." };
  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${key}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: String(idToken || "") }),
    });
    const j = await r.json();
    const u = r.ok && j.users && j.users[0];
    if (!u || !u.email || !u.emailVerified) return { status: 401, error: "We could not confirm that email. Ask for a new link and try again." };
    return { email: String(u.email).toLowerCase() };
  } catch (e) {
    return { status: 502, error: "Could not reach the email service. Try again in a moment." };
  }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    const s = await activeSession((req.query || {}).sid);
    if (!s) return res.status(401).json({ error: "Not signed in." });
    return res.json(await describe(s));
  }

  if (req.method === "POST") {
    const b = req.body || {};

    if (b.signout) {
      if (HEX32.test(String(b.sid || ""))) await del(`private/sessions/${b.sid}`);
      return res.json({ ok: true });
    }

    if (b.action === "linkEmail" || b.action === "unlinkEmail") {
      const s = await activeSession(b.sid);
      if (!s) return res.status(401).json({ error: "Please sign in with WhatsApp first." });
      const old = await get(`private/emailOf/${s.uid}`);
      if (b.action === "unlinkEmail") {
        if (old) { await del(`private/emails/${old.h}`); await del(`private/emailOf/${s.uid}`); }
        return res.json({ ok: true });
      }
      const v = await verifyEmailToken(b.idToken);
      if (v.error) return res.status(v.status).json({ error: v.error });
      const h = code16("email:" + v.email);
      const taken = await get(`private/emails/${h}`);
      if (taken && taken.uid !== s.uid) return res.status(409).json({ error: "This email is already linked to another account." });
      if (old && old.h !== h) await del(`private/emails/${old.h}`);
      await put(`private/emails/${h}`, { uid: s.uid, role: s.role, club: s.club || null });
      await put(`private/emailOf/${s.uid}`, { h });
      return res.json({ ok: true });
    }

    if (b.idToken) {
      const v = await verifyEmailToken(b.idToken);
      if (v.error) return res.status(v.status).json({ error: v.error });
      const rec = await get(`private/emails/${code16("email:" + v.email)}`);
      if (!rec) return res.status(404).json({ error: "This email is not linked to an account. Sign up with WhatsApp first, then add your email on this page." });
      return res.json(await startSession(rec));
    }

    const code = String(b.code || "");
    const login = HEX32.test(code) ? await get(`private/logins/${code}`) : null;
    if (!login || login.exp < Date.now()) return res.status(401).json({ error: "This sign-in link has expired or was already used. Send LOGIN to the WhatsApp bot for a new one." });
    await del(`private/logins/${code}`);
    return res.json(await startSession(login));
  }

  return res.status(405).json({ error: "Method not allowed." });
};
