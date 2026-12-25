const DB = process.env.FIREBASE_DB_URL;
const SECRET = process.env.FIREBASE_DB_SECRET || "";
const url = (p) => `${DB}/${p}.json${SECRET ? `?auth=${SECRET}` : ""}`;
const get = async (p) => (await fetch(url(p))).json();

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=60");
  const me = String((req.query || {}).me || "");
  const [results, preds] = await Promise.all([get("results"), get("predictions")]);
  const done = Object.values(results || {})
    .filter((r) => r.status === "verified" && r.hs != null)
    .sort((a, b) => (a.at || 0) - (b.at || 0));

  const board = {};
  for (const fid of Object.keys(preds || {})) {
    for (const dev of Object.keys(preds[fid])) {
      const p = preds[fid][dev];
      const r = done.find((x) => x.home === p.home && x.away === p.away && (x.at || 0) > p.at);
      if (!r) continue;
      const exact = p.h === Number(r.hs) && p.a === Number(r.as);
      const right = Math.sign(p.h - p.a) === Math.sign(Number(r.hs) - Number(r.as));
      const x = board[dev] || (board[dev] = { dev, n: p.n, pts: 0, exact: 0, played: 0, last: 0 });
      x.pts += exact ? 3 : right ? 1 : 0;
      x.exact += exact ? 1 : 0;
      x.played += 1;
      if (p.at >= x.last) { x.last = p.at; x.n = p.n; }
    }
  }

  const all = Object.values(board).sort((a, b) => b.pts - a.pts || b.exact - a.exact || a.played - b.played);
  const mine = all.findIndex((x) => x.dev === me);
  return res.json({
    top: all.slice(0, 50).map((x) => ({ n: x.n, pts: x.pts, exact: x.exact, played: x.played, you: x.dev === me })),
    you: mine >= 0 ? { rank: mine + 1, pts: all[mine].pts, played: all[mine].played } : null,
    total: all.length,
  });
};
