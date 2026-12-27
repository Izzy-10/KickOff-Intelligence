(function () {
  if (document.getElementById("kmz-menu")) return;
  var script = document.currentScript;
  var base = (script && script.getAttribute("data-base")) || "../";

  var css =
    "#kmz-menu{position:fixed;top:calc(env(safe-area-inset-top,0px) + 10px);right:10px;z-index:2147483000;font:500 15px/1.4 system-ui,-apple-system,sans-serif}" +
    "#kmz-menu summary{list-style:none;cursor:pointer;background:#111;color:#fff;border:1px solid #FFB81C;border-radius:8px;padding:9px 14px}" +
    "#kmz-menu summary::-webkit-details-marker{display:none}" +
    "#kmz-menu nav{position:absolute;right:0;top:calc(100% + 8px);min-width:250px;background:#151515;border:1px solid #303030;border-radius:12px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.35)}" +
    "#kmz-menu nav a{display:block;padding:12px;border-radius:8px;color:#fff;text-decoration:none}" +
    "#kmz-menu nav a:hover{background:#303030}" +
    "#kmz-menu nav a[aria-current=page]{color:#FFB81C}" +
    "#kmz-menu summary:focus-visible,#kmz-menu nav a:focus-visible{outline:2px solid #FFB81C;outline-offset:2px}";

  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  var links = [
    ["Home", base + "index.html", false],
    ["Demo league", base + "league.html", false],
    ["KickOff Intelligence (AI predictor)", "index.html", true],
    ["Fan leaderboard", base + "league.html#leaderboard", false],
    ["How it works", base + "index.html#how", false],
    ["Join the pilot", base + "index.html#join", false],
    ["Privacy", base + "privacy.html", false]
  ];

  var menu = document.createElement("details");
  menu.id = "kmz-menu";
  var html = '<summary aria-label="Open menu">Menu</summary><nav aria-label="KickOff Mzansi">';
  links.forEach(function (l) {
    html += '<a href="' + l[1] + '"' + (l[2] ? ' aria-current="page"' : "") + ">" + l[0] + "</a>";
  });
  menu.innerHTML = html + "</nav>";
  document.body.appendChild(menu);

  menu.querySelectorAll("a").forEach(function (a) {
    a.addEventListener("click", function () { menu.removeAttribute("open"); });
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") menu.removeAttribute("open"); });
  document.addEventListener("click", function (e) { if (!menu.contains(e.target)) menu.removeAttribute("open"); });
})();
