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

      var tone = ["dormant", "sensing", "awake"].map(function (s) { return cssNum("--silhouette-opacity-" + s, s === "awake" ? 0.4 : s === "sensing" ? 0.12 : 0); });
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

  /* ==========================================================================
     video: a creature rendered in Unity as a seamless loop (assets/creatures/<id>/loop.mp4, white background, black
     silhouette, no sound). mix-blend-mode: multiply turns the white away, so only the silhouette stays.
     slot.render = { type: "video", src: ".../loop.mp4", meta: ".../meta.json",
                     size?: share of the layer width the creature's silhouette fills (animals; default 0.36)
                            or share of the layer height (plants; default 0.42),
                     soft?: false -> use the sharp loop.mp4 instead of loop-soft.mp4 (the blur is baked into the file) }
     meta.json: { motion: walk|bound|glide|fly|sway, fps, frames, loopSeconds, width, height, facing: "right",
                  groundSpeed (share of the video width per second at scale 1), footLine (feet height / video height),
                  bbox: {x,y,w,h} (shares of the video) }
     - walk / bound: crosses the layer, alternating direction (mirrored when going left). The speed is groundSpeed
       times the drawn size, so the feet do not slide. It grows 0.92 -> 1.04 while crossing (about the feet, so the
       feet stay on the --creature-base line); the position follows the integral of that scale to keep the feet still.
     - glide: from high on one side to low on the other. fly: a gentle wave across, roughly level.
     - sway: in one place, same timing rules as the placeholder plant (fade in/out, 8.5-10 s).
     If the video or meta is missing, or autoplay is refused, the placeholder is used instead (console warning).
     Only transform and opacity change after create(); the blur is baked into the file (never a per-frame filter). */
  var metaCache = {};
  function loadMeta(url) {
    if (!metaCache[url]) {
      metaCache[url] = fetch(url, { cache: "force-cache" }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
        return r.json();
      });
      metaCache[url].catch(function () { delete metaCache[url]; });
    }
    return metaCache[url];
  }

  // Blur modes. "single": only the pre-blurred loop-soft.mp4. "dual": loop-soft.mp4 underneath and the sharp loop.mp4 on top,
  // the sharp one fading in with the brightness (the brighter, the sharper). The soft video is the clock; the sharp one is
  // paused while invisible and re-synced to it. "auto": dual on wide screens, single when the screen is <= PHONE_W wide. Choose with ?blur=single|dual|auto or render.blur.
  var BLUR_DEFAULT = "single", PHONE_W = 600;   // default = single: measured, dual halves the frame rate (see REPORT-UNITY.md)
  function blurMode(render) {
    var q = null; try { q = new URLSearchParams(location.search).get("blur"); } catch (e) {}
    var m = q || render.blur || BLUR_DEFAULT;
    if (m === "auto") m = (window.innerWidth <= PHONE_W) ? "single" : "dual";
    return m === "dual" && render.soft !== false ? "dual" : "single";
  }
  function smooth(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

  var SCALE0 = 0.92, SCALE1 = 1.04;
  // Pure layout (also used by the tests): sizes, path and duration for a slot in a layer of cw x ch.
  function layout(slot, meta, cw, ch, dirRight, rnd) {
    var render = slot.render || {}, b = meta.bbox, plant = meta.motion === "sway";
    var aspect = meta.height / meta.width;
    var Wd, Hd;
    if (plant) {
      Hd = (render.size || 0.42) * ch / b.h; Wd = Hd / aspect;
      if (Wd > cw * 0.9) { Wd = cw * 0.9; Hd = Wd * aspect; }
    } else {
      Wd = (render.size || 0.36) * cw / b.w; Hd = Wd * aspect;
      if (b.h * Hd > ch * 0.5) { Hd = ch * 0.5 / b.h; Wd = Hd / aspect; }
    }
    var out = { Wd: Wd, Hd: Hd, plant: plant, mirror: dirRight ? 1 : -1, groundDrop: (1 - meta.footLine) * Hd };
    var bx0 = dirRight ? b.x : 1 - b.x - b.w;                       // silhouette's left edge in the (possibly mirrored) video
    out.bx0 = bx0;
    if (plant) {
      var dur = 8500 + (rnd ? rnd(3) : 0.5) * 1500;
      out.dur = dur; out.left = (0.2 + (rnd ? rnd(7) : 0.5) * 0.6) * (cw - Wd);
      return out;
    }
    var D = cw + b.w * Wd;                                          // from fully out on one side to fully out on the other
    var v = meta.groundSpeed * Wd;                                  // px/s at scale 1
    var grows = meta.motion === "walk" || meta.motion === "bound";
    var avg = grows ? (SCALE0 + SCALE1) / 2 : 1;
    out.D = D; out.dur = D / (v * avg) * 1000; out.grows = grows;
    out.startLeft = dirRight ? -(bx0 + b.w) * Wd : cw - bx0 * Wd;
    out.sign = dirRight ? 1 : -1;
    // progress along the path after a share f of the time (feet stay still: dx = v * scale * dt)
    out.progress = function (f) {
      if (!grows) return f;
      return (SCALE0 * f + (SCALE1 - SCALE0) * f * f / 2) / avg;
    };
    out.scaleAt = function (f) { return grows ? SCALE0 + (SCALE1 - SCALE0) * f : 1; };
    return out;
  }

  SL.creatureRenderers.video = {
    layout: layout,
    create: function (slot, ctx) {
      var render = slot.render || {};
      var box = ctx.container;
      var proxy = { onDone: null, _el: null };
      var impl = null, started = false, dead = false, fellBack = false, bright = 0, lit = false;
      var video = null, sharp = null, syncTimer = null, mode = "single", el = null, anims = [], endTimer = null, guardTimer = null, t0 = 0, L = null, shotRaf = 0;
      var tone = ["dormant", "sensing", "awake"].map(function (s) { return cssNum("--silhouette-opacity-" + s, s === "awake" ? 0.4 : s === "sensing" ? 0.12 : 0); });
      var rnd = function (salt) { return hash01(slot.id, salt); };
      el = document.createElement("div");                    // exists from the start; sized and filled when the meta has arrived
      el.className = "creature creature--video creature--" + slot.kind;
      el.setAttribute("data-slot", slot.id);
      el.style.opacity = "0";
      proxy._el = el;

      function fallback(why) {
        if (fellBack || dead) return;
        fellBack = true;
        console.warn("[Still, Life] video creature '" + slot.id + "' unavailable (" + why + "): using placeholder");
        cleanupVideo();
        impl = SL.creatureRenderers.placeholder.create(slot, ctx);
        impl.onDone = function () { if (proxy.onDone) proxy.onDone(); };
        proxy._el = impl._el;
        if (started) { impl.start(); impl.setBrightness(bright); }
      }
      function cleanupVideo() {
        clearTimeout(endTimer); clearTimeout(guardTimer); clearInterval(syncTimer); endTimer = guardTimer = syncTimer = null;
        anims.forEach(function (x) { try { x.cancel(); } catch (e) {} }); anims = [];
        [video, sharp].forEach(function (v) { if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} } });
        if (el && el.parentNode) el.parentNode.removeChild(el);
        el = video = sharp = null;
      }

      function build(meta) {
        if (dead || fellBack) return;
        var cw = box.clientWidth || window.innerWidth, ch = box.clientHeight || window.innerHeight;
        if (meta.motion === "shot") { buildShot(meta, cw, ch); return; }
        var dirRight = true;
        if (meta.motion !== "sway") { dirRight = !flip; flip = !flip; }           // alternate with every animal
        L = layout(slot, meta, cw, ch, dirRight, rnd);
        var base = render.src.replace(/[^/]*$/, "");
        var file = render.soft === false ? render.src : base + (meta.soft || "loop-soft.mp4");
        el.style.width = L.Wd + "px"; el.style.height = L.Hd + "px";
        el.style.left = "0px"; el.style.bottom = "calc(100% - var(--creature-base) - " + L.groundDrop.toFixed(1) + "px)";
        el.style.transformOrigin = "50% " + (meta.footLine * 100).toFixed(2) + "%";
        // Layer blur like the Figma frames (20px animals / 15px plants at 1920 wide). One fixed value, never animated.
        // loop-soft.mp4 already carries a sigma of 5 px at 1280 px video width; add only what is missing.
        var want = (L.plant ? 15 : 20) / 1920 * cw * (render.blurScale || 1);
        var baked = (render.soft === false ? 0 : 5) * L.Wd / meta.width;
        var extra = Math.sqrt(Math.max(0, want * want - baked * baked));
        if (extra >= 0.5) el.style.filter = "blur(" + extra.toFixed(1) + "px)";
        video = document.createElement("video");
        video.className = "creature__video";
        video.muted = true; video.defaultMuted = true; video.setAttribute("muted", "");
        video.loop = true; video.playsInline = true; video.setAttribute("playsinline", "");
        video.preload = "auto"; video.setAttribute("aria-hidden", "true"); video.tabIndex = -1;
        video.disablePictureInPicture = true;
        video.poster = base + "poster.png";
        video.addEventListener("error", function () { fallback("video error"); });
        el.appendChild(video);
        mode = blurMode(render);
        if (mode === "dual") {
          sharp = document.createElement("video");
          sharp.className = "creature__video creature__video--sharp";
          sharp.muted = true; sharp.defaultMuted = true; sharp.setAttribute("muted", "");
          sharp.loop = true; sharp.playsInline = true; sharp.setAttribute("playsinline", "");
          sharp.preload = "auto"; sharp.setAttribute("aria-hidden", "true"); sharp.tabIndex = -1;
          sharp.disablePictureInPicture = true;
          sharp.style.opacity = "0";
          sharp.addEventListener("error", function () { if (sharp && sharp.parentNode) sharp.parentNode.removeChild(sharp); sharp = null; });
          el.appendChild(sharp);
        }
        proxy.blurMode = mode;

        var fly = meta.motion === "fly", glide = meta.motion === "glide";
        var reduced = ctx.reducedMotion;
        var b = meta.bbox;
        if (L.plant) {
          el.style.left = L.left + "px";
        } else if (fly || glide) {
          el.style.bottom = "auto";
          var yc0 = glide ? 0.16 : 0.30, yc1 = glide ? 0.50 : 0.30;
          var top = function (f) { return (yc0 + (yc1 - yc0) * f) * ch - (b.y + b.h / 2) * L.Hd + (fly ? Math.sin(f * Math.PI * 3) * 0.045 * ch : 0); };
          el.style.top = "0px";
          if (reduced || !el.animate) { el.style.left = ((cw - L.Wd) / 2) + "px"; el.style.top = top(0.5) + "px"; }
          else {
            var kf = [], N = 30;
            for (var i = 0; i <= N; i++) { var f = i / N; kf.push({ transform: "translate3d(" + (L.startLeft + L.sign * L.D * f).toFixed(1) + "px," + top(f).toFixed(1) + "px,0) scale(" + L.mirror + ",1)" }); }
            anims.push(el.animate(kf, { duration: L.dur, easing: "linear", fill: "forwards" }));
          }
        } else {                                                           // walk / bound
          if (reduced || !el.animate) el.style.left = ((cw - L.Wd) / 2) + "px";
          else {
            var kw = [], M = 24;
            for (var j = 0; j <= M; j++) { var g = j / M; var sc = L.scaleAt(g);
              kw.push({ transform: "translate3d(" + (L.startLeft + L.sign * L.D * L.progress(g)).toFixed(1) + "px,0,0) scale(" + (L.mirror * sc).toFixed(4) + "," + sc.toFixed(4) + ")" }); }
            anims.push(el.animate(kw, { duration: L.dur, easing: "linear", fill: "forwards" }));
          }
        }
        if (L.plant && L.mirror < 0) el.style.transform = "scaleX(-1)";
        // play: refused autoplay or a stalled start falls back to the placeholder
        video.src = file;
        if (sharp) sharp.src = render.src;
        if (!reduced) {
          var pp = video.play();
          if (pp && pp.catch) pp.catch(function (e) { fallback("play() refused: " + (e && e.name)); });
          guardTimer = setTimeout(function () { if (video && video.readyState < 2) fallback("video did not start"); }, 6000);
        }
        if (sharp && !reduced) syncTimer = setInterval(syncSharp, 400);
        t0 = performance.now();
        endTimer = setTimeout(function () { if (dead || fellBack) return; if (proxy.onDone) proxy.onDone(); }, reduced && !L.plant ? 10000 : L.dur);
        proxy.layout = L;
      }

      // A "shot": one 6 s video made for the whole layer (composition = the 1920x1080 Figma frame), played once, no travelling
      // by the page. The Figma layer blur is baked into the file (meta.bakedSigma at 1920 wide, scales with the layer).
      function buildShot(meta, cw, ch) {
        var asp = meta.aspect || (16 / 9), Wd = Math.max(cw, ch * asp * 0.55), Hd = Wd / asp;     // wide screens: fill the width; narrow: show the middle part
        if (Hd < ch) { Hd = ch; Wd = Hd * asp; }
        L = { shot: true, plant: false, dur: (meta.seconds || 6) * 1000 };
        el.className += " creature--shot";
        el.style.width = Wd + "px"; el.style.height = Hd + "px";
        el.style.left = ((cw - Wd) / 2) + "px"; el.style.top = ((ch - Hd) / 2) + "px"; el.style.bottom = "auto";
        video = document.createElement("video");
        video.className = "creature__video";
        video.muted = true; video.defaultMuted = true; video.setAttribute("muted", "");
        video.loop = false; video.playsInline = true; video.setAttribute("playsinline", "");
        video.preload = "auto"; video.setAttribute("aria-hidden", "true"); video.tabIndex = -1;
        video.disablePictureInPicture = true;
        video.addEventListener("error", function () { fallback("video error"); });
        el.appendChild(video);
        proxy.blurMode = "baked";
        video.src = render.src;
        if (!ctx.reducedMotion) {
          var pp = video.play();
          if (pp && pp.catch) pp.catch(function (e) { fallback("play() refused: " + (e && e.name)); });
          guardTimer = setTimeout(function () { if (video && video.readyState < 2) fallback("video did not start"); }, 6000);
        } else { try { video.currentTime = (meta.seconds || 6) * 0.45; } catch (e) {} }
        t0 = performance.now();
        endTimer = setTimeout(function () { if (dead || fellBack) return; if (proxy.onDone) proxy.onDone(); }, L.dur);
        proxy.layout = L;
        // A shot has its own fixed timeline, independent of how long the light is held:
        // fades in over FADE_FULL_MS, plays, fades out over the last FADE_FULL_MS, always 6 s in all.
        proxy.fixed = true;
        var FADE = (ctx.config && ctx.config.FADE_FULL_MS) || 1500;
        var peak = strength(1, tone);
        el.style.opacity = "0";
        (function tick() {
          if (dead || fellBack || !el) return;
          var t = performance.now() - t0;
          var a = ctx.reducedMotion ? 1 : Math.min(smooth(0, FADE, t), smooth(0, FADE, L.dur - t));
          el.style.opacity = (peak * Math.max(0, a)).toFixed(3);
          shotRaf = requestAnimationFrame(tick);
        })();
      }

      // the soft video is the clock; the sharp one follows it (only while it is visible)
      function syncSharp() {
        if (!sharp || !video || sharp.paused || !(video.duration > 0) || sharp.readyState < 2) return;
        var d = Math.abs(sharp.currentTime - video.currentTime); d = Math.min(d, video.duration - d);
        if (d > 0.05) { try { sharp.currentTime = video.currentTime; } catch (e) {} }
      }
      function setSharp(a) {
        if (!sharp || ctx.reducedMotion) return;
        sharp.style.opacity = a.toFixed(3);
        if (a > 0.01 && sharp.paused && video && video.readyState >= 2) {
          try { sharp.currentTime = video.currentTime; var p = sharp.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        } else if (a <= 0.01 && !sharp.paused) { try { sharp.pause(); } catch (e) {} }
      }

      proxy.start = function () {
        started = true;
        if (!impl && el && !el.parentNode) box.appendChild(el);
        if (impl) { impl.start(); impl.setBrightness(bright); return; }
        if (!render.src || !render.meta) { fallback("render.src / render.meta missing"); return; }
        loadMeta(render.meta).then(build).catch(function (e) { fallback(e && e.message || e); });
      };
      proxy.setBrightness = function (b) {
        bright = b;
        if (impl) { impl.setBrightness(b); return; }
        if (!el || !L) return;
        if (L.shot) return;                                  // fixed timeline, see buildShot
        var a = strength(b, tone);
        if (L.plant) { var t = performance.now() - t0; a *= Math.min(1, t / 1200, Math.max(0, (L.dur - t) / 1200)); }
        el.style.opacity = a.toFixed(3);
        setSharp(smooth(0.5, 0.95, b));
      };
      proxy.stop = function () {
        if (impl) { impl.stop(); return; }
        clearTimeout(endTimer); clearTimeout(guardTimer); endTimer = guardTimer = null;
        if (shotRaf) { cancelAnimationFrame(shotRaf); shotRaf = 0; }
        anims.forEach(function (x) { try { x.cancel(); } catch (e) {} }); anims = [];
        clearInterval(syncTimer); syncTimer = null;
        [video, sharp].forEach(function (v) { if (v) { try { v.pause(); } catch (e) {} } });
      };
      proxy.destroy = function () {
        dead = true;
        if (impl) { impl.destroy(); return; }
        cleanupVideo();
      };
      return proxy;
    }
  };
})(window.SL = window.SL || {});
