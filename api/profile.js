const DB = process.env.FIREBASE_DB_URL;
const SECRET = process.env.FIREBASE_DB_SECRET || "";
const crypto = require("crypto");
const ADMINS = (process.env.ADMIN_NUMBERS || "").split(",").map((s) => s.trim()).filter(Boolean);
const HASH_SALT = process.env.HASH_SALT || "kickoff-mzansi";
const url = (p) => `${DB}/${p}.json${SECRET ? `?auth=${SECRET}` : ""}`;
const get = async (p) => (await fetch(url(p))).json();
const put = async (p, v) => fetch(url(p), { method: "PUT", body: JSON.stringify(v) });
const clean = (v, n) => String(v == null ? "" : v).replace(/[<>]/g, "").trim().slice(0, n);
const identityHash = (number) => crypto.createHmac("sha256", HASH_SALT).update(String(number)).digest("hex").slice(0, 16);

async function session(t) {
  if (!/^[a-f0-9]{32}$/.test(t || "")) return null;
  const s = (await get(`private/tokens/${t}`)) || (await get(`private/sessions/${t}`));
  if (!s || s.exp <= Date.now()) return null;
  if (!s.uid) return s;
  const manager = await get(`private/managers/${s.uid}`);
  const role = ADMINS.some((number) => identityHash(number) === s.uid) ? "admin" : manager ? "manager" : "fan";
  return { ...s, role, club: role === "manager" ? manager.club || null : null };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const t = req.method === "GET" ? (req.query || {}).t : req.body && req.body.t;
  const s = await session(t);
  if (!s) return res.status(401).json({ error: "This link has expired. Send EDIT to the WhatsApp bot for a new one." });
  const teams = (await get("league/teams")) || {};

  if (req.method === "GET") {
    const club = s.role === "admin" ? (req.query.club || Object.keys(teams)[0]) : s.club;
    if (!teams[club]) return res.status(404).json({ error: "Club not found." });
    return res.json({
      role: s.role, club,
      teams: s.role === "admin" ? teams : { [club]: teams[club] },
      profile: (await get(`clubs/${club}`)) || {},
    });
  }

  if (req.method === "POST") {
    const b = req.body || {};
    const club = s.role === "admin" ? b.club : s.club;
    if (!teams[club]) return res.status(400).json({ error: "Unknown club." });
    if (b.consent !== true) return res.status(400).json({ error: "Please tick the under-18 confirmation." });
    const p = b.profile || {};
    const squad = (Array.isArray(p.squad) ? p.squad : []).slice(0, 40)
      .map((x) => ({ n: clean(x.n, 40), pos: clean(x.pos, 12), no: clean(x.no, 3) }))
      .filter((x) => x.n);
    await put(`clubs/${club}`, {
      about: clean(p.about, 500), ground: clean(p.ground, 80), founded: clean(p.founded, 4),
      colours: clean(p.colours, 40), social: clean(p.social, 120), squad, updated: Date.now(),
    });
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: "Method not allowed." });
};
