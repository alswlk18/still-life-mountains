/* Creature slots: the controller (which slot appears, when) and the renderer registry.
   A renderer is { create(slot, ctx) -> instance }, instance = { start(), setBrightness(b), stop(), destroy() }
   and optionally instance.onDone = fn set by the controller, called when a creature has finished.
   ctx = { container, config, reducedMotion }. Renderers live in js/creature-renderers.js.
   Only `placeholder` is implemented. image / layers / video are reserved: an unknown or unimplemented
   type falls back to placeholder with a console warning. */
(function (SL) {
  "use strict";

  SL.creatureRenderers = SL.creatureRenderers || {};
  var warned = {};

  var forcePlaceholder = false;                        // ?placeholder: draw every slot with the placeholder (tests, comparison)
  function rendererFor(slot) {
    var type = forcePlaceholder ? "placeholder" : slot && slot.render && slot.render.type;
    var r = SL.creatureRenderers[type];
    if (!r) {
      if (!warned[type]) { warned[type] = 1; console.warn("[Still, Life] unknown render.type '" + type + "' for slot '" + (slot && slot.id) + "': using placeholder"); }
      r = SL.creatureRenderers.placeholder;
    }
    return r;
  }

  // container: .creature-layer. opts: { cfg, isReduced, pinned: slot id or null }
  SL.initCreatures = function (container, opts) {
    var cfg = opts.cfg, isReduced = opts.isReduced;
    forcePlaceholder = !!opts.placeholder;
    var mountainId = null, pool = [], last = null;
    var inst = null, lit = false, gapTimer = null, active = false, pinned = opts.pinned || null;

    function clearTimer() { if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; } }

    function removeCurrent() {
      if (!inst) return;
      try { inst.stop(); } catch (e) {}
      try { inst.destroy(); } catch (e) {}
      inst = null; lit = false;
    }

    function choose() {
      if (!pool.length) return null;
      if (pinned) {                                      // ?creature=: always this one (when it belongs to this mountain)
        for (var k = 0; k < pool.length; k++) if (pool[k].id === pinned) return pool[k];
      }
      var s;
      do { s = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && s.id === last);
      return s;
    }

    function show() {
      clearTimer();
      if (!active || inst) return;
      var slot = choose();
      if (!slot) return;
      last = slot.id;
      var ctx = { container: container, config: cfg, reducedMotion: isReduced() };
      var mine;
      try {
        mine = rendererFor(slot).create(slot, ctx);
      } catch (e) {
        console.warn("[Still, Life] renderer failed for slot '" + slot.id + "':", e);
        return;
      }
      inst = mine; lit = false;
      mine.onDone = function () {                       // the creature has passed: rest, then another one
        if (inst !== mine) return;
        removeCurrent();
        clearTimer();
        if (active) gapTimer = setTimeout(show, cfg.CREATURE_GAP_MS);
      };
      mine.start();
      mine.setBrightness(0);
    }

    return {
      // the lamp went ACTIVE (call on every change into ACTIVE) / left it
      activate: function () { active = true; if (!inst && !gapTimer) show(); },
      deactivate: function () { active = false; clearTimer(); },
      // every frame
      brightness: function (b) {
        if (!inst) return;
        if (b > 0.001) lit = true;
        if (lit && b <= 0.001) { removeCurrent(); return; }       // brightness reached 0: clean up
        inst.setBrightness(b);
      },
      setMountain: function (id) {
        mountainId = id;
        removeCurrent(); clearTimer(); last = null;
        pool = id ? SL.data.slotsOf(id) : [];
      },
      // for tests
      current: function () { return inst; },
      lastId: function () { return last; },
      pool: function () { return pool; }
    };
  };
})(window.SL = window.SL || {});
