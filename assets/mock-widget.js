/* A small link to the free mock test that stays in the corner of the page. Closing it hides it for good in this
   browser. It waits until the cookie banner is answered (see .mock-widget in styles.css). */
(function () {
  "use strict";
  var tr = window.ykitieI18n.tr;
  var KEY = "ykitie-mock-widget";
  try { if (localStorage.getItem(KEY) === "closed") return; } catch (e) { /* storage unavailable */ }

  function track(name) {
    if (window.ykitiePosthog) window.ykitiePosthog.event(name); // after consent only
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: name, title: name, event: true }); } catch (e) { /* never break the page for analytics */ }
  }

  var box = document.createElement("aside");
  box.className = "mock-widget";
  box.setAttribute("aria-label", tr("Free YKI mock test"));
  box.innerHTML =
    '<a href="mock-test.html"><span class="mw-icon" aria-hidden="true">📝</span>' +
    "<span><b>" + tr("Free YKI mock test") + "</b><small>" + tr("Finnish or Swedish") + "</small></span></a>" +
    '<button type="button" aria-label="' + tr("Close") + '">✕</button>';
  box.querySelector("a").addEventListener("click", function () { track("widget-mock-test"); });
  box.querySelector("button").addEventListener("click", function () {
    track("widget-mock-test-close");
    try { localStorage.setItem(KEY, "closed"); } catch (e) { /* storage unavailable */ }
    box.remove();
  });
  document.body.appendChild(box);
})();
