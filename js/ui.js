/* UI pieces: state tones, status note, "Who are you?" sheet. */
(function (SL) {
  "use strict";

  var root = document.documentElement;
  function cssRaw(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }

  /* ---------- tones: brightness 0..1 -> Dormant -> Sensing -> Awake (the status note) ---------- */

  function hex(c) {
    c = c.replace("#", "");
    return [0, 2, 4].map(function (i) { return parseInt(c.substr(i, 2), 16); });
  }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // value at b, where the three token values sit at b = 0, 0.5, 1
  function pick(b, a0, a1, a2) {
    return b <= 0.5 ? lerp(a0, a1, b * 2) : lerp(a1, a2, (b - 0.5) * 2);
  }
  function pickRgb(b, c0, c1, c2) {
    return "rgb(" + [0, 1, 2].map(function (i) { return Math.round(pick(b, c0[i], c1[i], c2[i])); }).join(",") + ")";
  }

  // note: the status text. Setting the value only on it keeps the browser from recalculating styles
  // for the whole page on every frame. (Creatures follow the brightness themselves, see creature-renderers.js.)
  SL.initTones = function (note) {
    var tone = ["--text-faint", "--text-muted", "--text"].map(function (n) { return hex(cssRaw(n)); });
    var last = -1;
    return function (b) {
      b = Math.round(b * 1000) / 1000;
      if (b === last) return;
      last = b;
      note.style.setProperty("--note-tone", pickRgb(b, tone[0], tone[1], tone[2]));
    };
  };

  /* ---------- status note (F4) ---------- */

  var STATUS_TEXT = {
    here: "The light is here",
    resting: "The light is resting",
    away: "The light is away"
  };

  SL.initStatus = function (el) {
    var cur = null;
    return {
      set: function (key) {
        if (key === cur || !STATUS_TEXT[key]) return;
        cur = key;
        el.textContent = STATUS_TEXT[key];
        el.setAttribute("data-status", key);
      },
      // later: setDetail("Last movement 3 minutes ago") can share the same spot
      get: function () { return cur; }
    };
  };

  /* ---------- "Who are you?" sheet (F5) ---------- */

  SL.initSheet = function (openBtn, sheetRoot) {
    var closeBtn = sheetRoot.querySelector("[data-sheet-close]");
    var backdrop = sheetRoot.querySelector(".sheet__backdrop");
    var panel = sheetRoot.querySelector(".sheet");
    var isOpen = false, lastFocus = null;

    function setInert(v) { if (v) sheetRoot.setAttribute("inert", ""); else sheetRoot.removeAttribute("inert"); }

    function open() {
      if (isOpen) return;
      isOpen = true; lastFocus = document.activeElement;
      setInert(false);
      sheetRoot.classList.add("is-open");
      openBtn.setAttribute("aria-expanded", "true");
      panel.scrollTop = 0;
      closeBtn.focus({ preventScroll: true });
    }
    function close() {
      if (!isOpen) return;
      isOpen = false;
      sheetRoot.classList.remove("is-open");
      openBtn.setAttribute("aria-expanded", "false");
      setInert(true);
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    setInert(true);
    openBtn.addEventListener("click", open);
    closeBtn.addEventListener("click", close);
    backdrop.addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isOpen) { e.preventDefault(); close(); }
    });

    return { isOpen: function () { return isOpen; } };
  };
})(window.SL = window.SL || {});
