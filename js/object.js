/* Object panel: three pages side by side (01 Shape, 02 Wire, 03 Light).
   The pages slide sideways. The tabs at the top jump to a page, the arrows at the sides go one page on,
   and on a touch screen a swipe does the same. Opening the panel always starts at 01.
   Markup: index.html (.object), look: css/home.css. Esc / Close are handled by js/home.js. */
(function (SL) {
  "use strict";

  SL.initObject = function (panel) {
    if (!panel) return null;
    var track = panel.querySelector(".obj__track");
    var pages = [].slice.call(panel.querySelectorAll(".obj__page"));
    var tabs = [].slice.call(panel.querySelectorAll(".obj__tab"));
    var prev = panel.querySelector(".obj__arrow--prev");
    var next = panel.querySelector(".obj__arrow--next");
    var N = pages.length, idx = 0;

    function render(instant) {
      if (instant) track.classList.add("is-instant");
      track.style.transform = "translate3d(" + (-idx * 100) + "%,0,0)";
      if (instant) { void track.offsetWidth; track.classList.remove("is-instant"); }
      pages.forEach(function (pg, i) {
        var on = i === idx;
        pg.setAttribute("aria-hidden", on ? "false" : "true");
        if (on) pg.removeAttribute("inert"); else pg.setAttribute("inert", "");
      });
      tabs.forEach(function (t, i) {
        var on = i === idx;
        t.classList.toggle("is-on", on);
        if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
      });
      [[prev, idx === 0], [next, idx === N - 1]].forEach(function (a) {   // no arrow where there is no page to go to
        a[0].classList.toggle("is-off", a[1]);
        if (a[1]) a[0].setAttribute("inert", ""); else a[0].removeAttribute("inert");
      });
    }
    function go(i, instant) {
      i = Math.max(0, Math.min(N - 1, i));
      if (i === idx && !instant) return;
      idx = i; render(instant);
    }

    tabs.forEach(function (t, i) { t.addEventListener("click", function () { go(i); }); });
    prev.addEventListener("click", function () { go(idx - 1); });
    next.addEventListener("click", function () { go(idx + 1); });

    // swipe (touch / pen): a mostly horizontal move of 50 px or more
    var sx = 0, sy = 0, tracking = false;
    track.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse") return;
      tracking = true; sx = e.clientX; sy = e.clientY;
    });
    track.addEventListener("pointerup", function (e) {
      if (!tracking) return;
      tracking = false;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(idx + (dx < 0 ? 1 : -1));
    });
    track.addEventListener("pointercancel", function () { tracking = false; });

    render(true);
    return { go: go, reset: function () { go(0, true); pages.forEach(function (pg) { pg.scrollTop = 0; }); }, index: function () { return idx; } };
  };
})(window.SL = window.SL || {});
