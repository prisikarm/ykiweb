/* The language of the page. English is written in the code and looked up by that text: tr("Task {i} of {n}", { i, n }).
   A translated page (/ar/, /ru/, ...) loads its strings.js first, made by tools/build_languages.py. Without a
   translation the text stays English. Finnish or Swedish, the language being learned, is a separate choice. */
(function () {
  "use strict";
  var S = window.YKITIE_STRINGS || {};
  var root = document.documentElement;
  var lang = root.lang || "en";
  var rtl = root.dir === "rtl";
  // Dates with the digits 0-9 and, in Persian, the calendar used in Finland
  var DATES = { en: "en-GB", ar: "ar-u-nu-latn", fa: "fa-IR-u-ca-gregory-nu-latn", hi: "hi-IN-u-nu-latn", ru: "ru-RU", uk: "uk-UA", es: "es-ES" };

  function own(k) { return Object.prototype.hasOwnProperty.call(S, k) ? S[k] : undefined; }
  function fill(text, vars) {
    return vars ? text.replace(/\{(\w+)\}/g, function (all, k) { return k in vars ? String(vars[k]) : all; }) : text;
  }
  window.ykitieI18n = {
    lang: lang,
    rtl: rtl,
    /** Folder of the shared files (assets, mock) seen from this page. */
    root: lang === "en" ? "" : "../",
    tr: function (en, vars) {
      var v = own(en);
      return fill(v === undefined ? en : v, vars);
    },
    /** For English that differs for one and several. The translation is looked up by `many` and has the forms its language needs. */
    trn: function (n, one, many, vars) {
      var v = own(many), all = { n: n };
      Object.keys(vars || {}).forEach(function (k) { all[k] = vars[k]; });
      if (v === undefined) return fill(n === 1 ? one : many, all);
      if (typeof v !== "string") v = v[new Intl.PluralRules(lang).select(n)] || v.other;
      return fill(v, all);
    },
    /** Keeps "3 / 8" and Finnish words in order inside a line that reads right to left. */
    ltr: function (text) { return rtl ? "\u2066" + text + "\u2069" : text; },
    date: function (d, options) {
      return d.toLocaleDateString(DATES[lang] || "en-GB", options)
        .replace(/[۰-۹]/g, function (x) { return String(x.charCodeAt(0) - 0x6f0); })
        .replace(/\s*[гр]\.$/, "");
    }
  };

  // The language menu closes with a click elsewhere or Escape
  function closeMenus(e) {
    if (e.type === "keydown" && e.key !== "Escape") return;
    document.querySelectorAll(".lang-menu[open]").forEach(function (m) { if (e.type === "keydown" || !m.contains(e.target)) m.open = false; });
  }
  document.addEventListener("click", closeMenus);
  document.addEventListener("keydown", closeMenus);
})();
