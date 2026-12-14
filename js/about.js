/* Who are you?: the button at the bottom lifts the three sheets (layers.setLift), stops the line and the creatures,
   and shows three cards for the mountain on screen: picture, English and Korean name, and a few words.
   The same button turns into Close. Esc closes too. Texts live in assets/mountains.json ("about"), names in creatures.json. */
(function (SL) {
  "use strict";

  /* o: { root (#about), cards, btn, stage, layers, isReduced, onOpen, onClose } */
  SL.initAbout = function (o) {
    var isOpen = false, mountain = null, timer = 0;
    var reduced = o.isReduced || function () { return false; };

    function render(m) {
      mountain = m || null;
      o.cards.textContent = "";
      ((m && m.about) || []).forEach(function (a, i) {
        var s = SL.data.slot(a.id); if (!s) return;
        var card = document.createElement("article"); card.className = "about__card"; card.style.setProperty("--i", i);
        var fig = document.createElement("span"); fig.className = "about__img";
        var img = document.createElement("img"); img.src = "assets/about/" + a.id + ".jpg"; img.alt = ""; img.decoding = "async"; fig.appendChild(img);
        var box = document.createElement("div"); box.className = "about__text";
        var h = document.createElement("h3"); h.className = "about__name";
        var en = document.createElement("span"); en.className = "about__en"; en.textContent = s.nameEn;
        var ko = document.createElement("span"); ko.className = "about__ko"; ko.textContent = s.nameKo;
        h.appendChild(en); h.appendChild(ko);
        var p = document.createElement("p"); p.className = "about__desc"; p.textContent = a.text;
        box.appendChild(h); box.appendChild(p); card.appendChild(fig); card.appendChild(box); o.cards.appendChild(card);
      });
    }

    // A long English name pushes the Korean one to a second line; then every card's name gets that height so the
    // descriptions stay level along the row.
    function level() {
      var names = o.cards.querySelectorAll(".about__name"), max = 0;
      names.forEach(function (n) { n.style.minHeight = ""; });
      names.forEach(function (n) { max = Math.max(max, n.getBoundingClientRect().height); });
      names.forEach(function (n) { n.style.minHeight = max + "px"; });
    }
    if ("ResizeObserver" in window) new ResizeObserver(level).observe(o.cards);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(level);

    // on phones the cards scroll under the title: the box starts where the title ends
    var title = o.stage.querySelector(".stage__title");
    function place() { if (title) o.root.style.setProperty("--about-top", Math.ceil(title.getBoundingClientRect().bottom) + "px"); }
    window.addEventListener("resize", place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);

    function open() {
      place();
      if (isOpen || !mountain) return;
      isOpen = true; clearTimeout(timer);
      o.btn.textContent = "Close"; o.btn.setAttribute("aria-expanded", "true");
      o.stage.setAttribute("data-about", "open");
      o.layers.setLift(true);
      level();
      if (o.onOpen) o.onOpen();
      timer = setTimeout(function () { o.root.removeAttribute("inert"); o.root.classList.add("is-open"); }, reduced() ? 0 : 500);   // the cards come once the sheets are on their way
    }
    function close() {
      if (!isOpen) return;
      isOpen = false; clearTimeout(timer);
      o.btn.textContent = "Who are you?"; o.btn.setAttribute("aria-expanded", "false");
      o.root.classList.remove("is-open"); o.root.setAttribute("inert", "");
      o.stage.removeAttribute("data-about");
      o.layers.setLift(false);
      if (o.onClose) o.onClose();
    }

    o.btn.addEventListener("click", function () { if (isOpen) close(); else open(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && isOpen) { e.preventDefault(); close(); } });

    var renderOnly = render; render = function (m) { renderOnly(m); level(); };
    return { open: open, close: close, render: render, isOpen: function () { return isOpen; } };
  };
})(window.SL = window.SL || {});
