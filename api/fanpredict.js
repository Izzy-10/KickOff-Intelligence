const DB = process.env.FIREBASE_DB_URL;
const SECRET = process.env.FIREBASE_DB_SECRET || "";
const url = (p) => `${DB}/${p}.json${SECRET ? `?auth=${SECRET}` : ""}`;
const get = async (p) => (await fetch(url(p))).json();
const put = async (p, v) => fetch(url(p), { method: "PUT", body: JSON.stringify(v) });
const clean = (v, n) => String(v == null ? "" : v).replace(/[<>&"'`]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  const b = req.body || {};
  let id = String(b.id || "");
  const fid = String(b.fixture || "");
  const nick = clean(b.nick, 20), h = Number(b.h), a = Number(b.a);

  if (b.sid !== undefined) {
    const sid = String(b.sid);
    const s = /^[a-f0-9]{32}$/.test(sid) ? await get(`private/sessions/${sid}`) : null;
    if (!s || s.exp < Date.now()) return res.status(401).json({ error: "Your sign-in has expired. Sign in again." });
    id = s.uid;
  } else if (!/^[a-f0-9]{24}$/.test(id)) {
    return res.status(400).json({ error: "Could not identify this phone. Allow site storage and try again." });
  }
  if (!/^\w{1,30}$/.test(fid)) return res.status(400).json({ error: "Unknown match." });
  if (nick.length < 2) return res.status(400).json({ error: "Enter a nickname of at least 2 letters." });
  if (![h, a].every((n) => Number.isInteger(n) && n >= 0 && n <= 20)) return res.status(400).json({ error: "Goals must be whole numbers from 0 to 20." });

  const f = await get(`fixtures/${fid}`);
  if (!f || f.hs != null) return res.status(404).json({ error: "This match is no longer open for predictions." });

  if (f.ko && Date.now() >= f.ko) return res.status(403).json({ error: "Predictions closed at kickoff." });

  await put(`predictions/${fid}/${id}`, { n: nick, h, a, home: f.home, away: f.away, at: Date.now() });
  return res.json({ ok: true });
};
