/* YKItie cookie consent for Google Tag Manager (Consent Mode v2) and PostHog (assets/posthog.js).
   Defaults to "denied" in the page <head>; this shows the banner and records the visitor's choice. */
(function () {
  "use strict";
  var KEY = "ykitie-consent";
  // Set when the visitor accepts the banner that names PostHog. Someone who accepted the older banner (Google only) isn't counted there.
  var KEY_PH = "ykitie-consent-posthog";
  var banner = document.getElementById("consent");
  if (!banner) return;

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); localStorage.setItem(KEY_PH, v); } catch (e) { /* storage unavailable */ } }
  function readPosthog() { try { return localStorage.getItem(KEY_PH); } catch (e) { return null; } }

  function apply(choice) {
    if (typeof window.gtag === "function") {
      var v = choice === "granted" ? "granted" : "denied";
      // analytics + ad measurement only; ad personalization (remarketing) always stays denied
      window.gtag("consent", "update", { analytics_storage: v, ad_storage: v, ad_user_data: v });
    }
    window.dataLayer && window.dataLayer.push({ event: "consent_" + choice });
    if (window.ykitiePosthog) window.ykitiePosthog[choice === "granted" ? "on" : "off"]();
  }

  function show() { banner.hidden = false; requestAnimationFrame(function () { banner.classList.add("show"); }); }
  function hide() { banner.classList.remove("show"); setTimeout(function () { banner.hidden = true; }, 300); }

  banner.addEventListener("click", function (e) {
    var b = e.target.closest("[data-consent]");
    if (!b) return;
    var choice = b.dataset.consent;
    save(choice); apply(choice); hide();
  });

  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-cookie-settings]")) { e.preventDefault(); show(); }
  });

  if (!read()) show();
  if (window.ykitiePosthog) window.ykitiePosthog[read() === "granted" && readPosthog() === "granted" ? "on" : "off"]();
})();
