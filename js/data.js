/* Data loader: assets/mountains.json (4 mountains) and assets/creatures/creatures.json (12 slots).
   SL.data.ready resolves to { mountains, slots, byId, slotsOf(mountainId) }; it never rejects
   (a failed load gives empty lists and a console error). */
(function (SL) {
  "use strict";

  function getJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + " -> HTTP " + r.status);
      return r.json();
    });
  }

  var data = SL.data = { mountains: [], slots: [], order: {}, viewBox: [290, 130] };
  data.mountain = function (id) {
    for (var i = 0; i < data.mountains.length; i++) if (data.mountains[i].id === id) return data.mountains[i];
    return null;
  };
  data.slotsOf = function (mountainId) {
    return data.slots.filter(function (s) { return s.mountain === mountainId; });
  };
  // the slots of a mountain in the order given by creatures.json "order" (unlisted slots follow in file order)
  data.orderedSlotsOf = function (mountainId) {
    var all = data.slotsOf(mountainId), ids = (data.order && data.order[mountainId]) || [], out = [];
    ids.forEach(function (id) { for (var i = 0; i < all.length; i++) if (all[i].id === id && out.indexOf(all[i]) < 0) out.push(all[i]); });
    all.forEach(function (s) { if (out.indexOf(s) < 0) out.push(s); });
    return out;
  };
  data.slot = function (id) {
    for (var i = 0; i < data.slots.length; i++) if (data.slots[i].id === id) return data.slots[i];
    return null;
  };

  data.ready = Promise.all([
    getJson(SL.config.MOUNTAINS_LIST),
    getJson(SL.config.CREATURES_LIST)
  ]).then(function (r) {
    data.mountains = r[0].mountains || [];
    if (r[0].viewBox) data.viewBox = r[0].viewBox;
    data.slots = r[1].slots || [];
    data.order = r[1].order || {};
    return data;
  }).catch(function (e) {
    console.error("[Still, Life] data failed to load:", e);
    return data;
  });
})(window.SL = window.SL || {});
