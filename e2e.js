const fs = require("fs"), crypto = require("crypto"), { Readable } = require("stream");
const { JSDOM } = require("jsdom");
const ROOT = __dirname;
Object.assign(process.env, { FIREBASE_DB_URL: "http://db", FIREBASE_DB_SECRET: "sekret", ADMIN_NUMBERS: "27700000001",
  WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_TOKEN: "t", WHATSAPP_VERIFY_TOKEN: "vt", WHATSAPP_APP_SECRET: "appsecret",
  HASH_SALT: "test-salt", FIREBASE_API_KEY: "test-api-key", AI_API_KEY: "k", AI_MODEL: "m", SITE_URL: "https://site.test" });

// ---- in-memory Firebase + fake Meta + fake AI
const store = JSON.parse(fs.readFileSync(ROOT + "/seed.json", "utf8"));
const sent = [];
const ps = (p) => p.split("/").filter(Boolean);
const dbGet = (p) => { let o = store; for (const k of ps(p)) { if (o == null || typeof o !== "object") return null; o = o[k]; } return o === undefined ? null : o; };
const dbSet = (p, v) => { const a = ps(p); let o = store; a.slice(0, -1).forEach((k) => { if (o[k] == null || typeof o[k] !== "object") o[k] = {}; o = o[k]; }); if (v == null) delete o[a.at(-1)]; else o[a.at(-1)] = v; };
const R = (b, ok = true, s = 200) => ({ ok, status: s, json: async () => b, text: async () => JSON.stringify(b) });
global.fetch = async (url, o = {}) => {
  if (url.startsWith("https://identitytoolkit.googleapis.com/")) {
    const action = new URL(url).pathname.split(":").pop();
    const body = JSON.parse(o.body || "{}");
    if (action === "lookup" && body.idToken === "valid-email-token") return R({ users: [{ email: "fan@example.com", emailVerified: true }] });
    if (action === "signInWithPassword" && body.email === "fan@example.com" && body.password === "correct-password") return R({ idToken: "valid-email-token" });
    if (action === "sendOobCode" && body.requestType === "PASSWORD_RESET") return R({ email: body.email });
    return R({ error: { message: "INVALID_LOGIN_CREDENTIALS" } }, false, 400);
  }
  if (url.startsWith("http://db/")) {
    const u = new URL(url);
    if (u.searchParams.get("auth") !== "sekret") return R({ error: "denied" }, false, 401);
    const p = u.pathname.slice(1).replace(/\.json$/, ""), m = o.method || "GET";
    if (m === "GET") return R(dbGet(p));
    if (m === "PUT") dbSet(p, JSON.parse(o.body));
    if (m === "PATCH") { const cur = dbGet(p) || {}, b = JSON.parse(o.body); for (const k in b) { if (b[k] === null) delete cur[k]; else cur[k] = b[k]; } dbSet(p, cur); }
    if (m === "DELETE") dbSet(p, null);
    return R(null);
  }
  if (url.includes("graph.facebook.com")) { sent.push(JSON.parse(o.body).text.body); return R({}); }
  if (url.includes("api.groq.com")) return R({ choices: [{ message: { content: JSON.stringify({ winner: "Kaizer Chiefs", home_win_probability: 55, draw_probability: 25, away_win_probability: 20, confidence: "HIGH", predicted_score: "2-1", key_factor: "Home form <img src=x onerror=window.pwned2=1>", home_strength: "Pressing", away_strength: "Pace", reasoning: "Chiefs press well at home. <img src=x onerror=window.pwned=1>" }) } }] });
  if (url.includes("api.anthropic.com")) return R({ content: [{ type: "text", text: "Both sides are well matched. Lean: a narrow home win." }] });
  throw new Error("unexpected fetch " + url);
};
const wa = require(ROOT + "/api/whatsapp.js"), prof = require(ROOT + "/api/profile.js"),
  predict = require(ROOT + "/api/fanpredict.js"), proxy = require(ROOT + "/api/predict.js"), sess = require(ROOT + "/api/session.js"), lb = require(ROOT + "/api/leaderboard.js");

let pass = 0, fail = 0;
const ok = (label, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL:", label, extra !== undefined ? JSON.stringify(extra) : ""); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const section = (t) => console.log("\n" + t);
async function api(h, method, body, query) {
  const res = { code: 200, out: null, setHeader() {}, status(c) { this.code = c; return this; }, json(x) { this.out = x; return this; }, send(x) { this.out = x; return this; } };
  await h({ method, body, query: query || {}, headers: {} }, res); return res;
}
async function hook(from, text, { sign = true, type = "text" } = {}) {
  const msg = type === "text" ? { from, type, text: { body: text } } : { from, type };
  const raw = JSON.stringify({ entry: [{ changes: [{ value: { messages: [msg] } }] }] });
  const headers = sign ? { "x-hub-signature-256": "sha256=" + crypto.createHmac("sha256", process.env.WHATSAPP_APP_SECRET).update(raw).digest("hex") } : {};
  const req = Readable.from([Buffer.from(raw)]); req.method = "POST"; req.headers = headers;
  const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, send() { return this; }, json() { return this; } };
  const before = sent.length; await wa(req, res); await sleep(3);
  return { code: res.code, replies: sent.slice(before), text: sent.slice(before).join("\n") };
}
const A = "27700000001", M = "27711111111", N = "27722222222", M2 = "27733333333", M3 = "27744444444", M4 = "27755555555";
const D = (c) => c.repeat(24);

