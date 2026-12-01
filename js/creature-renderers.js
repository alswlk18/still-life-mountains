/* Creature renderers. Each is { create(slot, ctx) -> { start, setBrightness, stop, destroy } }.
   To plug in a new way of drawing creatures (layered PNGs, video, ...): add a module like this one,
   register it as SL.creatureRenderers.<type>, load it in index.html before js/main.js, and set
   "render": { "type": "<type>", ... } on the slots in assets/creatures/creatures.json.

   placeholder (the only one for now): a shapeless dark smudge. It does not imitate any animal.
   - animal: enters on one side, crosses to the other (8-10 s), grows a little on the way. The side
     alternates each time.
   - plant: the same smudge appears in one place and sways very slightly (about +-2 degrees).
   - Size, proportion and speed are fixed per slot id, so the slots can be told apart when testing.
   - Colour is --silhouette. Strength and softness follow the brightness. Blur is never animated: three
     copies with fixed blur sit on top of each other and only their opacity changes.
   - Only transform and opacity change after create(). */
(function (SL) {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var root = document.documentElement;
  var flip = false;                       // animal direction: alternates with every animal

  function cssNum(name, fallback) {
    var n = parseFloat(getComputedStyle(root).getPropertyValue(name));
    return isNaN(n) ? fallback : n;
  }

  function hash01(str, salt) {            // fixed 0..1 value per (slot id, salt)
    var h = 2166136261 ^ salt;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return ((h >>> 0) % 100000) / 100000;
  }

  // brightness 0..1 -> opacity at the three state tokens (b = 0, 0.5, 1)
  function strength(b, t) {
    return b <= 0.5 ? t[0] + (t[1] - t[0]) * b * 2 : t[1] + (t[2] - t[1]) * (b - 0.5) * 2;
  }

  SL.creatureRenderers = SL.creatureRenderers || {};
  SL.creatureRenderers.placeholder = {
    create: function (slot, ctx) {
      var box = ctx.container;
      var cw = box.clientWidth || window.innerWidth, ch = box.clientHeight || window.innerHeight;
      var plant = slot.kind === "plant";
      var unit = Math.max(cw * 0.12, ch * 0.14);

      // fixed per slot
      var k = function (s) { return hash01(slot.id, s); };
      var w = unit * (plant ? 0.7 + k(1) * 0.5 : 1.0 + k(1) * 0.8);
      var h = w * (plant ? 1.1 + k(2) * 0.5 : 0.45 + k(2) * 0.65);
      var dur = plant ? 8500 + k(3) * 1500 : 8000 + k(3) * 2000;
      var growth = 1.12 + k(4) * 0.18;
      var sway = 1.4 + k(5) * 0.6;            // degrees
      var swayMs = 2600 + k(6) * 1800;
      var lane = 0.2 + k(7) * 0.6;            // where in the width a plant stands

      var el = document.createElement("div");
      el.className = "creature creature--" + slot.kind;
      el.setAttribute("data-slot", slot.id);
      el.style.width = w + "px";
      el.style.height = h + "px";
      var mover = document.createElement("div");
      mover.className = "creature__mover";
      el.appendChild(mover);

      var blurs = [0.34, 0.18, 0.07];         // blur radius as a share of the width; fixed, never animated
      var stages = blurs.map(function (share) {
        var svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("class", "creature__stage");
        svg.setAttribute("viewBox", "0 0 100 100");
        svg.setAttribute("preserveAspectRatio", "none");
        svg.setAttribute("aria-hidden", "true");
        svg.style.filter = "blur(" + (w * share).toFixed(1) + "px)";
        svg.style.opacity = "0";
        var e = document.createElementNS(SVG_NS, "ellipse");
        e.setAttribute("cx", 50); e.setAttribute("cy", 50); e.setAttribute("rx", 38); e.setAttribute("ry", plant ? 46 : 40);
        svg.appendChild(e);
        mover.appendChild(svg);
        return svg;
      });

      var tone = ["dormant", "sensing", "awake"].map(function (s) { return cssNum("--silhouette-opacity-" + s, s === "awake" ? 1 : s === "sensing" ? 0.3 : 0); });
      var anims = [], endTimer = null, t0 = 0, ended = false, alive = false;
      var instance = {
        onDone: null,
        start: function () {
          box.appendChild(el);
          alive = true; t0 = performance.now();
          var reduced = ctx.reducedMotion;
          if (plant) {
            el.style.left = (lane * (cw - w)) + "px";
            if (!reduced && el.animate) {
              anims.push(mover.animate(
                [{ transform: "rotate(" + (-sway) + "deg)" }, { transform: "rotate(" + sway + "deg)" }],
                { duration: swayMs, direction: "alternate", iterations: Infinity, easing: "ease-in-out" }));
            }
          } else {
            var dir = flip ? -1 : 1; flip = !flip;
            var from = dir > 0 ? -w * 1.3 : cw + w * 0.3, to = dir > 0 ? cw + w * 0.3 : -w * 1.3;
            if (reduced || !el.animate) {
              el.style.left = ((cw - w) / 2) + "px";          // reduced motion: no travelling, it just stays and fades with the light
            } else {
              el.style.left = "0px";
              anims.push(el.animate(
                [{ transform: "translateX(" + from + "px) scale(1)" }, { transform: "translateX(" + to + "px) scale(" + growth + ")" }],
                { duration: dur, easing: "linear", fill: "forwards" }));
            }
          }
          endTimer = setTimeout(function () {
            ended = true;
            if (instance.onDone) instance.onDone();
          }, dur);
        },
        // b: lamp brightness 0..1, every frame. Only opacity changes.
        setBrightness: function (b) {
          if (!alive) return;
          var a = strength(b, tone);
          if (plant) {                                         // plants fade in and out at the ends of their stay
            var t = performance.now() - t0;
            a *= Math.min(1, t / 1200, Math.max(0, (dur - t) / 1200));
          }
          var pos = b * 2;                                     // soft at low brightness, crisper at high
          for (var i = 0; i < 3; i++) {
            var wgt = Math.max(0, 1 - Math.abs(pos - i));
            stages[i].style.opacity = (a * wgt).toFixed(3);
          }
        },
        stop: function () {
          clearTimeout(endTimer); endTimer = null;
          anims.forEach(function (x) { try { x.cancel(); } catch (e) {} });
          anims = [];
        },
        destroy: function () {
          alive = false;
          if (el.parentNode) el.parentNode.removeChild(el);
        },
        _el: el
      };
      return instance;
    }
  };
})(window.SL = window.SL || {});
