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

    // swipe (touch / pen): the pages follow the finger; past a fifth of the width (or a quick flick) they turn, else they spring back.
    // touch-action: pan-y (CSS) leaves sideways moves to us, so they never turn into a scroll.
    var drag = null;
    function width() { return panel.clientWidth || 1; }
    track.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse") return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dir: null, dx: 0 };
    });
    track.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.dir) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        drag.dir = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (drag.dir === "x") { try { track.setPointerCapture(e.pointerId); } catch (err) { /* fine */ } track.classList.add("is-drag"); }
      }
      if (drag.dir !== "x") return;
      if ((idx === 0 && dx > 0) || (idx === N - 1 && dx < 0)) dx *= 0.3;      // nothing beyond the ends: a soft resistance
      drag.dx = dx;
      track.style.transform = "translate3d(calc(" + (-idx * 100) + "% + " + dx + "px),0,0)";
    });
    function release(e, cancelled) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var d = drag; drag = null;
      if (d.dir !== "x") return;
      track.classList.remove("is-drag");
      var dx = d.dx, quick = e && (e.timeStamp - d.t) < 300 && Math.abs(dx) > 30;
      if (!cancelled && (Math.abs(dx) > width() * 0.2 || quick)) go(idx + (dx < 0 ? 1 : -1)); else render();
    }
    track.addEventListener("pointerup", function (e) { release(e, false); });
    track.addEventListener("pointercancel", function (e) { release(e, true); });

    render(true);
    return { go: go, reset: function () { go(0, true); pages.forEach(function (pg) { pg.scrollTop = 0; }); }, index: function () { return idx; } };
  };
})(window.SL = window.SL || {});