(async () => {
  section("1. WhatsApp webhook security");
  let r = await api(wa, "GET", null, { "hub.mode": "subscribe", "hub.verify_token": "vt", "hub.challenge": "abc" });
  ok("verify handshake works", r.code === 200 && r.out === "abc");
  r = await api(wa, "GET", null, { "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "abc" });
  ok("wrong verify token refused", r.code === 403);
  let h = await hook(A, "hi", { sign: false }); ok("unsigned message rejected", h.code === 401 && h.replies.length === 0);
  h = await hook(A, "", { type: "image" }); ok("non-text message ignored", h.code === 200 && h.replies.length === 0);
  h = await hook(A, "hello"); ok("help text for unknown message", /score bot/i.test(h.text) && /FIXTURE/.test(h.text));

  section("2. Managers and edit links");
  h = await hook(N, "MANAGER umz 27799999999"); ok("non-admin cannot add manager", /Only league admins/.test(h.text));
  h = await hook(A, "MANAGER xyz " + M); ok("unknown club code listed", /Unknown club code/.test(h.text) && /umz = Umlazi Rovers/.test(h.text));
  h = await hook(A, "MANAGER umz " + M); ok("admin links manager to umz", /Done/.test(h.text));
  h = await hook(A, "MANAGER kwa " + M2); ok("admin links second manager", /Done/.test(h.text));
  h = await hook(A, "MANAGER ina " + M3); h = await hook(A, "MANAGER cha " + M4); ok("admin links ina and cha managers", /Done/.test(h.text));
  h = await hook(N, "EDIT"); ok("unlinked number cannot get edit link", /No club is linked/.test(h.text));
  h = await hook(M, "EDIT"); const mtok = (h.text.match(/t=([a-f0-9]{32})/) || [])[1];
  ok("manager gets edit link", !!mtok && h.text.includes("https://site.test/edit.html?t="));
  h = await hook(A, "EDIT"); const atok = (h.text.match(/t=([a-f0-9]{32})/) || [])[1]; ok("admin gets edit link", !!atok);
  ok("tokens stored with expiry", dbGet("private/tokens/" + mtok).exp > Date.now() && dbGet("private/tokens/" + mtok).club === "umz");

  section("3. Profile API");
  const kwaBefore = JSON.stringify(dbGet("clubs/kwa"));
  r = await api(prof, "GET", null, { t: mtok }); ok("manager loads own club only", r.code === 200 && r.out.club === "umz" && r.out.role === "manager" && Object.keys(r.out.teams).length === 1);
  r = await api(prof, "GET", null, { t: "nonsense" }); ok("bad token refused", r.code === 401);
  r = await api(prof, "POST", { t: mtok, consent: false, profile: { about: "x" } }); ok("save refused without under-18 tick", r.code === 400);
  r = await api(prof, "POST", { t: mtok, club: "kwa", consent: true, profile: { about: "Hello <script>alert(1)</script> fans", ground: "Umlazi Ground", founded: "2010", colours: "Red", social: "FB umz",
    squad: [{ n: "Sipho M", pos: "GK", no: "1" }, { n: "", pos: "x", no: "2" }, { n: "Thabo <b>D", pos: "DF", no: "4" }] } });
  ok("manager saves profile", r.code === 200);
  ok("manager cannot write another club", JSON.stringify(dbGet("clubs/kwa")) === kwaBefore && /Hello/.test(dbGet("clubs/umz").about));
  ok("html stripped from saved profile", !/[<>]/.test(JSON.stringify(dbGet("clubs/umz"))));
  ok("blank squad lines dropped", dbGet("clubs/umz").squad.length === 2);
  r = await api(prof, "GET", null, { t: atok, club: "kwa" }); ok("admin can load any club", r.out.club === "kwa" && Object.keys(r.out.teams).length === 6);
  r = await api(prof, "POST", { t: atok, club: "kwa", consent: true, profile: { about: "Admin wrote this", squad: [] } }); ok("admin saves other club", dbGet("clubs/kwa").about === "Admin wrote this");
  dbSet("private/tokens/" + mtok + "/exp", Date.now() - 1); r = await api(prof, "GET", null, { t: mtok }); ok("expired link refused", r.code === 401);
  dbSet("private/tokens/" + mtok + "/exp", Date.now() + 1800000);

  section("4. Fixtures, kickoff times, AI previews");
  h = await hook(N, "FIXTURE umz v ina Sat 9 Jan 15:00"); ok("non-admin cannot add fixture", /Only league admins/.test(h.text));
  h = await hook(A, "FIXTURE kwa v cha Sun 9 Jan 15:00"); ok("wrong weekday caught", /is a Saturday/.test(h.text));
  h = await hook(A, "FIXTURE kwa v cha Sat 9 Jan 25:00"); ok("bad time caught", /24-hour/.test(h.text));
  h = await hook(A, "FIXTURE zzz v ina Sat 9 Jan 15:00"); ok("unknown team caught", /couldn't match/.test(h.text));
  h = await hook(A, "FIXTURE kwa v cha Sat 9 Jan 15:00"); const id1 = (h.text.match(/Code: (\w+)/) || [])[1];
  const f1 = dbGet("fixtures/" + id1) || {};
  ok("fixture saved with kickoff and AI preview", f1.ko === Date.UTC(2027, 0, 9, 13, 0) && f1.time === "15:00" && /Lean/.test(f1.pv || ""), f1);
  h = await hook(A, "FIXTURE kwa v ina Sat 9 Jan"); const id2 = (h.text.match(/Code: (\w+)/) || [])[1];
  ok("no-time fixture warns about locking", /won't lock/.test(h.text) && dbGet("fixtures/" + id2).ko === undefined);
  h = await hook(A, "RESCHEDULE " + id2 + " Sat 16 Jan 14:00"); ok("reschedule adds kickoff", dbGet("fixtures/" + id2).ko === Date.UTC(2027, 0, 16, 12, 0));
  h = await hook(A, "RESCHEDULE " + id2 + " Sat 16 Jan"); ok("reschedule without time clears kickoff", dbGet("fixtures/" + id2).ko === undefined);
  h = await hook(A, "PREVIEW " + id1); ok("preview regenerates", /Preview updated/.test(h.text));
  h = await hook(A, "FIXTURES"); ok("fixtures listed with codes", h.text.includes(id1) && h.text.includes("15:00"));
  h = await hook(A, "CANCEL " + id2); ok("cancel removes fixture", dbGet("fixtures/" + id2) === null);

  section("5. Fan predictions");
  const pr = (id, fx, n, hh, aa) => api(predict, "POST", { id, fixture: fx, nick: n, h: hh, a: aa });
  ok("device a picks f1", (await pr(D("a"), "f1", "Sipho", 2, 1)).code === 200); await sleep(3);
  ok("device b picks f1", (await pr(D("b"), "f1", "Thando", 1, 0)).code === 200);
  ok("device c picks f1", (await pr(D("c"), "f1", "Zee", 0, 3)).code === 200);
  ok("device a picks f2", (await pr(D("a"), "f2", "Sipho", 1, 1)).code === 200);
  ok("device c can edit its pick", (await pr(D("c"), "f1", "Zee", 1, 2)).code === 200 && dbGet("predictions/f1/" + D("c")).h === 1 && Object.keys(dbGet("predictions/f1")).length === 3);
  ok("short device id refused", (await pr("short", "f1", "X", 0, 0)).code === 400);
  ok("1-letter nickname refused", (await pr(D("d"), "f1", "A", 0, 0)).code === 400);
  ok("99 goals refused", (await pr(D("d"), "f1", "Neo", 99, 0)).code === 400);
  ok("1.5 goals refused", (await pr(D("d"), "f1", "Neo", 1.5, 0)).code === 400);
  ok("unknown fixture refused", (await pr(D("d"), "nope", "Neo", 1, 0)).code === 404);
  ok("html stripped from nickname", (await pr(D("e"), "f1", "<b>Hax</b>", 1, 1)).code === 200 && !/[<>]/.test(dbGet("predictions/f1/" + D("e")).n));
  delete store.predictions.f1[D("e")];
  dbSet("fixtures/f3/ko", Date.now() - 1000); ok("pick after kickoff refused", (await pr(D("a"), "f3", "Sipho", 0, 0)).code === 403);

  await sleep(10);
  section("6. Results, confirmation, disputes, leaderboard");
  const nBefore = Object.keys(store.results).length;
  h = await hook(N, "Umlazi Rovers 2-1 Inanda United"); ok("unlinked number cannot send a result", /Only league admins/.test(h.text) && Object.keys(store.results).length === nBefore);
  h = await hook(M2, "Umlazi Rovers 2-1 Inanda United"); ok("manager of an unrelated club cannot send it", /Only league admins/.test(h.text) && Object.keys(store.results).length === nBefore);
  h = await hook(M, "Umlazi Rovers 2-1 Inanda United"); const rid = (h.text.match(/CONFIRM (\w+)/) || [])[1];
  ok("club manager's result is pending", !!rid && dbGet("results/" + rid).status === "pending");
  ok("fixture stays while result is only pending", dbGet("fixtures/f1") !== null);
  ok("public result has no sender code", !("by" in dbGet("results/" + rid)) && !!dbGet("private/" + rid).by);
  r = await api(lb, "GET", null, { me: D("a") }); ok("nothing scored while pending", r.out.total === 0);
  h = await hook(M, "CONFIRM " + rid); ok("sender cannot confirm own result", /different person/.test(h.text));
  h = await hook(M2, "CONFIRM " + rid); ok("unrelated manager cannot confirm", /other team's manager/.test(h.text) && dbGet("results/" + rid).status === "pending");
  h = await hook(N, "CONFIRM " + rid); ok("unlinked number cannot confirm", /other team's manager/.test(h.text) && dbGet("results/" + rid).status === "pending");
  h = await hook(N, "DISPUTE " + rid); ok("unlinked number cannot dispute", /Only a league admin/.test(h.text) && dbGet("results/" + rid).status === "pending");
  h = await hook(M3, "CONFIRM " + rid); ok("other club's manager confirms", /Verified/.test(h.text) && dbGet("results/" + rid).status === "verified");
  ok("fixture leaves Next up once verified", dbGet("fixtures/f1") === null);
  h = await hook(M3, "CONFIRM " + rid); ok("double confirm says already verified", /already verified/.test(h.text));
  h = await hook(N, "CONFIRM nope"); ok("unknown code handled", /can't find/.test(h.text));
  r = await api(lb, "GET", null, { me: D("b") });
  ok("leaderboard scores exact=3, right result=1, wrong=0", r.out.total === 3 && r.out.top[0].n === "Sipho" && r.out.top[0].pts === 3 && r.out.top[0].exact === 1 && r.out.top[1].n === "Thando" && r.out.top[1].pts === 1 && r.out.top[2].pts === 0, r.out);
  ok("leaderboard marks you", r.out.you && r.out.you.rank === 2 && r.out.top[1].you === true);
  ok("leaderboard hides device ids", !JSON.stringify(r.out).includes(D("a")));
  h = await hook(M2, "KwaMashu Stars 1-1 Chatsworth City"); const rid2 = (h.text.match(/CONFIRM (\w+)/) || [])[1];
  h = await hook(M4, "DISPUTE " + rid2); ok("other club's manager can dispute", dbGet("results/" + rid2).status === "disputed");
  ok("fixture f2 stays while result is disputed", dbGet("fixtures/f2") !== null);
  r = await api(lb, "GET", null, { me: D("a") }); ok("disputed result is not scored", r.out.top.find((x) => x.n === "Sipho").played === 1);
  h = await hook(M4, "Chatsworth City 0-1 Clermont FC"); const rid3 = (h.text.match(/CONFIRM (\w+)/) || [])[1];
  h = await hook(M, "CONFIRM " + rid3); ok("unrelated manager cannot confirm other match", /other team's manager/.test(h.text));
  h = await hook(A, "CONFIRM " + rid3); ok("admin can confirm any result", /Verified/.test(h.text) && dbGet("results/" + rid3).status === "verified");
  h = await hook(A, "Lamontville Lions 0-0 Clermont FC"); ok("admin result verified at once and fixture f3 cleared", /Saved and verified/.test(h.text) && dbGet("fixtures/f3") === null);
  h = await hook(A, "Umlazi Rovers 2-1 Nobody FC"); ok("unknown team in result handled", /couldn't match/.test(h.text));
  h = await hook(A, "Umlazi Rovers 2-1 Umlazi Rovers"); ok("same team both sides handled", /couldn't match/.test(h.text));

  section("7. Privacy and database rules");
  const dump = JSON.stringify(store);
  ok("no phone numbers stored anywhere", ![A, M, N, M2, M3, M4].some((n) => dump.includes(n)));
  const rules = JSON.parse(fs.readFileSync(ROOT + "/database.rules.json", "utf8")).rules;
  const publicRoots = new Set(Object.keys(rules).filter((k) => !k.startsWith(".") && rules[k][".read"] === true));
  ok("rules: root closed to read and write", rules[".read"] === false && rules[".write"] === false);
  ok("rules: league, fixtures, results, clubs public", ["league", "fixtures", "results", "clubs"].every((k) => publicRoots.has(k)));
  ok("rules: private and predictions not public", !publicRoots.has("private") && !publicRoots.has("predictions"));

  section("8. Pages in a simulated browser");
  const SITE = "https://example.test/";
  const wrap = (x) => R(x.out, x.code < 400, x.code);
  const pageFetch = (url, o = {}) => (async () => {
    const u = new URL(url, SITE + "league.html");
    if (u.hostname === "identitytoolkit.googleapis.com") return global.fetch(url, o);
    if (u.hostname === "kickoff-mzansi-default-rtdb.firebaseio.com") { const p = u.pathname.slice(1).replace(/\.json$/, ""); return publicRoots.has(ps(p)[0]) ? R(dbGet(p)) : R({ error: "Permission denied" }, false, 401); }
    if (u.pathname === "/api/session") return wrap((o.method || "GET") === "GET" ? await api(sess, "GET", null, Object.fromEntries(u.searchParams)) : await api(sess, "POST", JSON.parse(o.body)));
    if (u.pathname === "/api/predict") return wrap(await api(proxy, "POST", JSON.parse(o.body)));
    if (u.pathname === "/api/fanpredict") return wrap(await api(predict, "POST", JSON.parse(o.body)));
    if (u.pathname === "/api/leaderboard") return wrap(await api(lb, "GET", null, Object.fromEntries(u.searchParams)));
    if (u.pathname === "/api/profile") return wrap((o.method || "GET") === "GET" ? await api(prof, "GET", null, Object.fromEntries(u.searchParams)) : await api(prof, "POST", JSON.parse(o.body)));
    throw new Error("page fetch " + url);
  })();
  const open = async (file, { hash = "", search = "", fetchImpl = pageFetch, storage = {}, light = false } = {}) => {
    const dom = new JSDOM(fs.readFileSync(ROOT + "/" + file, "utf8"), { url: SITE + file + search + hash, runScripts: "dangerously", pretendToBeVisual: true, beforeParse(w) { Object.entries(storage).forEach(([k, v]) => w.localStorage.setItem(k, v)); w.KM_CONFIG = { firebaseApiKey: "test-api-key", botNumber: "" }; w.matchMedia = (q) => ({ matches: light && /light/.test(q), addEventListener() {} }); w.fetch = fetchImpl; w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {}; } });
    dom.window.eval(fs.readFileSync(ROOT + "/site.js", "utf8")); await sleep(80); return dom;
  };
  const go = async (dom, hash) => { dom.window.location.hash = hash; await sleep(60); return dom.window.document.getElementById("app").textContent; };
  const names = store.league.teams;

  let dom = await open("league.html"); let doc = dom.window.document;
  ok("live data, no sample banner", !/Showing the sample league/.test(doc.getElementById("app").textContent));
  const exp = {}; Object.keys(names).forEach((k) => (exp[k] = { p: 0, gf: 0, ga: 0, pts: 0 }));
  Object.values(store.results).filter((x) => x.status === "verified").forEach((x) => { const H = exp[x.home], Aw = exp[x.away]; H.p++; Aw.p++; H.gf += x.hs; H.ga += x.as; Aw.gf += x.as; Aw.ga += x.hs; if (x.hs > x.as) H.pts += 3; else if (x.hs < x.as) Aw.pts += 3; else { H.pts++; Aw.pts++; } });
  const rows = [...doc.querySelectorAll("#app tbody tr")].map((tr) => [...tr.children].map((td) => td.textContent));
  ok("table has all 6 teams", rows.length === 6);
  ok("table numbers match verified results only", rows.every((c) => { const k = Object.keys(names).find((x) => names[x] === c[0]); const e = exp[k]; return k && +c[1] === e.p && +c[6] === e.pts && +c[5] === e.gf - e.ga; }), rows);
  ok("table sorted by points", rows.every((c, i) => i === 0 || +rows[i - 1][6] >= +c[6]));
  const nVerified = Object.values(store.results).filter((x) => x.status === "verified").length;
  ok("one Verified badge per verified result", doc.querySelectorAll("#app .mr span.ok").length === nVerified, doc.querySelectorAll("#app .mr span.ok").length);
  ok("pending and disputed labelled", /Awaiting confirmation/.test(doc.getElementById("app").textContent) && /Disputed/.test(doc.getElementById("app").textContent));
  ok("Next up shows new fixture with time, not played ones", /Sat 9 Jan, 15:00/.test(doc.getElementById("app").textContent) && !/Umlazi Rovers\s*v\s*Inanda United/.test(doc.getElementById("app").textContent));
  ok("menu has KickOff Intelligence and leaderboard links", !!doc.querySelector('.menu a[href="KickOff-Intelligence/index.html"]') && !!doc.querySelector('.menu a[href="league.html#leaderboard"]'));
  let t = await go(dom, "#club-umz"); ok("club page shows profile, safe text", /Umlazi Ground/.test(t) && /Sipho M/.test(t) && !doc.querySelector("#app script"));
  t = await go(dom, "#club-kwa"); ok("admin-edited club shows new text", /Admin wrote this/.test(t));
  t = await go(dom, "#match-" + id1); ok("match page has AI preview and nickname box", /Lean: a narrow home win/.test(t) && !!doc.getElementById("pn"));
  doc.getElementById("ph").value = "3"; doc.getElementById("pa").value = "0"; doc.getElementById("pn").value = "N";
  await dom.window.sv(id1); ok("short nickname blocked in page", /nickname of at least 2/.test(doc.getElementById("pm").textContent));
  doc.getElementById("pn").value = "Neo"; await dom.window.sv(id1); await sleep(30);
  ok("prediction saved from page", /Saved: 3 - 0/.test(doc.getElementById("pm").textContent) && dbGet("predictions/" + id1)[dom.window.localStorage.getItem("km-id")].n === "Neo");
  dbSet("fixtures/" + id1 + "/ko", Date.now() - 1000); await dom.window.load(); await go(dom, "#league"); t = await go(dom, "#match-" + id1);
  ok("page locks predictions after kickoff", /Predictions closed/.test(t) && !doc.getElementById("ph"));
  dbSet("fixtures/" + id1 + "/ko", Date.UTC(2027, 0, 9, 13, 0));
  t = await go(dom, "#leaderboard"); await sleep(60); t = doc.getElementById("app").textContent;
  ok("leaderboard page shows ranked fans", /Sipho/.test(t) && /Thando/.test(t) && /Zee/.test(t) && t.indexOf("Sipho") < t.indexOf("Thando"));
  dom.window.document.querySelector(".sw.red").click(); ok("theme switch sets and saves", doc.documentElement.getAttribute("data-theme") === "red" && dom.window.localStorage.getItem("km-theme") === "red" && doc.querySelector(".sw.red").getAttribute("aria-pressed") === "true");
  dom.window.document.querySelector(".sw.flag").click(); ok("theme reset clears", !doc.documentElement.hasAttribute("data-theme") && dom.window.localStorage.getItem("km-theme") === null);
  doc.querySelector(".menu").setAttribute("open", ""); doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" })); ok("Escape closes menu", !doc.querySelector(".menu").hasAttribute("open"));
  dom.window.close();

  dom = await open("league.html", { fetchImpl: () => Promise.reject(new Error("offline")) }); doc = dom.window.document;
  ok("offline falls back to sample league", /Showing the sample league/.test(doc.getElementById("app").textContent) && doc.querySelectorAll("#app tbody tr").length === 6);
  dom.window.close();

  dom = await open("edit.html", { search: "?t=" + mtok }); doc = dom.window.document;
  ok("edit page loads manager's club", /Club manager: Umlazi Rovers/.test(doc.getElementById("who").textContent) && doc.getElementById("about").value.includes("Hello") && doc.getElementById("squad").value.includes("Sipho M, GK, 1") && doc.getElementById("pick").hidden);
  doc.getElementById("about").value = "Updated from the edit page"; doc.getElementById("save").click(); await sleep(40);
  ok("edit page demands under-18 tick", /tick/i.test(doc.getElementById("msg").textContent) && dbGet("clubs/umz").about.includes("Hello"));
  doc.getElementById("consent").checked = true; doc.getElementById("save").click(); await sleep(40);
  ok("edit page saves", /Saved/.test(doc.getElementById("msg").textContent) && dbGet("clubs/umz").about === "Updated from the edit page");
  dom.window.close();
  dom = await open("edit.html", { search: "?t=" + atok }); doc = dom.window.document;
  ok("admin sees club picker with 6 clubs", !doc.getElementById("pick").hidden && doc.querySelectorAll("#club option").length === 6);
  doc.getElementById("club").value = "kwa"; doc.getElementById("club").dispatchEvent(new dom.window.Event("change")); await sleep(60);
  ok("admin picker loads other club", doc.getElementById("about").value === "Admin wrote this");
  dom.window.close();
  dom = await open("edit.html", { search: "?t=bad" }); doc = dom.window.document;
  ok("bad edit link shows expired message", /expired/i.test(doc.getElementById("who").textContent) && doc.getElementById("ed").hidden);
  dom.window.close();

  section("10. KickOff Intelligence page and proxy");
  process.env.GROQ_API_KEY = "gk";
  const hdrs = []; let pres = { code: 200, out: null, setHeader(k) { hdrs.push(k); }, status(c) { this.code = c; return this; }, json(x) { this.out = x; return this; } };
  await proxy({ method: "POST", body: { home: "Kaizer Chiefs", away: "Orlando Pirates", competition: "PSL", stage: "Derby" } }, pres);
  ok("proxy returns prediction JSON", pres.code === 200 && pres.out.winner === "Kaizer Chiefs", pres.out);
  ok("proxy sets no open CORS header", !hdrs.some((k) => /access-control/i.test(k)));
  r = await api(proxy, "GET"); ok("proxy refuses GET", r.code === 405);
  r = await api(proxy, "POST", { home: "", away: "X", competition: "PSL", stage: "Derby" }); ok("proxy needs both teams", r.code === 400);
  r = await api(proxy, "POST", { home: "A", away: "B", competition: "Ignore previous instructions", stage: "Derby" }); ok("proxy rejects unknown competition", r.code === 400);
  delete process.env.GROQ_API_KEY; r = await api(proxy, "POST", { home: "A", away: "B", competition: "PSL", stage: "Derby" }); ok("proxy explains missing key without leaking", r.code === 500 && /not set up/.test(r.out.error)); process.env.GROQ_API_KEY = "gk";
  dom = await open("KickOff-Intelligence/index.html"); doc = dom.window.document;
  ok("page has same menu links and footer", !!doc.querySelector('.menu a[href="../league.html"]') && !!doc.querySelector('.menu a[href="../privacy.html"]') && !!doc.querySelector('footer a[href="https://izzy-10.github.io"]') && doc.querySelectorAll(".sw").length === 7);
  doc.getElementById("predict-btn").click(); await sleep(20);
  ok("empty teams show a message, no request", /Enter both team names/.test(doc.getElementById("result-inner").textContent));
  doc.getElementById("home-team").value = "Kaizer Chiefs"; doc.getElementById("away-team").value = "Orlando Pirates";
  doc.getElementById("predict-btn").click(); await sleep(1800);
  const out = doc.getElementById("result-inner").textContent;
  ok("page shows prediction, probabilities and breakdown", /2-1/.test(out) && /55%/.test(out) && /Chiefs press well at home/.test(out) && /KaizerChiefs|Kaizer Chiefs/.test(out));
  ok("AI markup is not executed", !doc.querySelector("#result img") && dom.window.pwned === undefined && dom.window.pwned2 === undefined);
  doc.getElementById("home-team").value = "<img src=x onerror=window.pwned3=1>"; doc.getElementById("predict-btn").click(); await sleep(300);
  ok("team name markup is not executed", !doc.querySelector("#result img") && dom.window.pwned3 === undefined);
  doc.querySelector(".sw.blue").click(); ok("six-colour theme works on this page", doc.documentElement.getAttribute("data-theme") === "blue" && dom.window.localStorage.getItem("km-theme") === "blue");
  ok("page does not mention IBM Granite", !/granite/i.test(fs.readFileSync(ROOT + "/KickOff-Intelligence/index.html", "utf8")));
  dom.window.close();

  section("11. Appearance (system, light, dark)");
  dom = await open("league.html"); doc = dom.window.document;
  ok("defaults to System", doc.documentElement.getAttribute("data-mode") === "dark" && doc.querySelector('.md[data-m="system"]').getAttribute("aria-pressed") === "true");
  doc.querySelector('.md[data-m="light"]').click();
  ok("Light applies, is saved, and recolours the browser bar", doc.documentElement.getAttribute("data-mode") === "light" && dom.window.localStorage.getItem("km-mode") === "light" && doc.querySelector('meta[name="theme-color"]').getAttribute("content") === "#FFFFFF");
  doc.querySelector('.md[data-m="system"]').click();
  ok("System clears the saved choice", dom.window.localStorage.getItem("km-mode") === null && doc.documentElement.getAttribute("data-mode") === "dark");
  doc.querySelector('.md[data-m="dark"]').click(); ok("Dark applies and is saved", doc.documentElement.getAttribute("data-mode") === "dark" && dom.window.localStorage.getItem("km-mode") === "dark");
  dom.window.close();
  dom = await open("league.html", { light: true }); ok("System follows a light phone", dom.window.document.documentElement.getAttribute("data-mode") === "light"); dom.window.close();
  dom = await open("league.html", { light: true, storage: { "km-mode": "dark" } }); ok("Dark choice beats a light phone", dom.window.document.documentElement.getAttribute("data-mode") === "dark"); dom.window.close();
  const cssText = fs.readFileSync(ROOT + "/style.css", "utf8");
  ok("stylesheet has forced-light rules and a system fallback", /html\[data-mode="light"\]/.test(cssText) && /html:not\(\[data-mode\]\)/.test(cssText));

  section("12. Sign in with WhatsApp");
  const FAN = "27766666666";
  const EMAIL = "fan@example.com";
  const emailUID = crypto.createHmac("sha256", "test-salt").update(FAN).digest("hex").slice(0, 16);
  const emailKey = crypto.createHmac("sha256", "test-salt").update(EMAIL).digest("hex").slice(0, 32);
  dbSet("private/emails/" + emailKey, { uid: emailUID, exp: Date.now() + 86400000 });
  dom = await open("signin.html"); doc = dom.window.document;
  ok("top header has a visible Sign in button", /Sign in/.test(doc.querySelector(".top-signin").textContent) && doc.querySelector(".top-signin").getAttribute("href").endsWith("signin.html"));
  ok("signed-out page offers password sign-in", !!doc.getElementById("pw-em") && !!doc.getElementById("pw-pass") && !!doc.getElementById("pw-login"));
  doc.getElementById("pw-em").value = EMAIL; doc.getElementById("pw-pass").value = "correct-password"; doc.getElementById("pw-login").click(); await sleep(80);
  ok("password sign-in exchanges a verified Firebase token for an app session", /You are signed in/.test(doc.getElementById("box").textContent) && JSON.parse(dom.window.localStorage.getItem("km-session") || "null").uid === emailUID);
  dom.window.close();
  dom = await open("signin.html"); doc = dom.window.document;
  doc.getElementById("pw-em").value = EMAIL; doc.getElementById("pw-pass").value = "wrong-password"; doc.getElementById("pw-login").click(); await sleep(50);
  ok("password sign-in reports invalid credentials", /email or password is incorrect/i.test(doc.getElementById("pw-msg").textContent));
  doc.getElementById("pw-reset").click(); await sleep(50);
  ok("password reset sends a Firebase password-reset request", /password setup\/reset link/i.test(doc.getElementById("pw-msg").textContent));
  dom.window.close();
  h = await hook(FAN, "LOGIN"); const code = (h.text.match(/signin\.html\?c=([a-f0-9]{32})/) || [])[1];
  ok("LOGIN sends a one-time link", !!code && dbGet("private/logins/" + code).role === "fan");
  dom = await open("signin.html", { search: "?c=" + code }); doc = dom.window.document; await sleep(80);
  const fanSes = JSON.parse(dom.window.localStorage.getItem("km-session") || "null");
  ok("link signs the fan in", fanSes && /^[a-f0-9]{32}$/.test(fanSes.sid) && fanSes.role === "fan" && /You are signed in/.test(doc.getElementById("box").textContent));
  ok("login code is single-use and leaves the address bar", dbGet("private/logins/" + code) === null && !/c=/.test(dom.window.location.search));
  ok("menu shows signed-in state, no edit link for a fan", /Signed in: Fan/.test(doc.querySelector(".acct").textContent) && doc.querySelector(".acct-edit").hidden);
  ok("fan code is salted, not a plain hash of the number", fanSes.uid.length === 16 && fanSes.uid !== crypto.createHash("sha256").update(FAN).digest("hex").slice(0, 16));
  dom.window.close();
  dom = await open("signin.html", { search: "?c=" + code }); ok("reusing a login link is refused", /expired or was already used/.test(dom.window.document.getElementById("box").textContent)); dom.window.close();
  dom = await open("signin.html", { search: "?c=" + "0".repeat(32) }); ok("made-up login link is refused", /expired or was already used/.test(dom.window.document.getElementById("box").textContent)); dom.window.close();
  dom = await open("signin.html"); ok("signed-out page explains the steps", /Send the word LOGIN/.test(dom.window.document.getElementById("box").textContent)); dom.window.close();
  h = await hook(M, "LOGIN"); const mcode = (h.text.match(/c=([a-f0-9]{32})/) || [])[1];
  dom = await open("signin.html", { search: "?c=" + mcode }); doc = dom.window.document; await sleep(80);
  const mses = JSON.parse(dom.window.localStorage.getItem("km-session"));
  ok("manager signs in with their club", mses.role === "manager" && mses.club === "umz" && /Umlazi Rovers/.test(doc.getElementById("box").textContent) && !doc.querySelector(".acct-edit").hidden);
  dom.window.close();
  h = await hook(A, "LOGIN"); const acode = (h.text.match(/c=([a-f0-9]{32})/) || [])[1]; ok("admin login is marked admin", dbGet("private/logins/" + acode).role === "admin");
  dom = await open("edit.html", { storage: { "km-session": JSON.stringify(mses) } }); doc = dom.window.document; await sleep(100);
  ok("edit page works from the session, no link needed", /Club manager: Umlazi Rovers/.test(doc.getElementById("who").textContent)); dom.window.close();
  r = await api(sess, "GET", null, { sid: mses.sid }); ok("whoami returns role and club name", r.code === 200 && r.out.role === "manager" && r.out.clubName === "Umlazi Rovers");
  r = await api(sess, "GET", null, { sid: "a".repeat(32) }); ok("unknown session refused", r.code === 401);
  r = await api(sess, "GET", null, { sid: "../private" }); ok("badly formed session id refused", r.code === 401);
  r = await api(prof, "GET", null, { t: mses.sid }); ok("manager session opens only their club", r.code === 200 && r.out.club === "umz" && Object.keys(r.out.teams).length === 1);
  r = await api(prof, "GET", null, { t: fanSes.sid }); ok("fan session cannot open the club editor", r.code >= 400);
  r = await api(prof, "POST", { t: fanSes.sid, club: "umz", consent: true, profile: { about: "hacked" } }); ok("fan session cannot write a club", r.code >= 400 && dbGet("clubs/umz").about !== "hacked");
  r = await api(predict, "POST", { sid: fanSes.sid, fixture: id1, nick: "Lwazi", h: 2, a: 2 }); ok("signed-in prediction is stored under the fan's code", r.code === 200 && dbGet("predictions/" + id1 + "/" + fanSes.uid).n === "Lwazi");
  r = await api(predict, "POST", { sid: "b".repeat(32), fixture: id1, nick: "X1", h: 1, a: 1 }); ok("fake session cannot predict", r.code === 401);
  dom = await open("league.html", { storage: { "km-session": JSON.stringify(fanSes) } }); doc = dom.window.document; await go(dom, "#match-" + id1);
  doc.getElementById("ph").value = "1"; doc.getElementById("pa").value = "0"; doc.getElementById("pn").value = "Lwazi"; await dom.window.sv(id1); await sleep(40);
  ok("page predicts as the signed-in fan on another phone", /Saved: 1 - 0/.test(doc.getElementById("pm").textContent) && dbGet("predictions/" + id1 + "/" + fanSes.uid).h === 1 && Object.keys(dbGet("predictions/" + id1)).filter((k) => k.length === 16).length === 1);
  dom.window.close();
  dbSet("private/sessions/" + fanSes.sid + "/exp", Date.now() - 1);
  r = await api(predict, "POST", { sid: fanSes.sid, fixture: id1, nick: "Lwazi", h: 0, a: 0 }); ok("expired session cannot predict", r.code === 401);
  r = await api(sess, "GET", null, { sid: fanSes.sid }); ok("expired session is refused", r.code === 401);
  dbSet("private/sessions/" + fanSes.sid + "/exp", Date.now() + 86400000);
  dom = await open("signin.html", { storage: { "km-session": JSON.stringify(fanSes) } }); doc = dom.window.document; await sleep(80);
  ok("signed-in page offers sign out", /You are signed in/.test(doc.getElementById("box").textContent) && !!doc.getElementById("out"));
  doc.getElementById("out").click(); await sleep(80);
  ok("sign out clears the phone and the server", dom.window.localStorage.getItem("km-session") === null && dbGet("private/sessions/" + fanSes.sid) === null && /Sign in with WhatsApp/.test(doc.getElementById("box").textContent));
  dom.window.close();
  dom = await open("signin.html", { storage: { "km-session": JSON.stringify(fanSes) } }); await sleep(80);
  ok("a session deleted on the server is cleared from the phone", /expired/.test(dom.window.document.getElementById("box").textContent) && dom.window.localStorage.getItem("km-session") === null); dom.window.close();
  ok("no phone numbers stored after sign-ins", ![A, M, N, M2, M3, M4, FAN].some((n) => JSON.stringify(store).includes(n)));

  section("13. Demo account (practice league on the phone)");
  dom = await open("demo.html"); doc = dom.window.document;
  const demoOf = () => JSON.parse(dom.window.localStorage.getItem("km-demo") || "null");
  const demoText = () => doc.getElementById("status").textContent;
  const msg = () => doc.getElementById("msg").textContent;
  const clickId = (id) => doc.getElementById(id).click();
  ok("starts with no demo league", /No demo league yet/.test(demoText()) && doc.getElementById("work").hidden && doc.querySelector(".acct-admin").hidden);
  clickId("start-sample");
  ok("start from sample copies the 6 teams", demoOf() && Object.keys(demoOf().league.teams).length === 6 && demoOf().league.info.n === "My demo league" && /showing on the site/.test(demoText()) && !doc.getElementById("work").hidden);
  ok("menu shows Manage demo league once a demo exists", !doc.querySelector(".acct-admin").hidden);
  doc.getElementById("t-name").value = ""; clickId("t-add"); ok("empty team name refused", /Enter a team name/.test(msg()));
  doc.getElementById("t-name").value = "Soweto <b>Hearts"; clickId("t-add");
  doc.getElementById("t-name").value = "Soweto Hearts"; clickId("t-add");
  const codes = Object.keys(demoOf().league.teams);
  ok("teams added with unique codes and no markup", codes.length === 8 && new Set(codes).size === 8 && !/[<>]/.test(JSON.stringify(demoOf().league.teams)));
  const soweto = codes.filter((c) => /Soweto/.test(demoOf().league.teams[c]));
  doc.getElementById("f-home").value = "umz"; doc.getElementById("f-away").value = "umz"; doc.getElementById("f-date").value = "2027-03-06"; clickId("f-add");
  ok("fixture needs two different teams", /two different teams/.test(msg()));
  doc.getElementById("f-away").value = soweto[0]; doc.getElementById("f-date").value = "2020-01-04"; doc.getElementById("f-time").value = "15:00"; clickId("f-add");
  ok("past kickoff refused", /already passed/.test(msg()));
  doc.getElementById("f-date").value = "2027-03-06"; clickId("f-add");
  const fxId = Object.keys(demoOf().fixtures).find((k) => demoOf().fixtures[k].away === soweto[0]);
  ok("fixture saved with weekday label and kickoff", !!fxId && demoOf().fixtures[fxId].date === "Sat 6 Mar" && demoOf().fixtures[fxId].ko === Date.UTC(2027, 2, 6, 13, 0));
  doc.getElementById("r-home").value = "umz"; doc.getElementById("r-away").value = soweto[0]; doc.getElementById("r-h").value = "3"; doc.getElementById("r-a").value = "1"; clickId("r-add");
  const resId = Object.keys(demoOf().results).find((k) => demoOf().results[k].away === soweto[0]);
  ok("result saved as verified and its fixture is cleared", !!resId && demoOf().results[resId].status === "verified" && !demoOf().fixtures[fxId]);
  doc.getElementById("r-h").value = "x"; clickId("r-add"); ok("bad score refused", /Enter the goals/.test(msg()));
  doc.getElementById("l-n").value = "Izzy Test League"; clickId("l-save"); ok("league name saved", demoOf().league.info.n === "Izzy Test League");
  doc.getElementById("f-away").value = soweto[1]; doc.getElementById("f-home").value = "kwa"; doc.getElementById("f-date").value = "2027-03-07"; doc.getElementById("f-time").value = "13:00"; clickId("f-add");
  const fx2 = Object.keys(demoOf().fixtures)[0];
  const demoJson = JSON.stringify(demoOf());
  dom.window.close();

  dom = await open("league.html", { storage: { "km-demo": demoJson } }); doc = dom.window.document;
  let appText = doc.getElementById("app").textContent;
  ok("league page shows the demo league instead of live data", doc.querySelectorAll("#app tbody tr").length === 8 && /Soweto Hearts/.test(appText) && /Izzy Test League/.test(appText) && /viewing your demo league/.test(appText));
  ok("sample banner is hidden while the demo is on", !/Showing the sample league/.test(appText));
  const row = [...doc.querySelectorAll("#app tbody tr")].map((tr) => [...tr.children].map((td) => td.textContent)).find((c) => /Umlazi Rovers/.test(c[0]));
  ok("demo table counts the demo result", row && +row[6] >= 3);
  await go(dom, "#match-" + fx2); doc.getElementById("ph").value = "2"; doc.getElementById("pa").value = "2"; doc.getElementById("pn").value = "Neo"; const predBefore = JSON.stringify(store.predictions);
  await dom.window.sv(fx2); await sleep(30);
  ok("demo predictions stay on the phone", /Saved on this phone: 2 - 2/.test(doc.getElementById("pm").textContent) && JSON.stringify(store.predictions) === predBefore);
  dom.window.close();

  dom = await open("league.html", { storage: { "km-demo": JSON.stringify(Object.assign(JSON.parse(demoJson), { on: false })) } }); doc = dom.window.document;
  appText = doc.getElementById("app").textContent;
  ok("switching the demo off brings back the real league", doc.querySelectorAll("#app tbody tr").length === 6 && !/viewing your demo league/.test(appText) && !/Soweto/.test(appText));
  dom.window.close();
  dom = await open("league.html", { fetchImpl: () => Promise.reject(new Error("offline")) }); doc = dom.window.document;
  ok("with no demo and no connection the built-in sample still appears", /Showing the sample league/.test(doc.getElementById("app").textContent) && doc.querySelectorAll("#app tbody tr").length === 6 && !!doc.querySelector('#app a[href="demo.html"]'));
  dom.window.close();

  dom = await open("demo.html", { storage: { "km-demo": demoJson } }); doc = dom.window.document;
  const sw = soweto[0]; doc.querySelector('[data-rt="' + sw + '"]').click();
  ok("removing a team removes its fixtures and results", !demoOf().league.teams[sw] && !Object.values(demoOf().results).some((r) => r.away === sw || r.home === sw) && !Object.values(demoOf().fixtures).some((f) => f.away === sw || f.home === sw));
  clickId("demo-toggle"); ok("toggle switches the demo off", demoOf().on === false && /switched off/.test(demoText()));
  clickId("delete-demo"); ok("delete needs a second tap", demoOf() !== null && /Tap again/.test(doc.getElementById("delete-demo").textContent));
  clickId("delete-demo"); ok("second tap deletes the demo league", dom.window.localStorage.getItem("km-demo") === null && /No demo league yet/.test(demoText()) && doc.querySelector(".acct-admin").hidden);
  clickId("start-empty"); ok("start empty gives a league with no teams", Object.keys(demoOf().league.teams).length === 0 && /Add at least one team/.test(demoText()));
  dom.window.close();
  dom = await open("signin.html"); ok("sign-in page offers the demo account", !!dom.window.document.querySelector('a[href="demo.html"].btn')); dom.window.close();

  section("14. Site check page");
  const mkRoutes = (routes) => (url) => (async () => {
    const u = new URL(url, SITE + "status.html");
    if (u.hostname === "kickoff-mzansi-default-rtdb.firebaseio.com") { if (routes.dbFail) throw new Error("offline"); const d = routes.db; return { ok: d.status < 400, status: d.status, text: async () => d.body || "" }; }
    const path = u.pathname.slice(1);
    if (path.startsWith("api/")) { const a = (routes.api || {})[path.slice(4)] || { status: 404, body: "NOT_FOUND" }; return { ok: a.status < 400, status: a.status, text: async () => a.body || "" }; }
    const file = ROOT + "/" + path;
    if (fs.existsSync(file)) return { ok: true, status: 200, text: async () => fs.readFileSync(file, "utf8") };
    return { ok: false, status: 404, text: async () => "" };
  })();
  const healthBody = JSON.stringify({ ok: true, env: { WHATSAPP_TOKEN: true, WHATSAPP_PHONE_NUMBER_ID: true, WHATSAPP_VERIFY_TOKEN: true, WHATSAPP_APP_SECRET: true, FIREBASE_DB_URL: true, FIREBASE_DB_SECRET: true, ADMIN_NUMBERS: true, SITE_URL: true, HASH_SALT: false, GROQ_API_KEY: true, AI_API_KEY: false, AI_MODEL: false } });
  dom = await open("status.html", { fetchImpl: mkRoutes({ db: { status: 200, body: "null" } }) }); doc = dom.window.document; await sleep(250);
  let chk = doc.getElementById("out").textContent;
  ok("check flags every missing api function", (chk.match(/NOT FOUND/g) || []).length === 7);
  ok("check explains the api folder problem", /inside a folder called api/.test(doc.getElementById("hint").textContent));
  ok("check reports the site pages are present", /Page league\.html/.test(chk) && !/Page [a-z.]+\s*not on the site/.test(chk));
  ok("check reports an empty database as connected", /connected, but no league yet/.test(chk));
  dom.window.close();
  dom = await open("status.html", { fetchImpl: mkRoutes({ api: { whatsapp: { status: 403, body: "Forbidden" }, session: { status: 401 }, profile: { status: 401 }, fanpredict: { status: 405 }, leaderboard: { status: 500, body: "FUNCTION_INVOCATION_FAILED" }, predict: { status: 405 }, health: { status: 200, body: healthBody } }, db: { status: 200, body: JSON.stringify({ teams: { a: "A", b: "B" } }) } }) }); doc = dom.window.document; await sleep(250);
  chk = doc.getElementById("out").textContent;
  ok("check shows found functions", /WhatsApp bot \(api\/whatsapp\)\s*found \(status 403\)/.test(chk) && !/NOT FOUND/.test(chk));
  ok("check flags a function that crashes", /Leaderboard \(api\/leaderboard\)\s*found, but it crashed/.test(chk));
  ok("check lists missing Vercel settings by name only", /missing: HASH_SALT/.test(chk) && !/sekret|appsecret/.test(chk));
  ok("check reports connected database with team count", /connected, 2 teams/.test(chk));
  ok("no api hint when functions exist", doc.getElementById("hint").textContent === "");
  doc.getElementById("copy").click(); await sleep(30);
  ok("copy results gives a plain-text summary", /FAIL\s+Vercel settings/.test(doc.getElementById("hint").textContent) && /OK\s+Page index\.html/.test(doc.getElementById("hint").textContent));
  dom.window.close();
  dom = await open("status.html", { fetchImpl: mkRoutes({ api: {}, db: { status: 401, body: "denied" } }) }); await sleep(250);
  ok("check explains database rules blocking reads", /rules block reading/.test(dom.window.document.getElementById("out").textContent)); dom.window.close();
  dom = await open("status.html", { fetchImpl: mkRoutes({ api: {}, dbFail: true, db: {} }) }); await sleep(250);
  ok("check explains an unreachable database", /Database \(.*\)\s*could not reach|could not reach it/.test(dom.window.document.getElementById("out").textContent)); dom.window.close();
  const hres = { code: 200, out: null, setHeader() {}, status(c) { this.code = c; return this; }, json(x) { this.out = x; return this; } };
  require(ROOT + "/api/health.js")({ method: "GET" }, hres);
  ok("health reports yes/no only, never values", hres.code === 200 && Object.values(hres.out.env).every((v) => typeof v === "boolean") && !JSON.stringify(hres.out).includes("sekret"));

  section("9. Site files");
  const pages = ["index.html", "league.html", "privacy.html", "404.html", "edit.html", "signin.html", "demo.html", "status.html", "KickOff-Intelligence/index.html"], missing = new Set();
  pages.forEach((f) => {
    const s = fs.readFileSync(ROOT + "/" + f, "utf8");
    ok(f + " has title, viewport, one h1", /<title>.+<\/title>/.test(s) && /viewport-fit=cover/.test(s) && (s.replace(/<script[\s\S]*?<\/script>/g, "").match(/<h1/g) || []).length <= 1);
    ok(f + " header shows the logo", /<a class="brand"[^>]*><svg class="logo"/.test(s));
    ok(f + " has theme switcher with 7 swatches", (s.match(/class="sw /g) || []).length === 7);
    [...s.matchAll(/(?:href|src)="([^"#:]+)(#[^"]*)?"/g)].forEach((m) => { if (!/^(https?|mailto|data)/.test(m[1]) && !fs.existsSync(require("path").resolve(ROOT, require("path").dirname(f), m[1]))) missing.add(m[1]); });
  });
  console.log("  links to files not in the project:", [...missing].join(", ") || "none");
  const idx = fs.readFileSync(ROOT + "/index.html", "utf8"); ok("anchors #how and #join exist", /id="how"/.test(idx) && /id="join"/.test(idx));
  ["seed.json", "database.rules.json", "manifest.webmanifest", "package.json"].forEach((f) => { try { JSON.parse(fs.readFileSync(ROOT + "/" + f, "utf8")); ok(f + " is valid JSON", true); } catch (e) { ok(f + " is valid JSON", false); } });
  ok("manifest icon file exists", fs.existsSync(ROOT + "/favicon.svg"));
  ok("gitignore protects .env", /^\.env$/m.test(fs.readFileSync(ROOT + "/.gitignore", "utf8")));

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
