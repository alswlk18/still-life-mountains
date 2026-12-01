/* Ridge maths (no DOM). An outline path (290x130, y grows downward, baseline y=130) becomes N samples
   of height above the baseline, scaled by the mountain's `height` ratio so that
   (peak height) = height x REF. Heights are in 0..1 of REF (the Hallasan peak = 1).
   The middle ridge is derived from the back one: mirrored or shifted so its peaks do not sit on the
   back peaks, lowered to ~65 %, and softened. */
(function (SL) {
  "use strict";

  var N = 64;                 // samples per ridge: same count for every mountain, so y can be interpolated
  var MID_RATIO = 0.65;       // mid height = this share of the back height
  var VB_H = 130;

  /* ---- outline path -> y(x) ---- */

  function parse(d) {
    var tok = d.match(/[MLCZ]|-?\d*\.?\d+/g), i = 0, cur = [0, 0], segs = [];
    while (i < tok.length) {
      var c = tok[i++];
      if (c === "M") { cur = [+tok[i++], +tok[i++]]; }
      else if (c === "L") { var p = [+tok[i++], +tok[i++]]; segs.push([cur, cur, p, p]); cur = p; }
      else if (c === "C") {
        var c1 = [+tok[i++], +tok[i++]], c2 = [+tok[i++], +tok[i++]], e = [+tok[i++], +tok[i++]];
        segs.push([cur, c1, c2, e]); cur = e;
      }
    }
    return segs;
  }

  function bez(s, t) {
    var u = 1 - t;
    return [
      u * u * u * s[0][0] + 3 * u * u * t * s[1][0] + 3 * u * t * t * s[2][0] + t * t * t * s[3][0],
      u * u * u * s[0][1] + 3 * u * u * t * s[1][1] + 3 * u * t * t * s[2][1] + t * t * t * s[3][1]
    ];
  }

  // y of the outline at x. Vertical segments (the frame sides) are ignored.
  function outlineY(segs, x) {
    var best = null;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      var x0 = Math.min(s[0][0], s[3][0]), x1 = Math.max(s[0][0], s[3][0]);
      if (x1 - x0 < 1e-6 || x < x0 - 1e-9 || x > x1 + 1e-9) continue;
      var lo = 0, hi = 1, t = 0.5;
      for (var k = 0; k < 30; k++) { t = (lo + hi) / 2; if (bez(s, t)[0] < x) lo = t; else hi = t; }
      var y = bez(s, t)[1];
      if (s[3][1] >= VB_H - 1e-6 && s[0][1] >= VB_H - 1e-6) continue;       // the baseline itself
      if (best === null || y < best) best = y;
    }
    return best === null ? VB_H : best;
  }

  /* ---- height arrays ---- */

  // The reference: the Hallasan peak. Every mountain's peak = height ratio x REF.
  function rawHeights(mountain, vbW) {
    var segs = parse(mountain.ridge), a = [];
    for (var i = 0; i < N; i++) a.push(VB_H - outlineY(segs, (i / (N - 1)) * vbW));
    return a;
  }

  // Heights (0..~1 of REF) across x = 0..1, N samples.
  function backHeights(mountain, vbW) {
    var raw = rawHeights(mountain, vbW || 290);
    var peak = Math.max.apply(null, raw);
    return raw.map(function (h) { return h / peak * mountain.height; });   // peak -> height ratio; Hallasan (1.00) = REF
  }

  function smoothArr(a, r) {                         // moving average, edges held
    return a.map(function (_, i) {
      var s = 0, n = 0;
      for (var k = -r; k <= r; k++) { s += a[Math.max(0, Math.min(a.length - 1, i + k))]; n++; }
      return s / n;
    });
  }

  function shifted(a, mirror, shift) {               // sample a at x' (mirrored and/or shifted), edges held
    return a.map(function (_, i) {
      var f = i / (N - 1);
      var x = mirror ? 1 - f : f;
      x = Math.max(0, Math.min(1, x - shift)) * (N - 1);
      var j = Math.min(N - 2, Math.floor(x)), t = x - j;
      return a[j] + (a[j + 1] - a[j]) * t;
    });
  }

  function peaks(a) {                                 // local maxima positions (0..1), strongest first
    var p = [];
    for (var i = 1; i < a.length - 1; i++) if (a[i] >= a[i - 1] && a[i] > a[i + 1]) p.push([i / (N - 1), a[i]]);
    p.sort(function (u, v) { return v[1] - u[1]; });
    return p.slice(0, 3);
  }

  function minPeakDistance(a, b) {
    var pa = peaks(a), pb = peaks(b), m = 1;
    pa.forEach(function (u) { pb.forEach(function (v) { m = Math.min(m, Math.abs(u[0] - v[0])); }); });
    return m;
  }

  // Mid heights, normalised like the back (in REF units): 65 % of the back, peaks apart from the back's.
  function midHeights(back) {
    var best = null;
    [false, true].forEach(function (mirror) {
      [0, 0.12, -0.12, 0.2, -0.2, 0.28, -0.28].forEach(function (shift) {
        var cand = shifted(back, mirror, shift);
        var dist = minPeakDistance(back, cand) - (mirror ? 0 : 0.02) - Math.abs(shift) * 0.05;
        if (!best || dist > best.dist) best = { dist: dist, a: cand, mirror: mirror, shift: shift };
      });
    });
    var soft = smoothArr(best.a, 3);
    var out = soft.map(function (h) { return h * MID_RATIO; });
    out.how = { mirror: best.mirror, shift: best.shift, peakDistance: +best.dist.toFixed(3) };
    return out;
  }

  /* ---- everything per mountain ---- */

  SL.ridges = {
    N: N,
    MID_RATIO: MID_RATIO,
    parse: parse,
    outlineY: outlineY,
    // { back, mid }: heights in REF units (REF = the Hallasan peak), N samples across x = 0..1
    forMountain: function (mountain, vbW) {
      var back = backHeights(mountain, vbW);
      return { back: back, mid: midHeights(back) };
    },
    smoothArr: smoothArr
  };
})(window.SL = window.SL || {});
