window.SistemaNI = window.SistemaNI || {};

window.SistemaNI.CONFIG = {
  SUPABASE_URL: "https://ezdfclxbniqhakpzwgxm.supabase.co",
  SUPABASE_KEY: "sb_publishable_iet4vLnoMnTPAeIjN4DfWQ_UBivSvvL",
  CENTER_LAT: 13.4833,
  CENTER_LNG: -88.4667,
  DEFAULT_ZOOM: 14,
};

// Safe storage wrapper so local file:// never crashes if storage is restricted
window.SistemaNI.safeStorage = (function () {
  var memoryStore = {};
  try {
    var testKey = "__sni_test__";
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    return window.localStorage;
  } catch (e) {
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(memoryStore, k) ? memoryStore[k] : null; },
      setItem: function (k, v) { memoryStore[k] = String(v); },
      removeItem: function (k) { delete memoryStore[k]; }
    };
  }
})();
