/* Home screen: the black "before the light" page. Three translucent sheets (back / middle / front) and three words,
   one per sheet: Enter (back sheet -> the mountain picker), Object (middle sheet) and Concept (front sheet).
   Pressing Object or Concept lifts that sheet up the screen and opens an explanation panel on it; the panel
   content is empty for now (fill #home-panel-object / #home-panel-concept in index.html).
   The sheets are the curves drawn in Figma (frames Home / Concept / Object, 1920x1080). A state is just
   the control points of the three curves; moving between states tweens the numbers, so the sheets glide.
   Tokens and strings live in css/home.css and index.html. */
(function (SL) {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var BOTTOM = 1250;                      // the sheets run down past the bottom edge of the 1920x1080 frame
  var X0 = -40, X1 = 1960;                // and a little past both sides
  var MORPH_MS = 1200;
  var EASE = [0.22, 0.61, 0.36, 1];       // --ease-wake

  // Control points per sheet and state: [x0,y0, (c1x,c1y,c2x,c2y,px,py) per curve piece], from the Figma frames.
  var SHEETS = {"back":{"home":[-40.0,176.01,300.0,116.01,520.0,66.01,760.0,86.01,1040.0,111.01,1300.0,176.01,1960.0,166.01],"object":[-40.0,-68.24,300.0,-143.9,520.0,-206.96,760.0,-181.74,1040.0,-150.21,1300.0,-68.24,1960.0,-80.85],"concept":[-40.0,-682.94,300.0,-796.29,520.0,-890.75,760.0,-852.96,1040.0,-805.74,1300.0,-682.94,1960.0,-701.83]},"mid":{"home":[-40.0,540.14,400.0,520.14,900.0,490.14,1320.0,460.14,1600.0,440.14,1780.0,480.14,1960.0,510.14],"object":[-40.0,176.39,400.0,156.39,900.0,126.39,1320.0,96.39,1600.0,76.39,1780.0,116.39,1960.0,146.39],"concept":[-40.0,110.6,400.0,72.82,900.0,16.14,1320.0,-40.53,1600.0,-78.32,1780.0,-2.75,1960.0,53.93]},"front":{"home":[-40.0,813.7,250.0,793.7,520.0,758.7,760.0,768.7,1000.0,778.7,1180.0,838.7,1420.0,828.7,1640.0,819.7,1760.0,758.7,1960.0,778.7],"object":[-40.0,1006.59,250.0,986.59,520.0,951.59,760.0,961.59,1000.0,971.59,1180.0,1031.59,1420.0,1021.59,1640.0,1012.59,1760.0,951.59,1960.0,971.59],"concept":[-40.0,168.8,250.0,148.8,520.0,113.8,760.0,123.8,1000.0,133.8,1180.0,193.8,1420.0,183.8,1640.0,174.8,1760.0,113.8,1960.0,133.8]}};
  var ORDER = ["back", "mid", "front"];
  // which word belongs to which sheet, and which state pressing it leads to
  var TARGET = { back: "enter", mid: "object", front: "concept" };

  function bezierEase(x1, y1, x2, y2) {
    function cx(t) { return 3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t; }
    function cy(t) { return 3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t; }
    return function (x) {
      var lo = 0, hi = 1, t = x;
      for (var i = 0; i < 24; i++) { t = (lo + hi) / 2; if (cx(t) < x) lo = t; else hi = t; }
      return cy(t);
    };
  }
  var ease = bezierEase(EASE[0], EASE[1], EASE[2], EASE[3]);

  function topPath(a) {                   // the open top edge
    var d = "M" + a[0] + "," + a[1];
    for (var i = 2; i < a.length; i += 6) {
      d += " C" + a[i].toFixed(1) + "," + a[i + 1].toFixed(1) + " " + a[i + 2].toFixed(1) + "," + a[i + 3].toFixed(1) + " " + a[i + 4].toFixed(1) + "," + a[i + 5].toFixed(1);
    }
    return d;
  }
  function bodyPath(a) { return topPath(a) + " L" + X1 + "," + BOTTOM + " L" + X0 + "," + BOTTOM + " Z"; }

  /* root: #home. opts: { active, isReduced, onEnter }
     Returns { state(), open(name), close(), leave(), show() } */
  SL.initHome = function (root, opts) {
    opts = opts || {};
    var isReduced = opts.isReduced || function () { return false; };
    var state = "home";                   // "home" | "object" | "concept"
    var cur = {}, tr = null, raf = 0, left = false;
    var paths = {}, edge = null;
    var sheetsBox = root.querySelector(".home__sheets");
    var scroller = root.querySelector(".home__scroller");

    ORDER.forEach(function (k) { cur[k] = SHEETS[k].home.slice(); });

    /* ----- build the sheets (own <svg> each, so every sheet is blurred on its own layer) ----- */
    function svgEl(cls) {
      var s = document.createElementNS(SVG_NS, "svg");
      s.setAttribute("class", cls);
      s.setAttribute("viewBox", "0 0 1920 1080");
      s.setAttribute("preserveAspectRatio", "xMidYMid slice");
      s.setAttribute("aria-hidden", "true");
      s.setAttribute("focusable", "false");
      return s;
    }
    ORDER.forEach(function (k) {
      var s = svgEl("home__sheet home__sheet--" + k), p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("data-sheet", k);
      s.appendChild(p); sheetsBox.appendChild(s); paths[k] = p;
      p.addEventListener("click", function () { press(k); });
      // a sheet and its word light up together: on hover (mouse) and while pressed (touch)
      p.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") hot(k); });
      p.addEventListener("pointerleave", function () { hot(""); });
      p.addEventListener("pointerdown", function () { hot(k); });
      p.addEventListener("pointerup", function () { hot(""); });
      p.addEventListener("pointercancel", function () { hot(""); });
    });
    function hot(k) { if (k && state !== "home") k = ""; if (root.getAttribute("data-hot") !== k) root.setAttribute("data-hot", k); }
    var es = svgEl("home__edge"), ep = document.createElementNS(SVG_NS, "path");   // hairline along the front sheet (Home frame only)
    es.appendChild(ep); sheetsBox.appendChild(es); edge = ep;

    function draw() {
      ORDER.forEach(function (k) { paths[k].setAttribute("d", bodyPath(cur[k])); });
      edge.setAttribute("d", topPath(cur.front));
    }
    draw();

    /* ----- moving between states ----- */
    function frame(now) {
      raf = 0;
      if (!tr) return;
      if (tr.t0 === null) tr.t0 = now;
      var p = Math.min(1, (now - tr.t0) / tr.dur), e = ease(p);
      ORDER.forEach(function (k) {
        var a = tr.from[k], b = tr.to[k], o = cur[k];
        for (var i = 0; i < a.length; i++) o[i] = a[i] + (b[i] - a[i]) * e;
      });
      draw();
      if (p >= 1) tr = null; else raf = requestAnimationFrame(frame);
    }
    function moveTo(name, instant) {
      var from = {}, to = {};
      ORDER.forEach(function (k) { from[k] = cur[k].slice(); to[k] = SHEETS[k][name]; });
      if (instant || isReduced()) {
        ORDER.forEach(function (k) { cur[k] = to[k].slice(); }); tr = null; draw(); return;
      }
      tr = { from: from, to: to, t0: null, dur: MORPH_MS };
      if (!raf) raf = requestAnimationFrame(frame);
    }

    var obj = SL.initObject ? SL.initObject(root.querySelector(".object")) : null;   // the Object pages (js/object.js)

    var lastWord = null;
    function setState(name, instant) {
      state = name;
      root.setAttribute("data-hot", "");
      root.setAttribute("data-state", name);
      moveTo(name, instant);
      root.querySelectorAll("[data-panel], [data-more]").forEach(function (panel) {   // the panels and the design system below Concept
        var on = (panel.getAttribute("data-panel") || panel.getAttribute("data-more")) === name;
        panel.setAttribute("aria-hidden", on ? "false" : "true");
        if (on) panel.removeAttribute("inert"); else panel.setAttribute("inert", "");
      });
      var closeBtn = root.querySelector(".home__close");
      if (name === "home") closeBtn.setAttribute("inert", ""); else closeBtn.removeAttribute("inert");
      var words = root.querySelector(".home__words");
      if (name === "home") words.removeAttribute("inert"); else words.setAttribute("inert", "");
    }

    function open(name) {
      if (left || (name !== "object" && name !== "concept")) return;
      lastWord = root.querySelector("[data-word='" + name + "']");
      if (name === "object" && obj) obj.reset();                  // always from 01
      setState(name);
      var closeBtn = root.querySelector(".home__close");
      setTimeout(function () { closeBtn.focus({ preventScroll: true }); }, 50);
    }
    function close() {
      if (state === "home") return;
      var back = function () {
        setState("home");
        if (lastWord) lastWord.focus({ preventScroll: true });
        if (scroller) setTimeout(function () { if (state === "home") scroller.scrollTop = 0; }, MORPH_MS);
      };
      if (scroller && scroller.scrollTop > 8 && !isReduced()) {   // scrolled down in Concept: glide back up first, then the sheets settle
        scroller.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(back, 450);
      } else back();
    }

    // Enter: the black fades to white (the picker is underneath) over FADE_MS, the same time the lamp takes to come on.
    var FADE_MS = 1200, leaveTimer = 0;
    function leave() {
      if (left) return;
      left = true;
      root.classList.add("is-leaving");
      var done = function () { root.hidden = true; root.setAttribute("inert", ""); };
      clearTimeout(leaveTimer);
      if (isReduced()) done(); else leaveTimer = setTimeout(done, FADE_MS + 50);
      if (opts.onEnter) opts.onEnter();
    }
    // Back to Home: the black fades in over the page.
    function show() {
      if (!left) return;
      clearTimeout(leaveTimer);
      left = false; root.hidden = false; root.removeAttribute("inert");
      setState("home", true);
      if (scroller) scroller.scrollTop = 0;
      void root.offsetWidth;                                   // the element was display:none: start the fade from its hidden look
      root.classList.remove("is-leaving");
      setTimeout(function () { var w = root.querySelector("[data-word='enter']"); if (w && !left) w.focus({ preventScroll: true }); }, 100);
    }

    function press(sheet) {
      if (state !== "home") return;
      var t = TARGET[sheet];
      if (t === "enter") leave(); else open(t);
    }

    root.querySelectorAll("[data-word]").forEach(function (b) {
      var sheet = b.getAttribute("data-word") === "enter" ? "back" : b.getAttribute("data-word") === "object" ? "mid" : "front";
      b.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") hot(sheet); });
      b.addEventListener("pointerleave", function () { hot(""); });
      b.addEventListener("click", function () { var w = b.getAttribute("data-word"); if (w === "enter") leave(); else open(w); });
    });
    root.querySelectorAll("[data-home-close]").forEach(function (b) { b.addEventListener("click", close); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state !== "home" && !left) { e.preventDefault(); close(); }
    });

    /* ----- the design system: mountain colours come from assets/mountains.json ----- */
    function renderMountains() {
      var box = root.querySelector("#ds-mountains");
      if (!box || !SL.data || !SL.data.ready) return;
      SL.data.ready.then(function (d) {
        box.textContent = "";
        d.mountains.forEach(function (m) {
          var c = m.color; if (!c) return;
          var el = document.createElement("div"); el.className = "ds-mtn";
          el.innerHTML =
            '<div class="ds-mtn__chips"><span style="background:' + c.bg + '"></span><span style="background:' + c.tone + '"></span><span style="background:' + c.line + '"></span>' +
            '<span class="ds-mtn__lamp" style="background:rgb(' + c.light.join(",") + ')"></span></div>' +
            '<p class="ds-name"></p><p class="ds-val"></p><p class="ds-val"></p>';
          var t = el.querySelectorAll("p");
          t[0].textContent = m.nameEn;
          t[1].textContent = (c.bg + " · " + c.tone + " · " + c.line).toUpperCase();
          t[2].textContent = "Lamp " + c.light.join(", ");
          box.appendChild(el);
        });
      });
    }
    renderMountains();

    setState("home", true);
    if (opts.active === false) { left = true; root.hidden = true; root.setAttribute("inert", ""); }

    return { object: obj, state: function () { return state; }, open: open, close: close, leave: leave, show: show, isShown: function () { return !left; } };
  };
})(window.SL = window.SL || {});
