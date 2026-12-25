/* YKItie website statistics in PostHog (EU cloud), in the same project as the app.
   Nothing loads and nothing is stored until the visitor accepts in the cookie banner; assets/consent.js calls
   ykitiePosthog.on() and .off(). The project token is public by design. */
(function () {
  "use strict";
  var TOKEN = "phc_nEzPjKR3GNfJEGU4H8bo49nnKH3b5FjHtRE9ZtywbmPS";
  var API_HOST = "https://eu.i.posthog.com";
  var SCRIPT = "https://eu-assets.i.posthog.com/static/array.js";
  var LIVE = /^(www\.)?ykitie\.com$/.test(location.hostname); // never count local previews

  var on = false, loading = false, ready = false, queue = [];

  function start() {
    if (ready || loading) return;
    loading = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = SCRIPT;
    s.onload = function () {
      loading = false;
      if (!on || !window.posthog) return; // declined again while loading
      window.posthog.init(TOKEN, {
        api_host: API_HOST,
        ui_host: "https://eu.posthog.com",
        persistence: "localStorage",         // no cookies: the random ID is kept in the browser's storage
        person_profiles: "identified_only",  // visitors are never identified, so no profiles
        autocapture: false,                  // only the events we name; never form contents
        capture_pageview: true,
        capture_pageleave: true,
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        mask_personal_data_properties: true, // hides ad click IDs such as fbclid and gclid; utm_ tags are kept
        before_send: function (e) { return on ? e : null; } // after Decline nothing leaves, not even the page-leave event
      });
      ready = true;
      queue.splice(0).forEach(function (e) { send(e[0], e[1]); });
    };
    s.onerror = function () { loading = false; queue = []; }; // blocked: the site works the same without it
    document.head.appendChild(s);
  }

  function send(name, props) { window.posthog.capture(name, props, { send_instantly: true, transport: "sendBeacon" }); }

  window.ykitiePosthog = {
    on: function () {
      if (!LIVE || on) return;
      on = true;
      if (ready) window.posthog.set_config({ disable_persistence: false });
      else start();
    },
    off: function () {
      on = false; queue = [];
      try {
        // Forget the random ID, and stop PostHog from writing it back when the page closes.
        if (ready) { window.posthog.reset(); window.posthog.set_config({ disable_persistence: true }); }
        Object.keys(localStorage).forEach(function (k) { if (/^(__)?ph_/.test(k)) localStorage.removeItem(k); });
        Object.keys(sessionStorage).forEach(function (k) { if (/^(__)?ph_/.test(k)) sessionStorage.removeItem(k); });
      } catch (e) { /* storage unavailable */ }
    },
    // Same event names as in GoatCounter, except the store buttons: one event "store_clicked" with properties.
    event: function (name) {
      if (!on) return;
      var m = /^download-(ios|android)-(.+)$/.exec(name);
      var e = m ? ["store_clicked", { store: m[1] === "ios" ? "app_store" : "google_play", placement: m[2] }] : [name, {}];
      try { if (ready) send(e[0], e[1]); else queue.push(e); } catch (err) { /* never break the page for analytics */ }
    }
  };
})();
