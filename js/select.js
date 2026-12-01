/* Mountain picker (first screen) and the remembered choice.
   The four outlines are drawn in one viewBox (290x130) with the same scale, so the height ratios show.
   Only the outline (a 1px hairline) and the English name are shown. */
(function (SL) {
  "use strict";

  var REF_UNITS = 110;      // the Hallasan peak (height 1.00) is this tall in the 290x130 box

  SL.initSelect = function (nav, onPick) {
    var vb = SL.data.viewBox;
    var NS = "http://www.w3.org/2000/svg";
    nav.textContent = "";
    SL.data.mountains.forEach(function (m) {
      var hs = SL.ridges.forMountain(m, vb[0]).back, n = hs.length;
      var pts = hs.map(function (h, i) { return [i / (n - 1) * vb[0], vb[1] - h * REF_UNITS]; });
      var svg = document.createElementNS(NS, "svg");
      svg.setAttribute("class", "select__outline");
      svg.setAttribute("viewBox", "0 0 " + vb[0] + " " + vb[1]);
      svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("focusable", "false");
      var path = document.createElementNS(NS, "path");
      // the peaks are the smoothed outline as before; the two ends drop straight down to the baseline (y = 130)
      var d = SL.smooth(pts).d.replace(/^M/, "M0," + vb[1] + " L");
      path.setAttribute("d", d + " L" + vb[0] + "," + vb[1]);
      svg.appendChild(path);

      var b = document.createElement("button");
      b.type = "button";
      b.className = "select__cell";
      b.setAttribute("data-mountain", m.id);
      b.appendChild(svg);
      var name = document.createElement("span");
      name.className = "select__name";
      name.textContent = m.nameEn;
      b.appendChild(name);
      b.addEventListener("click", function () { onPick(m); });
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
