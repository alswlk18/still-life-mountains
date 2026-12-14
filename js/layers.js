/* Panel Layers: three translucent layers across the full screen.
   The curves are the ones drawn in Figma (frame 1920x1080), written as [x share of the width,
   y share of the height]. They are smoothed with smooth() (Catmull-Rom to cubic Béziers) and
   yAt(), taken unchanged from design-system/script.js.
   Back and middle: the Figma curves are the default (select screen). Once a mountain is chosen the
   back layer is its outline and the middle layer is a ridge derived from it (ridges.js); switching
   interpolates the y of 64 samples over ~1200 ms. The front layer's top edge is the live ridge: it
   rests on its Figma curve and the lamp's brightness lifts it. The newest value sits at the right
   edge and the line flows left. */
(function (SL) {
  "use strict";

  var root = document.documentElement;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var KEYS = ["back", "mid", "front"];

  /* ---------- helpers ---------- */

  function cssRaw(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
  function num(name, fallback) {
    var n = parseFloat(cssRaw(name));
    return isNaN(n) ? fallback : n;
  }
  function el(name, attrs) {
    var n = document.createElementNS(SVG_NS, name);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  /* ---------- layer shapes (from Figma) ---------- */
  var SHAPE = {
    back:  [[-0.0208, 0.163], [0.0428, 0.1427], [0.1014, 0.1239], [0.1559, 0.1073], [0.2071, 0.0936], [0.2558, 0.0833], [0.3029, 0.0771], [0.3493, 0.0757], [0.3959, 0.0797], [0.4505, 0.0899], [0.5067, 0.1023], [0.5671, 0.1157], [0.6341, 0.1289], [0.7105, 0.1405], [0.7987, 0.1493], [0.9013, 0.1542], [1.0209, 0.1537]],
    mid:   [[-0.0208, 0.5002], [0.0665, 0.4928], [0.1558, 0.4847], [0.2464, 0.4759], [0.3373, 0.4666], [0.4277, 0.4569], [0.5168, 0.4468], [0.6037, 0.4365], [0.6875, 0.4261], [0.7399, 0.4216], [0.788, 0.4216], [0.8324, 0.4253], [0.8737, 0.4319], [0.9127, 0.4407], [0.9497, 0.4508], [0.9856, 0.4617], [1.0209, 0.4724]],
    front: [[-0.0208, 0.7534], [0.0353, 0.7459], [0.0904, 0.7378], [0.1445, 0.7296], [0.1973, 0.7221], [0.2489, 0.716], [0.2993, 0.7117], [0.3483, 0.7101], [0.3959, 0.7117], [0.4414, 0.7172], [0.4847, 0.7256], [0.5266, 0.7358], [0.5677, 0.7465], [0.6089, 0.7562], [0.6507, 0.7638], [0.6941, 0.7679], [0.7396, 0.7673], [0.7803, 0.7621], [0.8173, 0.7539], [0.8515, 0.7441], [0.8841, 0.7341], [0.9163, 0.7253], [0.9491, 0.7192], [0.9836, 0.7173], [1.0209, 0.721]]
  };
  // The ridges overshoot the screen a little on both sides; extend them flat so blur never shows an edge.
  KEYS.forEach(function (k) {
    var a = SHAPE[k], first = a[0], last = a[a.length - 1];
    a.unshift([-0.1, first[1]]);
    a.push([1.1, last[1]]);
  });
  // Resting height of each layer: the mean of its curve. Damping squeezes the curve toward it.
  var LEVEL = {};
  KEYS.forEach(function (k) {
    var a = SHAPE[k]; LEVEL[k] = a.reduce(function (s, p) { return s + p[1]; }, 0) / a.length;
  });

  // Narrow screens flatten the ridges so they do not get steeper as the width shrinks.
  function damp(w) {
    var d = Math.pow(w / num("--desktop-w", 1440), num("--ridge-damp-exp", 0.6));
    return Math.min(1, Math.max(num("--ridge-damp-min", 0.4), d));
  }

  /* ---------- smooth curve: Catmull-Rom converted to cubic Béziers ---------- */

  function smooth(pts) {
    var ys = pts.map(function (p) { return p[1]; });
    var yMin = Math.min.apply(null, ys), yMax = Math.max.apply(null, ys);
    function clamp(y) { return Math.max(yMin, Math.min(yMax, y)); }
    var segs = [], d = "M" + pts[0][0].toFixed(2) + "," + pts[0][1].toFixed(2);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      var c1 = [p1[0] + (p2[0] - p0[0]) / 6, clamp(p1[1] + (p2[1] - p0[1]) / 6)];
      var c2 = [p2[0] - (p3[0] - p1[0]) / 6, clamp(p2[1] - (p3[1] - p1[1]) / 6)];
      segs.push([p1, c1, c2, p2]);
      d += " C" + c1[0].toFixed(2) + "," + c1[1].toFixed(2) + " " + c2[0].toFixed(2) + "," + c2[1].toFixed(2) + " " + p2[0].toFixed(2) + "," + p2[1].toFixed(2);
    }
    return { d: d, segs: segs, first: pts[0], last: pts[pts.length - 1] };
  }

  function yAt(curve, x) {
    var segs = curve.segs;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (x >= s[0][0] && x <= s[3][0]) {
        var lo = 0, hi = 1, t = 0.5;
        for (var k = 0; k < 24; k++) {
          t = (lo + hi) / 2;
          var u = 1 - t;
          var bx = u * u * u * s[0][0] + 3 * u * u * t * s[1][0] + 3 * u * t * t * s[2][0] + t * t * t * s[3][0];
          if (bx < x) lo = t; else hi = t;
        }
        var v = 1 - t;
        return v * v * v * s[0][1] + 3 * v * v * t * s[1][1] + 3 * v * t * t * s[2][1] + t * t * t * s[3][1];
      }
    }
    return segs[0][0][1];
  }

  function bodyPath(curve, h, bleed) {
    return curve.d + " L" + curve.last[0].toFixed(2) + "," + (h + bleed) + " L" + curve.first[0].toFixed(2) + "," + (h + bleed) + " Z";
  }

  /* ---------- torn washi edge ----------
     The back and middle layers are torn paper: their top edge is the smooth curve plus a fixed,
     x-anchored deckle (three scales of value noise), and a pale fibre rim runs just along it.
     The noise depends only on x, so the edge keeps its shape while a mountain change slides the curve. */

  function hash(seed, i) {
    var h = Math.imul(i * 374761393 + seed * 668265263, 1274126177);
    h ^= h >>> 13; h = Math.imul(h, 1103515245); h ^= h >>> 16;
    return ((h >>> 0) % 10000) / 10000;
  }
  function vnoise(seed, x) {
    var i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f);
    var a = hash(seed, i), b = hash(seed, i + 1);
    return a + (b - a) * t;
  }
  var TEAR = false;                   // false: smooth, clean edges (the earlier translucent look). true: torn washi deckle
  function tear(seed, x) {
    if (!TEAR) return 0;
    return (vnoise(seed, x / 110) - 0.5) * 7 + (vnoise(seed + 1, x / 26) - 0.5) * 4 + (vnoise(seed + 2, x / 7) - 0.5) * 2.2;
  }
  // off: shifts the noise along x (the live ridge flows left, so its deckle flows with it).
  // Walks the curve's segments left to right once (x only grows), so a redraw costs O(points).
  function edge(curve, seed, dy, off) {
    off = off || 0;
    var segs = curve.segs, si = 0, parts = [], x0 = curve.first[0], x1 = curve.last[0];
    for (var x = x0; ; x += 4) {
      if (x > x1) x = x1;
      while (si < segs.length - 1 && x > segs[si][3][0]) si++;
      var s = segs[si], lo = 0, hi = 1, t = 0.5;
      for (var k = 0; k < 14; k++) {
        t = (lo + hi) / 2;
        var u = 1 - t;
        var bx = u * u * u * s[0][0] + 3 * u * u * t * s[1][0] + 3 * u * t * t * s[2][0] + t * t * t * s[3][0];
        if (bx < x) lo = t; else hi = t;
      }
      var v = 1 - t;
      var y = v * v * v * s[0][1] + 3 * v * v * t * s[1][1] + 3 * v * t * t * s[2][1] + t * t * t * s[3][1];
      parts.push(x.toFixed(1) + "," + (y + tear(seed, x + off) + dy).toFixed(1));
      if (x >= x1) break;
    }
    return "M" + parts.join("L");
  }
  var RIM = false;                    // the pale rim is hidden in CSS (.rim); skip its geometry. Set true (and show .rim) to bring it back.
  var SEED = { back: 11, mid: 47, front: 83 };

  /* ---------- mountain ridges ---------- */

  var NS = 64;                        // samples per ridge (= SL.ridges.N)
  var U0 = -0.1, U1 = 1.1;            // the ridges are drawn a little beyond both edges
  var BACK_BASE = 0.30, BACK_TOP = 0.0757;   // back baseline; Hallasan peak = the old back layer's highest point
  var MID_BASE = 0.46;                // mid baseline (its valleys sit here), share of the height
  var MID_GAP = 0.015;                // mid stays at least this share of the height above the front ridge at full brightness
  var EASE = [0.22, 0.61, 0.36, 1];   // --ease-wake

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

  /* ---------- init ---------- */

  // box: the .layers element. It holds the .creature-layer, which this puts between the back and middle layers.
  SL.initLayers = function (box, cfg, isReduced) {
    var W = 0, H = 0, dm = 1, bleed = 64;
    var front = null;                  // { body, ridge }
    var parts = {};                    // back / mid: { body, ridge }
    var rest = null;                   // resting height of the front ridge, one value per pixel column
    var buf = [], lastT = 0, started = false;
    var lastB = -1, flowOff = 0;
    var frozen = false, frozenAt = null;   // lifted (Who are you? open): the front line stops where it is
    var creatureEl = box.querySelector(".creature-layer");

    var mountain = null;               // chosen mountain, or null = the default Figma ridges
    var cur = null;                    // { back: [y px x NS], mid: [...] } as drawn now
    var tr = null;                     // running transition { from, to, t0 }
    var lastGuard = 0;

    // CSS values are read once per build, never per frame: reading them forces the browser to
    // recalculate styles, which is slow while the lamp is fading and styles keep changing.
    var recAmp = 0.22;

    function layerPts(key) {
      return SHAPE[key].map(function (p) {
        return [p[0] * W, H * (LEVEL[key] + (p[1] - LEVEL[key]) * dm)];
      });
    }

    var REST_PAD = 0.15;               // the table covers a little beyond both edges
    function restY(x) {
      var f = (x + REST_PAD * W);
      var i = Math.max(0, Math.min(rest.length - 2, Math.floor(f)));
      var t = Math.max(0, Math.min(1, f - i));
      return rest[i] + (rest[i + 1] - rest[i]) * t;
    }
    // lifted ridge height at column x for brightness v
    function ridgeY(x, v) { return restY(x) - H * recAmp * v * dm; }

    /* ----- targets: y (px) of the back and mid ridges at NS columns ----- */

    function colX(i) { return (U0 + (U1 - U0) * i / (NS - 1)) * W; }
    function toPts(arr) { return arr.map(function (y, i) { return [colX(i), y]; }); }

    function defaultTarget() {
      var out = {};
      ["back", "mid"].forEach(function (key) {
        var pts = layerPts(key), c = smooth(pts), a = [];
        for (var i = 0; i < NS; i++) a.push(yAt(c, Math.max(pts[0][0], Math.min(pts[pts.length - 1][0], colX(i)))));
        out[key] = a;
      });
      return out;
    }

    // Narrow screens show only the middle part of the outline, so it does not get steeper.
    function windowOf() { return Math.max(0.5, 1 - (1 - dm) * 0.75); }

    function mountainTarget(m) {
      var hs = SL.ridges.forMountain(m), wx = windowOf(), scale = (BACK_BASE - BACK_TOP) * dm;
      function at(a, u) {
        var f = Math.max(0, Math.min(1, 0.5 + (u - 0.5) * wx)) * (NS - 1);
        var j = Math.min(NS - 2, Math.floor(f)), t = f - j;
        return a[j] + (a[j + 1] - a[j]) * t;
      }
      var back = [], mid = [];
      for (var i = 0; i < NS; i++) {
        var u = U0 + (U1 - U0) * i / (NS - 1);
        back.push(H * (BACK_BASE - at(hs.back, u) * scale));
        mid.push(H * (MID_BASE - at(hs.mid, u) * scale));
      }
      // Layer order: at full brightness the front ridge must stay below the middle one at every x.
      // If it would not, the whole middle ridge is raised (the front ridge is never changed).
      var guard = 0;
      for (var k = 0; k < NS; k++) {
        var x = colX(k);
        guard = Math.max(guard, mid[k] - (ridgeY(Math.max(0, Math.min(W, x)), 1) - H * MID_GAP));
      }
      if (guard > 0) mid = mid.map(function (y) { return y - guard; });
      return { back: back, mid: mid, guard: guard / H };
    }

    function targetFor(m) { return m ? mountainTarget(m) : defaultTarget(); }

    /* ----- drawing the back / mid layers ----- */

    function drawPart(key, arr) {
      var curve = smooth(toPts(arr)), top = edge(curve, SEED[key], 0);
      var d = top + " L" + curve.last[0].toFixed(1) + "," + (H + bleed) + " L" + curve.first[0].toFixed(1) + "," + (H + bleed) + " Z";
      parts[key].body.setAttribute("d", d);
      if (RIM) parts[key].ridge.setAttribute("d", edge(curve, SEED[key] + 20, 2.5));   // the pale fibre rim, a little inside the edge
    }
    function drawBackMid(t) { drawPart("back", t.back); drawPart("mid", t.mid); }

    function lerpArr(a, b, p) { return a.map(function (v, i) { return v + (b[i] - v) * p; }); }

    function advanceTransition(now) {
      if (tr.t0 === null) tr.t0 = now;
      var p = Math.min(1, (now - tr.t0) / tr.dur);
      var e = ease(p);
      cur = { back: lerpArr(tr.from.back, tr.to.back, e), mid: lerpArr(tr.from.mid, tr.to.mid, e) };
      drawBackMid(cur);
      if (p >= 1) { cur = tr.to; tr = null; }
    }

    function build() {
      var w = box.clientWidth, h = box.clientHeight;
      if (!w || !h) return;
      W = w; H = h; dm = damp(w); bleed = Math.max(num("--layer-bleed", 64), h * 0.5);   // deep enough to stay filled when the sheets are lifted (Who are you?)
      recAmp = num("--record-amp", 0.22);
      box.querySelectorAll(":scope > svg").forEach(function (n) { n.remove(); });
      front = null; parts = {};

      var frontCurve = smooth(layerPts("front"));
      rest = [];
      var fp = layerPts("front");
      for (var x = -REST_PAD * w; x <= (1 + REST_PAD) * w + 1; x++) rest.push(yAt(frontCurve, Math.max(fp[0][0], Math.min(fp[fp.length - 1][0], x))));

      tr = null;
      cur = targetFor(mountain);
      lastGuard = cur.guard || 0;

      function svgOf(cls) { return el("svg", { "class": "layer " + cls, viewBox: "0 0 " + w + " " + h, "aria-hidden": "true", focusable: "false" }); }

      if (creatureEl) box.appendChild(creatureEl);                        // creatures sit behind all three sheets (as in the Figma frames)
      ["back", "mid"].forEach(function (key) {
        var svg = svgOf("layer--" + key);
        var tdefs = el("defs"), grad = el("linearGradient", { id: "tone-" + key, x1: 0, y1: 0, x2: 0, y2: 1 });
        grad.appendChild(el("stop", { "class": "tone-top", offset: 0 }));
        grad.appendChild(el("stop", { "class": "tone-bottom", offset: 1 }));
        tdefs.appendChild(grad); svg.appendChild(tdefs);
        var body = el("path", { "class": "body", d: "" });
        var ridge = el("path", { "class": "rim", d: "" });                 // pale torn-fibre rim along the edge
        svg.appendChild(body); svg.appendChild(ridge);
        box.appendChild(svg);
        parts[key] = { body: body, ridge: ridge };
      });

      var fsvg = svgOf("layer--front");
      var fcurve = frontCurve;
      var fbody = el("path", { "class": "body", d: bodyPath(fcurve, h, bleed) });
      var fridge = el("path", { "class": "ridge", d: "" });               // hairline along the front sheet's top edge (only the front sheet has one)
      fsvg.appendChild(fbody); fsvg.appendChild(fridge);
      box.appendChild(fsvg);
      front = { body: fbody, ridge: fridge };

      drawBackMid(cur);
      lastB = -1;
    }

    function setFront(pts) {
      var curve = smooth(pts);
      var top = edge(curve, SEED.front, 0, flowOff);
      var d = top + " L" + curve.last[0].toFixed(1) + "," + (H + bleed) + " L" + curve.first[0].toFixed(1) + "," + (H + bleed) + " Z";
      front.body.setAttribute("d", d);
      front.ridge.setAttribute("d", top);                                                     // the hairline along the front sheet's top edge (open path, not closed)
    }

    // Reduced motion: no flow. A still ridge that rises with the brightness.
    function drawStill(b) {
      var pts = [], n = 24;
      for (var i = 0; i <= n; i++) { var x = (i / n) * W; pts.push([x, ridgeY(x, b)]); }
      pts.unshift([-0.1 * W, pts[0][1]]); pts.push([1.1 * W, pts[pts.length - 1][1]]);
      setFront(pts);
    }

    /* The ridge is drawn from one continuous signal so it never jumps:
       1. Every frame the brightness goes through a soft low-pass (two chained exponential
          filters), so hills come out round. It runs on real elapsed time, not on samples.
       2. The filter output is recorded on a fixed time grid. A recorded value never changes later.
       3. The right edge is the filter output right now, so the head moves every frame. */
    var f1 = 0, f2 = 0, prevNow = 0, prevOut = 0;

    function drawFlow(now, b) {
      var win = cfg.RIDGE_WINDOW_SEC * 1000, step = cfg.RIDGE_SAMPLE_MS;
      if (!started) {                  // the past before the page opened is a flat plain
        started = true; lastT = now; f1 = f2 = prevOut = b; prevNow = now;
        for (var k = Math.ceil(win / step) + 3; k >= 0; k--) buf.push({ t: now - k * step, v: b });
      }
      var dt = Math.min(now - prevNow, 1000);
      if (dt > 0) {
        var a = 1 - Math.exp(-dt / (cfg.RIDGE_SOFTEN_SEC * 1000));
        f1 += (b - f1) * a;
        f2 += (f1 - f2) * a;
      }
      if (now - lastT > win) lastT = now - step;           // back from a hidden tab
      while (lastT + step <= now) {                          // record grid points passed this frame
        lastT += step;
        var u = dt > 0 ? Math.max(0, Math.min(1, (lastT - (now - dt)) / dt)) : 1;
        buf.push({ t: lastT, v: prevOut + (f2 - prevOut) * u });
      }
      prevNow = now; prevOut = f2;
      while (buf.length > 2 && buf[1].t < now - win - 2 * step) buf.shift();

      var pts = [];
      for (var i = 0; i < buf.length; i++) {
        var x = (1 - (now - buf[i].t) / win) * W;
        if (x >= W - 0.5) continue;
        pts.push([x, ridgeY(x, buf[i].v)]);
      }
      var yNow = ridgeY(W, f2);
      if (pts.length && pts[0][0] > -0.1 * W) pts.unshift([-0.1 * W, ridgeY(-0.1 * W, 0)]);
      // beyond the right edge the line simply continues at the slope it has there (no kink at the edge)
      var prev = pts[pts.length - 1], slope = prev ? (yNow - prev[1]) / Math.max(1, W - prev[0]) : 0;
      pts.push([W, yNow], [1.1 * W, yNow + slope * 0.1 * W]);
      setFront(pts);
    }

    build();
    if ("ResizeObserver" in window) new ResizeObserver(build).observe(box);
    else window.addEventListener("resize", build);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(build);

    return {
      // call once per animation frame
      frame: function (now, b) {
        if (!front) return;
        flowOff = isReduced() ? 0 : now * W / (cfg.RIDGE_WINDOW_SEC * 1000);   // deckle moves with the flowing line
        if (tr) advanceTransition(now);
        if (frozen) { if (frozenAt === null) frozenAt = now; return; }
        if (frozenAt !== null) {                                 // back from the lift: the line starts again from a flat plain
          frozenAt = null; started = false; buf = []; lastB = -1;
        }
        if (isReduced()) {
          if (b !== lastB) { drawStill(b); lastB = b; }
        } else {
          drawFlow(now, b); lastB = b;
        }
      },
      // on: the three sheets rise (the CSS moves them, see [data-lift]), the front sheet takes its plain resting shape and its line is hidden; off: back down, the line flows on
      setLift: function (on) {
        frozen = !!on;
        if (frozen && front) { var n = 24, pts = []; for (var i = 0; i <= n; i++) { var x = (i / n) * W; pts.push([x, ridgeY(x, 0)]); } pts.unshift([-0.1 * W, pts[0][1]]); pts.push([1.1 * W, pts[pts.length - 1][1]]); setFront(pts); }   // the front sheet shows its plain shape
        if (frozen) box.setAttribute("data-lift", "1"); else box.removeAttribute("data-lift");
      },
      // m: a mountain from mountains.json, or null for the default ridges. Back and mid change over ~1200 ms.
      setMountain: function (m, instant) {
        mountain = m || null;
        if (!front) return;
        var to = targetFor(mountain);
        lastGuard = to.guard || 0;
        if (instant || isReduced() || !cur) { tr = null; cur = to; drawBackMid(cur); return; }
        tr = { from: cur, to: to, t0: null, dur: 1200 };
      },
      // Checks for tests: the smallest vertical gap (px) between the middle ridge and the front ridge at
      // full brightness over all x (positive = the front ridge is below the middle one), and the guard lift.
      checkOrder: function (m) {
        var t = targetFor(m), mc = smooth(toPts(t.mid)), min = Infinity;
        for (var x = 0; x <= W; x += 2) {
          var xm = Math.max(colX(0), Math.min(colX(NS - 1), x));
          min = Math.min(min, ridgeY(x, 1) - yAt(mc, xm));
        }
        return { gapPx: min, guardShare: t.guard || 0, W: W, H: H };
      },
      // Steepest slope (degrees) of the back and middle ridges as drawn at this size.
      steepness: function (m) {
        var t = targetFor(m), out = {};
        ["back", "mid"].forEach(function (key) {
          var c = smooth(toPts(t[key])), prevY = null, max = 0;
          for (var x = 0; x <= W; x += 4) {
            var y = yAt(c, x);
            if (prevY !== null) max = Math.max(max, Math.abs(Math.atan2(y - prevY, 4)) * 180 / Math.PI);
            prevY = y;
          }
          out[key] = max;
        });
        return out;
      },
      ridgeOf: function () { return cur; }
    };
  };

  SL.smooth = smooth;
  SL.yAt = yAt;
})(window.SL = window.SL || {});
