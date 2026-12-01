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

  var data = SL.data = { mountains: [], slots: [], viewBox: [290, 130] };
  data.mountain = function (id) {
    for (var i = 0; i < data.mountains.length; i++) if (data.mountains[i].id === id) return data.mountains[i];
    return null;
  };
  data.slotsOf = function (mountainId) {
    return data.slots.filter(function (s) { return s.mountain === mountainId; });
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
    return data;
  }).catch(function (e) {
    console.error("[Still, Life] data failed to load:", e);
    return data;
  });
})(window.SL = window.SL || {});
