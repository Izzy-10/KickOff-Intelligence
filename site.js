(function () {
  var root = document.documentElement, THEME = "km-theme", MODE = "km-mode", SESSION = "km-session";
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null || v === "") localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

  function resolve(m) { return m === "light" || m === "dark" ? m : (mq && mq.matches ? "light" : "dark"); }
  function applyMode(m) {
    m = m || "system";
    var r = resolve(m);
    root.setAttribute("data-mode", r);
    document.querySelectorAll(".md").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-m") === m)); });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", r === "light" ? "#FFFFFF" : "#111111");
  }
  function applyTheme(t) {
    if (t) root.setAttribute("data-theme", t); else root.removeAttribute("data-theme");
    document.querySelectorAll(".sw").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-t") === (t || ""))); });
  }

  applyMode(get(MODE));
  applyTheme(get(THEME));
  document.querySelectorAll(".md").forEach(function (b) {
    b.addEventListener("click", function () {
      var m = b.getAttribute("data-m");
      set(MODE, m === "system" ? null : m);
      applyMode(m);
    });
  });
  document.querySelectorAll(".sw").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-t");
      set(THEME, t || null);
      applyTheme(t);
    });
  });
  if (mq && mq.addEventListener) mq.addEventListener("change", function () { if (!get(MODE)) applyMode("system"); });

  var brand = document.querySelector("a.brand");
  var base = ((brand && brand.getAttribute("href")) || "index.html").replace(/index\.html.*$/, "");
  var topSignin = document.querySelector(".top-signin");
  if (!topSignin && brand) {
    topSignin = document.createElement("a");
    topSignin.className = "top-signin";
    topSignin.setAttribute("aria-label", "Sign in");
    brand.insertAdjacentElement("afterend", topSignin);
  }
  function session() { try { return JSON.parse(get(SESSION) || "null"); } catch (e) { return null; } }
  function label(s) { return s.role === "admin" ? "League admin" : s.role === "manager" ? "Manager" + (s.clubName ? ", " + s.clubName : "") : "Fan"; }
  function account() {
    var s = session(), a = document.querySelector(".acct"), e = document.querySelector(".acct-edit");
    if (a) { a.setAttribute("href", base + "signin.html"); a.textContent = s ? "Signed in: " + label(s) : "Sign in"; }
    if (topSignin) { topSignin.setAttribute("href", base + "signin.html"); topSignin.textContent = s ? "Signed in" : "Sign in"; }
    var d = null; try { d = JSON.parse(get("km-demo") || "null"); } catch (x) {}
    var ad = document.querySelector(".acct-admin");
    if (ad) { ad.hidden = !d; ad.setAttribute("href", base + "demo.html"); }
    if (e) { e.hidden = !(s && (s.role === "manager" || s.role === "admin")); e.setAttribute("href", base + "edit.html"); }
  }
  account();
  window.KM = { account: account };

  document.querySelectorAll(".menu").forEach(function (m) {
    function closeAll() { m.removeAttribute("open"); m.querySelectorAll("details.start").forEach(function (d) { d.removeAttribute("open"); }); }
    m.querySelectorAll("nav a").forEach(function (a) { a.addEventListener("click", closeAll); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeAll(); });
  });
})();
