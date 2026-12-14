(function (SL) {
  "use strict";

  /* Mountain picker (the Enter screen): the four short names along the bottom, as in the Figma frame.
     Pointing at a name previews that mountain (onPreview(m)); leaving it takes the preview back (onPreview(null)).
     Pressing it goes in (onPick(m)). Touch has no preview: a tap goes straight in.
     The back and middle sheets and the page colour are the preview; main.js does the drawing. */

  var LEFT = [9.17, 35.34, 62.02, 85.55];   // left edge of each name, % of the screen width (Figma frame 1920 px)

  SL.initSelect = function (nav, onPick, onPreview) {
    nav.textContent = "";
    var active = null;                  // the mountain whose name is being pointed at / focused
    SL.data.mountains.forEach(function (m, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "select__cell";
      b.setAttribute("data-mountain", m.id);
      b.style.setProperty("--x", (LEFT[i] != null ? LEFT[i] : 10 + i * 25) + "%");
      var name = document.createElement("span");
      name.className = "select__name";
      name.textContent = m.nameShort || m.nameEn;
      b.setAttribute("aria-label", m.nameEn);
      b.appendChild(name);
      b.addEventListener("click", function () { onPick(m); });
      if (onPreview) {
        // Only the name that started a preview can end it. Pressing a name moves the focus away from another one
        // (the first name is focused when Enter opens the picker): its blur must not take the hovered name's preview back.
        var start = function () { active = m; onPreview(m); };
        var end = function () { if (active === m) { active = null; onPreview(null); } };
        b.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") start(); });
        b.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") end(); });
        b.addEventListener("focus", function () { if (b.matches(":focus-visible")) start(); });   // keyboard: the same preview
        b.addEventListener("blur", end);
      }
      nav.appendChild(b);
    });
  };

  /* The chosen mountain lives in one localStorage key. Every access is guarded: with no storage
     (private window, blocked) nothing is remembered and the picker opens every time. */
  SL.savedMountain = {
    read: function () {
      try { return window.localStorage.getItem(SL.config.MOUNTAIN_KEY); } catch (e) { return null; }
    },
    write: function (id) {
      try { window.localStorage.setItem(SL.config.MOUNTAIN_KEY, id); } catch (e) { /* not remembered */ }
    }
  };
})(window.SL = window.SL || {});
