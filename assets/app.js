/* YKItie landing page — small, dependency-free enhancements */
(function () {
  "use strict";
  var i18n = window.ykitieI18n, tr = i18n.tr, trn = i18n.trn; // the language of the page (assets/i18n.js)

  // ---------- Analytics (GoatCounter: free, cookie-free, GDPR-friendly) ----------
  // 1. Sign up at https://www.goatcounter.com and pick a code (this site uses "polku").
  // 2. Put that code here. Leave it empty to disable analytics entirely.
  var GOATCOUNTER_CODE = "polku";

  if (GOATCOUNTER_CODE) {
    var gc = document.createElement("script");
    gc.async = true;
    gc.src = "https://gc.zgo.at/count.js";
    gc.setAttribute("data-goatcounter", "https://" + GOATCOUNTER_CODE + ".goatcounter.com/count");
    document.head.appendChild(gc);
  }

  // Send a named event, e.g. "download-ios-hero", to GoatCounter, Google Tag Manager and (after consent) PostHog.
  function track(name, title) {
    if (window.ykitiePosthog) window.ykitiePosthog.event(name);
    // Google Tag Manager: every event is also pushed to the dataLayer as event "ykitie_event"
    // with event_name, e.g. { event: "ykitie_event", event_name: "download-ios-hero" }.
    try { if (window.dataLayer) window.dataLayer.push({ event: "ykitie_event", event_name: name, event_label: title || name }); } catch (e) {}
    try {
      if (window.goatcounter && typeof window.goatcounter.count === "function") {
        window.goatcounter.count({ path: name, title: title || name, event: true });
      }
    } catch (e) { /* never break the page for analytics */ }
  }
  window.ykitieTrack = track;

  // ---------- "Coming soon" toast for the placeholder store links ----------
  var toastEl = document.querySelector(".toast"), toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 3200);
  }

  // ---------- iPhone waitlist: saved by our relay on Cloudflare (relay/README.md in the app's repository) ----------
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var RELAY = LOCAL ? "http://127.0.0.1:8787" : "https://ykitie-relay.ykitie.workers.dev";
  // Cloudflare Turnstile (captcha) site key, the same as in mock.js. On localhost: Cloudflare's public test key.
  var CAPTCHA_KEY = LOCAL ? "1x00000000000000000000AA" : "0x4AAAAAAG-mwve3jLTsytC1";
  // The version of the consent text in index.html that people agree to. Raise it when that text changes.
  var WAITLIST_CONSENT = "v1";

  var dlg = document.getElementById("waitlist");
  var form = document.getElementById("wl-form");
  var canWaitlist = !!(dlg && typeof dlg.showModal === "function");

  function currentLang() {
    var b = document.querySelector('.lang-toggle button[aria-pressed="true"]');
    return b && b.dataset.lang === "sv" ? "Swedish" : "Finnish";
  }
  function setRadio(name, value) {
    var r = form.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (r) r.checked = true;
  }
  function showStep(step) {
    dlg.querySelectorAll("[data-step]").forEach(function (el) { el.hidden = el.dataset.step !== step; });
  }

  // The captcha loads only when the form opens.
  var captchaScript = null, captchaWidget = null, captchaToken = "";
  function loadCaptcha() {
    if (!captchaScript) {
      captchaScript = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.onload = function () { if (window.turnstile) resolve(window.turnstile); else reject(new Error("captcha")); };
        s.onerror = function () { captchaScript = null; s.remove(); reject(new Error("captcha")); };
        document.head.appendChild(s);
      });
    }
    return captchaScript;
  }
  var WL_ERRORS = {
    email: tr("Please enter a valid email address."),
    consent: tr("Please tick the box so we're allowed to email you."),
    wait: tr("Please wait for the security check, or complete it if it asks you to."),
    captcha: tr("The security check didn't work. Please try it again."),
    script: tr("The security check didn't load. Turn off your ad blocker for this page or check your connection, then reload the page."),
    limit: tr("Too many sign-ups from your network today. Please try again tomorrow."),
    other: tr("Something went wrong. Please try again in a moment.")
  };
  function wlError(kind) {
    var err = form.querySelector(".wl-error");
    err.textContent = kind ? WL_ERRORS[kind] : "";
    err.hidden = !kind;
    if (kind === "email") form.elements.email.setAttribute("aria-invalid", "true");
    else form.elements.email.removeAttribute("aria-invalid");
  }
  function showCaptcha() {
    loadCaptcha().then(function (t) {
      if (!dlg.open || captchaWidget !== null) return;
      captchaWidget = t.render(document.getElementById("wl-captcha"), {
        sitekey: CAPTCHA_KEY, action: "ios-waitlist", theme: "light", size: "flexible",
        callback: function (x) {
          captchaToken = x;
          if (form.querySelector(".wl-error").textContent === WL_ERRORS.wait) wlError(null);
        },
        "expired-callback": function () { captchaToken = ""; },
        "error-callback": function () { captchaToken = ""; wlError("captcha"); return true; }
      });
    }).catch(function () { if (dlg.open) wlError("script"); });
  }
  function removeCaptcha() {
    if (captchaWidget !== null) window.turnstile.remove(captchaWidget);
    captchaWidget = null;
    captchaToken = "";
  }

  function openWaitlist(source) {
    showStep("form");
    form.reset();
    setRadio("language", currentLang());
    form.elements.source.value = source;
    wlError(null);
    dlg.showModal();
    showCaptcha();
    track("waitlist-open-" + source, "Waitlist opened (" + source + ")");
  }

  if (dlg) {
    dlg.addEventListener("close", removeCaptcha);
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
      var pv = e.target.closest("[data-privacy]");
      if (pv) { e.preventDefault(); var n = document.getElementById("wl-privacy-note"); n.hidden = !n.hidden; }
    });
  }

  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = form.querySelector(".wl-submit"), email = form.elements.email;
      if (btn.disabled) return;
      if (!email.value.trim() || !email.checkValidity()) { wlError("email"); email.focus(); return; }
      if (!form.elements.consent.checked) return wlError("consent");
      if (!captchaToken) return wlError(captchaScript === null ? "script" : "wait");
      wlError(null);

      btn.disabled = true; btn.textContent = tr("Sending…");
      var language = form.elements.language.value;
      fetch(RELAY + "/web/waitlist", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.value.trim(), lang: language === "Swedish" ? "sv" : "fi", source: form.elements.source.value,
          consent: WAITLIST_CONSENT, captcha: captchaToken
        })
      })
        .then(function (r) {
          if (r.ok) return null;
          if (r.status === 429) return "limit";
          return r.json().then(function (x) { return x.error === "email" || x.error === "captcha" ? x.error : "other"; });
        })
        .catch(function () { return "other"; })
        .then(function (problem) {
          btn.disabled = false; btn.textContent = tr("Notify me at launch");
          if (problem) {
            // A captcha answer works only once
            captchaToken = "";
            if (captchaWidget !== null) window.turnstile.reset(captchaWidget);
            wlError(problem);
            return;
          }
          showStep("done");
          track("waitlist-signup", "Waitlist signup");
          track("waitlist-signup-" + language.toLowerCase() + "-ios");
          // Google Ads conversion: "Sign-up" (only after the relay saved the sign-up; the email itself is not sent)
          try {
            if (typeof window.gtag === "function") {
              window.gtag("event", "conversion", { send_to: "AW-18571950570/K1wkCIC1sLkdEOrz5ZdF", value: 1.0, currency: "EUR" });
            }
          } catch (e) { /* never break the signup for analytics */ }
        });
    });
  }

  document.addEventListener("click", function (e) {
    var store = e.target.closest("[data-store]");
    if (store) {
      var os = store.dataset.store, where = store.dataset.where || "page";
      track("download-" + os + "-" + where, "Download " + (os === "ios" ? "App Store" : "Google Play") + " (" + where + ")");
      // Google Ads conversion: "Google Play click"
      if (os === "android") {
        try {
          if (typeof window.gtag === "function") {
            window.gtag("event", "conversion", { send_to: "AW-18571950570/2968CIj0w9QdEOrz5ZdF", value: 1.0, currency: "EUR", transport_type: "beacon" });
          }
        } catch (e) { /* never break the link for analytics */ }
      }
      if (store.getAttribute("href") === "#") {
        e.preventDefault();
        if (canWaitlist) openWaitlist("download-" + os + "-" + where);
        else toast((os === "ios" ? "App Store" : "Google Play") + " " + tr("launch coming soon. Thanks for your interest!"));
      }
      return;
    }
    var w = e.target.closest("[data-waitlist]");
    if (w) {
      e.preventDefault();
      if (canWaitlist) openWaitlist(w.dataset.waitlist);
      else toast(tr("Launch updates by email are coming soon."));
      return;
    }
    var t = e.target.closest("[data-track]");
    if (t) {
      track(t.dataset.track);
      // The iPhone app isn't out yet, so iPhone visitors get the waitlist. Everyone else goes to the store buttons (#download).
      var waitForIos = canWaitlist && /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (waitForIos && t.dataset.track === "trial-click-pricing") { e.preventDefault(); openWaitlist("trial-pricing"); }
      if (waitForIos && t.dataset.track === "lifetime-click-pricing") { e.preventDefault(); openWaitlist("lifetime-pricing"); }
    }
  });

  // Hide the email link in browsers that can't open the form
  if (!canWaitlist) document.querySelectorAll(".notify-link, .text-link[data-waitlist]").forEach(function (el) { el.hidden = true; });

  // ---------- Finnish / Swedish content for the app screens ----------
  var T = {
    fi: {
      hello: "hei",
      greet: "Huomenta!",
      topic: "Asiointi virastossa",
      fcWord: "kirjasto",
      fcEx: "<b>Kirjasto</b> on auki tänään.",
      miniWord: "kirjasto",
      grTitle: "Partitiivi: kahvia, vettä, leipää",
      grText: tr("After numbers and words of amount, Finnish uses the partitive case: <b>kaksi kahvia</b>, <b>vähän vettä</b>."),
      grEx1: "Saisinko kaksi kahvia?",
      grEx2: "Haluan vähän vettä.",
      grEx3: "Ostan leipää ja maitoa.",
      bdA: "Haluan", bdB: "vähän", bdC: "vettä.",
      letters: "<span>ä</span><span>ö</span><span>y</span><span>aa</span><span>kk</span>",
      rdTitle: "Uusi työpaikka",
      rdText: "Mari aloitti uudessa työpaikassa maanantaina. Toimisto on lähellä <mark>rautatieasemaa</mark>, joten hän kulkee töihin junalla. Kollegat ovat ystävällisiä, ja lounas syödään yhdessä kello yksitoista.",
      rdPopW: "rautatieasema",
      rdQ: "Miten Mari kulkee töihin?",
      rdA: "Bussilla", rdB: "Junalla", rdC: "Pyörällä",
      tapA: "Toimisto on lähellä", tapW: "rautatieasemaa", tapM: "rautatieasema = " + tr("railway station"),
      lsTitle: "Soitto lääkäriasemalle",
      lsQ: "Milloin Ainon aika on?",
      lsA: "Maanantaina", lsB: "Torstaina", lsC: "Perjantaina",
      spMarked: '<span class="ok">Missä</span> <span class="ok">on</span> <span class="bad">lähin</span> <span class="ok">apteekki?</span>',
      spRetry: "lähin",
      spLine2: "Se on aseman vieressä.",
      spLine3: "Kiitos avusta!",
      rpAino: "Hei! Miten voin auttaa?",
      rpMe: "Tarvitsen jotain päänsärkyyn.",
      rpAino2: "Onko sinulla reseptiä?",
      wrText: "Hei! Suihku ei toimi <s>meidän</s> <ins>meidän asunnossa</ins>. Vesi on kylmä. Milloin <s>korjaaja</s> <ins>huoltomies</ins> voi tulla? Olen kotona <s>maanantai</s> <ins>maanantaina</ins>."
    },
    sv: {
      hello: "hej",
      greet: "God morgon!",
      topic: "Att uträtta ärenden",
      fcWord: "bibliotek",
      fcEx: "<b>Biblioteket</b> är öppet i dag.",
      miniWord: "bibliotek",
      grTitle: "Mängd: två kaffe, lite vatten",
      grText: tr("After numbers and words of amount, Swedish uses the noun without an article: <b>två kaffe</b>, <b>lite vatten</b>."),
      grEx1: "Kan jag få två kaffe?",
      grEx2: "Jag vill ha lite vatten.",
      grEx3: "Jag köper bröd och mjölk.",
      bdA: "Jag vill ha", bdB: "lite", bdC: "vatten.",
      letters: "<span>å</span><span>ä</span><span>ö</span><span>sj</span><span>tj</span>",
      rdTitle: "Ett nytt jobb",
      rdText: "Mari började på ett nytt jobb i måndags. Kontoret ligger nära <mark>järnvägsstationen</mark>, så hon åker tåg till jobbet. Kollegorna är vänliga och de äter lunch tillsammans klockan elva.",
      rdPopW: "järnvägsstation",
      rdQ: "Hur tar sig Mari till jobbet?",
      rdA: "Med buss", rdB: "Med tåg", rdC: "Med cykel",
      tapA: "Kontoret ligger nära", tapW: "järnvägsstationen", tapM: "järnvägsstation = " + tr("railway station"),
      lsTitle: "Samtal till hälsocentralen",
      lsQ: "När är Ainos tid?",
      lsA: "På måndag", lsB: "På torsdag", lsC: "På fredag",
      spMarked: '<span class="ok">Var</span> <span class="ok">ligger</span> <span class="bad">närmaste</span> <span class="ok">apotek?</span>',
      spRetry: "närmaste",
      spLine2: "Det ligger bredvid stationen.",
      spLine3: "Tack för hjälpen!",
      rpAino: "Hej! Hur kan jag hjälpa dig?",
      rpMe: "Jag behöver något mot huvudvärk.",
      rpAino2: "Har du ett recept?",
      wrText: "Hej! Duschen fungerar inte <s>i vår</s> <ins>i vår lägenhet</ins>. Vattnet är kallt. När kan <s>reparatören</s> <ins>fastighetsskötaren</ins> komma? Jag är hemma <s>måndag</s> <ins>på måndag</ins>."
    }
  };

  function setLang(lang) {
    var dict = T[lang] || T.fi;
    document.querySelectorAll("[data-t]").forEach(function (el) {
      var key = el.getAttribute("data-t");
      if (dict[key] != null) el.innerHTML = dict[key];
    });
    document.querySelectorAll(".lang-toggle button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    });
    try { localStorage.setItem("ykitie-lang", lang); } catch (e) { /* storage unavailable */ }
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-lang]");
    if (!t) return;
    e.preventDefault();
    setLang(t.dataset.lang);
    track("lang-" + t.dataset.lang, "Language toggle: " + (t.dataset.lang === "sv" ? "Swedish" : "Finnish"));
  });

  // ---------- Generated mockup details ----------
  // Audio waveform
  document.querySelectorAll(".wave").forEach(function (w) {
    var n = +w.dataset.bars || 36, on = +w.dataset.on || 0.4, html = "";
    for (var i = 0; i < n; i++) {
      var h = 18 + Math.round(Math.abs(Math.sin(i * 1.7) * 0.6 + Math.sin(i * 0.43) * 0.4) * 82);
      html += '<i class="' + (i / n < on ? "on" : "") + '" style="height:' + h + '%"></i>';
    }
    w.innerHTML = html;
  });

  // Live speaking equaliser
  document.querySelectorAll(".livewave").forEach(function (w) {
    var n = +w.dataset.live || 14, html = "";
    for (var i = 0; i < n; i++) {
      var h = 30 + Math.round(Math.abs(Math.sin(i * 1.3)) * 70);
      html += '<i style="height:' + h + '%;animation-delay:-' + (i * 0.13).toFixed(2) + 's"></i>';
    }
    w.innerHTML = html;
  });

  // Study streak heatmap (one missed day)
  document.querySelectorAll(".heat").forEach(function (w) {
    var n = +w.dataset.heat || 42, html = "";
    for (var i = 0; i < n; i++) {
      var lvl = i === 17 ? "" : "l" + (1 + ((i * 7 + 3) % 5 > 1 ? ((i * 5) % 3) : 0));
      if (i > n - 8 && lvl) lvl = "l3";
      html += '<i class="' + lvl + '"></i>';
    }
    w.innerHTML = html;
  });

  // ---------- Hero phones: on narrow screens they scroll sideways; start on the Today screen ----------
  var heroStage = document.querySelector(".hero-stage"), heroCenter = heroStage && heroStage.querySelector(".phone.center");
  if (heroStage && heroCenter && heroStage.scrollWidth > heroStage.clientWidth) {
    var sr = heroStage.getBoundingClientRect(), cr = heroCenter.getBoundingClientRect();
    heroStage.scrollLeft += (cr.left + cr.width / 2) - (sr.left + sr.width / 2);
  }

  // ---------- Lesson step switcher ----------
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".seg [data-step]"));
  var stage = document.querySelector(".sc-stage");
  var autoTimer = null, userPicked = false;
  function showLessonStep(step, focus) {
    tabs.forEach(function (b) {
      var on = b.dataset.step === step;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) {
        if (stage) stage.style.setProperty("--stage-c", getComputedStyle(b).getPropertyValue("--c"));
        if (focus) b.focus();
        // keep the active tab visible when the bar scrolls sideways on phones
        var bar = b.parentNode;
        if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: "smooth" });
      }
    });
    document.querySelectorAll(".sc-panel").forEach(function (p) { p.hidden = p.dataset.panel !== step; });
    document.querySelectorAll(".sc-stage [data-step-screen]").forEach(function (p) { p.classList.toggle("active", p.dataset.stepScreen === step); });
  }
  function stopAuto() { clearInterval(autoTimer); autoTimer = null; }
  if (tabs.length) {
    tabs.forEach(function (b, i) {
      b.addEventListener("click", function () { userPicked = true; stopAuto(); showLessonStep(b.dataset.step); });
      b.addEventListener("keydown", function (e) {
        var d = (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0) * (i18n.rtl ? -1 : 1);
        if (!d) return;
        e.preventDefault(); userPicked = true; stopAuto();
        showLessonStep(tabs[(i + d + tabs.length) % tabs.length].dataset.step, true);
      });
    });
    showLessonStep(tabs[0].dataset.step);
    // Gently cycle through the steps while the section is on screen, until the visitor picks one
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var showcase = document.querySelector(".showcase");
    if (!reduce && showcase && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting && !userPicked && !autoTimer) {
            autoTimer = setInterval(function () {
              var cur = tabs.findIndex(function (b) { return b.getAttribute("aria-selected") === "true"; });
              showLessonStep(tabs[(cur + 1) % tabs.length].dataset.step);
            }, 6000);
          } else if (!en.isIntersecting) stopAuto();
        });
      }, { threshold: 0.5 }).observe(showcase);
    }
  }

  // ---------- Daily time → course length ----------
  // 30 min = 1 new lesson a day, 45 = 1.5, 60+ = 2 (the cap); 182 lessons in the course.
  var range = document.getElementById("pace-range");
  function fmtMin(m) {
    if (m < 60) return tr("{m} min", { m: m });
    var h = Math.floor(m / 60), r = m % 60;
    return r ? tr("{h} h {m} min", { h: h, m: r }) : trn(h, "{n} hour", "{n} hours");
  }
  function setAll(sel, text) { document.querySelectorAll(sel).forEach(function (el) { el.textContent = text; }); }
  function updatePace() {
    var m = +range.value;
    var perDay = Math.min(2, m / 30);
    var weeks = 182 / (perDay * 7);
    var weeksTxt = String(Math.round(weeks * 2) / 2).replace(".5", "½");
    var done = new Date(); done.setDate(done.getDate() + Math.round(weeks * 7));
    setAll("[data-pace-min]", fmtMin(m));
    setAll("[data-pace-weeks]", weeksTxt);
    document.querySelectorAll("[data-pace-date]").forEach(function (el) {
      el.textContent = el.closest(".phone")
        ? i18n.date(done, { day: "numeric", month: "short", year: "numeric" })
        : i18n.date(done, { month: "short", year: "numeric" });
    });
    var lessons = String(perDay).replace(".5", "½");
    setAll("[data-pace-lessons]", lessons);
    var extra = Math.max(0, m - 60);
    var note = document.querySelector(".pace-res [data-pace-lessons] + small");
    if (note) note.textContent = (perDay === 1 ? tr("new lesson a day") : tr("new lessons a day")) + (extra ? " " + tr("+ {m} min practice", { m: extra }) : "");
    range.style.setProperty("--fill", ((m - 30) / 90 * 100) + "%");
    range.setAttribute("aria-valuetext", tr("{time}, about {weeks} weeks to finish the course", { time: fmtMin(m), weeks: weeksTxt }));
  }
  if (range) {
    range.addEventListener("input", updatePace);
    range.addEventListener("change", function () { track("pace-" + range.value, "Daily time slider: " + range.value + " min"); });
    updatePace();
  }

  // "Ready by" = six months from today
  var ready = new Date(); ready.setMonth(ready.getMonth() + 6);
  var readyStr = i18n.date(ready, { month: "long", year: "numeric" });
  T.fi.readyBy = T.sv.readyBy = readyStr;

  var y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();

  // Initial language (remembered per visitor)
  var saved = "fi";
  try { saved = localStorage.getItem("ykitie-lang") || "fi"; } catch (e) { /* ignore */ }
  setLang(saved);

  // ---------- Reveal on scroll ----------
  var els = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    els.forEach(function (el) { io.observe(el); });
  } else {
    els.forEach(function (el) { el.classList.add("in"); });
  }
})();
