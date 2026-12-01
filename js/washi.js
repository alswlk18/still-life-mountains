/* Washi grain: a faint paper-fibre texture, drawn once on a small canvas and used as a repeating tile
   on the three layers. Neutral grey, thin fibres that lean the same way a little, overlapping at random.
   The tile is seamless (fibres wrap around the edges) and never redrawn. SL.washi = { url, size }. */
(function (SL) {
  "use strict";

  var SIZE = 256;                       // tile size in CSS px; drawn at 2x so it stays crisp
  var SCALE = 2;
  var seed = 1;
  function rnd() {                      // small seeded generator: the same paper every time
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  // One tile per layer, each from its own seed: every sheet is its own piece of paper.
  function draw(s0) {
    seed = s0;
    var c = document.createElement("canvas");
    c.width = c.height = SIZE * SCALE;
    var g = c.getContext("2d");
    g.scale(SCALE, SCALE);
    g.lineCap = "round";
    var LEAN = -0.35;                   // radians: the grain leans a little, not strictly
    for (var i = 0; i < 2200; i++) {
      var x = rnd() * SIZE, y = rnd() * SIZE;
      var len = 4 + Math.pow(rnd(), 2.5) * 30;
      var a = LEAN + (rnd() < 0.8 ? (rnd() - 0.5) * 0.7 : (rnd() - 0.5) * Math.PI);
      var dx = Math.cos(a) * len, dy = Math.sin(a) * len;
      var dark = rnd() < 0.7;
      g.strokeStyle = dark ? "rgba(42,42,42," + (0.3 + rnd() * 0.5).toFixed(2) + ")" : "rgba(255,255,255," + (0.3 + rnd() * 0.5).toFixed(2) + ")";
      g.lineWidth = 0.3 + rnd() * 0.5;
      // wrap: draw the fibre at the 3x3 neighbouring offsets so the tile repeats without a seam
      for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
        var X = x + ox * SIZE, Y = y + oy * SIZE;
        if (X < -60 || X > SIZE + 60 || Y < -60 || Y > SIZE + 60) continue;
        g.beginPath();
        g.moveTo(X, Y);
        g.quadraticCurveTo(X + dx / 2 + (rnd() - 0.5) * 4, Y + dy / 2 + (rnd() - 0.5) * 4, X + dx, Y + dy);
        g.stroke();
      }
    }
    return c.toDataURL("image/png");
  }

  var url = { back: "", mid: "", front: "" };
  try {
    url.back = draw(20240611); url.mid = draw(777001); url.front = draw(31415926);
  } catch (e) {
    console.warn("[Still, Life] washi tile could not be drawn:", e);
  }
  // transform: each sheet's tile also sits at its own angle and offset
  SL.washi = {
    url: url, size: SIZE,
    transform: { back: "rotate(0)", mid: "translate(97 41) rotate(9)", front: "translate(23 143) rotate(-7)" }
  };
})(window.SL = window.SL || {});
