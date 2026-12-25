(function () {
  var KEY = "km-theme", root = document.documentElement;
  var swatches = document.querySelectorAll(".sw");

  function apply(t) {
    if (t) root.setAttribute("data-theme", t); else root.removeAttribute("data-theme");
    swatches.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-t") === (t || ""))); });
  }

  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  apply(saved);

  swatches.forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-t");
      apply(t);
      try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch (e) {}
    });
  });

  document.querySelectorAll(".menu").forEach(function (m) {
    m.querySelectorAll("nav > a").forEach(function (a) {
      a.addEventListener("click", function () { m.removeAttribute("open"); });
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") m.removeAttribute("open"); });
  });
})();
