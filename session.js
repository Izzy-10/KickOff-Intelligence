const crypto = require("crypto");
const DB = process.env.FIREBASE_DB_URL;
const SECRET = process.env.FIREBASE_DB_SECRET || "";
const url = (p) => `${DB}/${p}.json${SECRET ? `?auth=${SECRET}` : ""}`;
const get = async (p) => (await fetch(url(p))).json();
const put = async (p, v) => fetch(url(p), { method: "PUT", body: JSON.stringify(v) });
const del = async (p) => fetch(url(p), { method: "DELETE" });
const HEX32 = /^[a-f0-9]{32}$/;
const SESSION_DAYS = 30;

async function describe(s) {
  const teams = (await get("league/teams")) || {};
  return { uid: s.uid, role: s.role, club: s.club || null, clubName: s.club ? teams[s.club] || null : null };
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
