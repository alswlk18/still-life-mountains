/* Wiring. ?test: keys drive the lamp, nothing touches a server. Otherwise the lamp follows the server
   (Supabase, or the in-browser mock). */
(function (SL) {
  "use strict";

  var cfg = SL.config;
  var params = new URLSearchParams(location.search);
  var testMode = params.has("test");
  if (params.get("away")) cfg.AWAY_AFTER_MS = +params.get("away");   // ?away=4000: call it away after 4 s (tests)
  var mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  function reduced() { return mq.matches; }

  var lamp = SL.createLamp(cfg, reduced);
  var layers = SL.initLayers(document.querySelector("[data-layers]"), cfg, reduced);
  var stage = document.querySelector(".stage");
  var select = document.getElementById("select");
  var changeBtn = document.getElementById("change-mountain");
  // ?creature=halla-deer: every creature that comes is this slot (when it belongs to the mountain shown)
  var creatures = SL.initCreatures(document.querySelector(".creature-layer"), { cfg: cfg, isReduced: reduced, pinned: params.get("creature"), placeholder: params.has("placeholder"), resetOrder: params.has("resetorder") });
  // The black home screen comes first. Deep links (?mountain= ?creature= ?select ?test) skip it; ?home brings it back.
  var homeOn = params.has("home") || !(params.has("mountain") || params.has("creature") || params.has("select") || testMode);
  /* ---------- the lamp, as the site controls it ----------
     Enter lights it, going back Home switches it off. Only a visitor's own action writes (never a reload or a
     deep link). In ?test nothing is written. The host page turns these into "P 1" / "P 0" and "C r g b". */
  var beReady = null;                  // promise of the backend, set when live mode starts
  var lit = false, litAt = 0, liveUpdate = null;
  function withBackend(fn) {
    if (testMode || !beReady) return;
    beReady.then(function (be) { try { var p = fn(be); if (p && p.catch) p.catch(function () {}); } catch (e) { /* the lamp just does not follow */ } });
  }
  function lampMountain(id) { withBackend(function (be) { return be.setMountain(id); }); }
  function setLit(on) {
    lit = !!on; litAt = Date.now();
    withBackend(function (be) { return be.setPower(lit); });
    if (liveUpdate) liveUpdate();       // the page's own light starts moving at once; the server catches up a moment later
  }
  SL.isLit = function () { return lit; };

  var homeResetTimer = 0;
  var home = SL.initHome(document.getElementById("home"), {
    active: homeOn, isReduced: reduced,
    onEnter: function () {                                    // Enter: the home fades to white, the lamp comes on, the picker is there
      clearTimeout(homeResetTimer);
      stage.removeAttribute("inert");
      setLit(true); lampMountain(null);                       // lit, in the default colour
      var first = select.querySelector("button");
      if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 400);
    }
  });
  if (homeOn) stage.setAttribute("inert", "");
  SL.home = home;
  // Who are you?: the sheets rise, the line and the creatures stop; closing lets the creatures come back if the lamp is awake
  var about = SL.initAbout({
    root: document.getElementById("about"), cards: document.getElementById("about-cards"), btn: document.getElementById("open-about"),
    stage: stage, layers: layers, isReduced: reduced,
    onOpen: function () { creatures.deactivate(); creatures.setMountain(current ? current.id : null); },
    onClose: function () { if (lamp.getState() === "ACTIVE") creatures.activate(); }
  });

  SL.lamp = lamp;   // handy for tests and the console
  SL.layers = layers; SL.creatures = creatures;
  lamp.onChange(function (s) { if (s === "ACTIVE" && !about.isOpen()) creatures.activate(); else creatures.deactivate(); });

  /* ---------- mountain: picker, memory, test parameters (?select, ?mountain=, ?creature=) ---------- */
  var current = null;                  // the mountain shown, or null on the picker

  // The page takes the mountain's soft colour (CSS in style.css reads these variables).
  function tint(m) {
    var r = document.documentElement, c = m && m.color;
    ["--mtn-bg", "--mtn-tone", "--mtn-line"].forEach(function (k) { r.style.removeProperty(k); });
    if (!c) { r.removeAttribute("data-mountain"); return; }
    r.style.setProperty("--mtn-bg", c.bg); r.style.setProperty("--mtn-tone", c.tone); r.style.setProperty("--mtn-line", c.line);
    r.setAttribute("data-mountain", m.id);
  }

  // Hover preview on the Enter screen: the back and middle sheets and the page colour take the mountain's, as they
  // will when it is chosen. The front sheet (the live line) and the lamp stay as they are.
  var previewing = null;
  function preview(m) {
    if (current || m === previewing) return;                  // only on the picker
    previewing = m;
    layers.setMountain(m); tint(m);
  }

  function show(m, instant) {
    about.close();
    current = m; previewing = null;
    stage.setAttribute("data-view", m ? "main" : "select");
    if (m) { select.setAttribute("inert", ""); } else { select.removeAttribute("inert"); }
    layers.setMountain(m, instant);
    tint(m);
    creatures.setMountain(m ? m.id : null);
    changeBtn.textContent = m ? (m.nameShort || m.nameEn) : "";
    changeBtn.setAttribute("aria-label", m ? m.nameEn + " — choose another mountain" : "");
    about.render(m);
    if (m && lamp.getState() === "ACTIVE") creatures.activate();
    if (m) changeBtn.blur();
    else { var first = select.querySelector("button"); if (first && !instant) first.focus({ preventScroll: true }); }
  }
  SL.showMountain = function (id) { show(SL.data.mountain(id), true); };

  changeBtn.addEventListener("click", function () { show(null); lampMountain(null); });   // back to the picker: the lamp is its default colour again

  // "Still, Life" goes Home: the black fades in, the lamp goes out, and the picker is ready behind it for the next Enter.
  function goHome() {
    if (home.isShown()) return;
    about.close();
    setLit(false); lampMountain(null);
    stage.setAttribute("inert", "");
    home.show();
    clearTimeout(homeResetTimer);
    homeResetTimer = setTimeout(function () { show(null, true); }, reduced() ? 0 : 1300);
  }
  document.querySelector(".stage__home").addEventListener("click", goHome);

  SL.data.ready.then(function () {
    SL.initSelect(select, function (m) {
      SL.savedMountain.write(m.id); show(m);
      lampMountain(m.id);               // only a pick by the visitor reaches the lamp (never a reload or ?mountain=). The last pick wins.
    }, preview);
    var pin = SL.data.slot(params.get("creature"));
    var start = null;
    if (params.get("mountain")) start = SL.data.mountain(params.get("mountain"));       // not saved
    else if (pin && !params.has("select")) start = SL.data.mountain(pin.mountain);
    else if (!params.has("select") && !homeOn) start = SL.data.mountain(SL.savedMountain.read());   // via the home screen the picker comes first
    show(start, true);
  });

  /* ---------- test mode (F8): nothing is read from or written to a server ---------- */
  if (testMode) {
    var returnTimer = null, held = false;

    function now() { return performance.now(); }
    function isSpace(e) { return e.code === "Space" || e.key === " "; }

    document.addEventListener("keydown", function (e) {
      if (about.isOpen()) return;
      if (isSpace(e)) {
        e.preventDefault();
        if (e.repeat || held || lamp.getState() === "OFF") return;
        held = true;
        clearTimeout(returnTimer);
        lamp.setState("ACTIVE", now());
      } else if (e.key === "o" || e.key === "O") {      // switch off / on
        clearTimeout(returnTimer); held = false;
        if (lamp.getState() === "OFF") { lamp.setState("IDLE", now()); }
        else { lamp.setState("OFF", now()); }
      }
    });
    document.addEventListener("keyup", function (e) {
      if (!isSpace(e)) return;
      e.preventDefault();
      if (!held) return;
      held = false;
      clearTimeout(returnTimer);
      returnTimer = setTimeout(function () {
        if (lamp.getState() === "ACTIVE") lamp.setState("RETURNING", now());
      }, cfg.RETURN_DELAY_MS);
    });

    console.info("[Still, Life] test mode — Space: hold = ACTIVE, release = RETURNING after 3s · O: lamp off/on");
  } else {
    startLive();
  }

  /* ---------- live mode: follow the lamp through the server (F1, F4) ----------
     The server only says WHICH state the lamp is in. The brightness is moved here, with the same fade
     as the Arduino (lamp.js), so nothing needs to be streamed. */
  function startLive() {
    var be = null, last = null, joined = false;

    // Enter has just lit the lamp but the Arduino has not said so yet: the server still says OFF. Take it as IDLE.
    function eff(st) { return (st && lit && st.state === "OFF") ? { state: "IDLE", changedAt: st.changedAt, seenAt: st.seenAt } : st; }

    function connectionOf(st) {
      if (!st || !st.seenAt) return "away";
      if (be.serverNow() - st.seenAt > cfg.AWAY_AFTER_MS) return "away";
      return st.state === "OFF" ? "resting" : "here";
    }

    function update() {
      if (!be) return;
      var now = performance.now(), st = eff(last), conn = connectionOf(st);

      if (!joined) {                                  // first status: start from where the lamp is now
        joined = true;
        if (conn === "away" || !st) lamp.jumpTo("IDLE", 0, now);
        else lamp.jumpTo(st.state, Math.max(0, be.serverNow() - st.changedAt), now);
        return;
      }
      var cur = lamp.getState();
      if (conn === "away") {                          // no host: settle back to calm
        if (cur === "ACTIVE") lamp.setState("RETURNING", now);
        else if (cur === "OFF") lamp.setState("IDLE", now);
      } else if (st && st.state !== cur) {
        lamp.setState(st.state, now);
      }
    }

    function refresh() {
      return be.getStatus().then(function (st) { last = st; update(); }).catch(function () {})
        .then(function () { return be.getPower(); }).then(function (on) {
          if (Date.now() - litAt > 5000) { lit = on; update(); }     // not right after our own write: the read may be older than it
        }).catch(function () {});
    }

    liveUpdate = update;
    beReady = SL.createBackend(cfg);
    beReady.then(function (backend) {
      be = backend; SL.backend = backend;
      be.subscribe(function (msg) {
        if (msg.kind === "status" && msg.status) { last = msg.status; update(); }
        else if (msg.kind === "power") { lit = !!msg.on; update(); }
      });
      return refresh();
    }).then(function () {
      setInterval(update, 1000);                      // freshness changes with time, not only with messages
      setInterval(refresh, cfg.POLL_MS);              // in case a realtime message was missed
      document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
    }).catch(function (e) { console.warn("[Still, Life] server unavailable:", e); });
  }

  /* ---------- frame loop ---------- */
  function tick(t) {
    var b = lamp.brightness(t);
    layers.frame(t, b);
    creatures.brightness(b);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})(window.SL = window.SL || {});
