/* YKItie free web mock test. The tests are mock/<language>.json, built by content/tools/build_web_mock.py
   in the app's repository. In those files the key "fi" means "the language being learned", in Swedish too. */
(function () {
  "use strict";

  const { tr, trn, ltr, root: ROOT, lang: PAGE_LANG, rtl } = window.ykitieI18n; // the language of the page (assets/i18n.js)
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const RELAY = LOCAL ? "http://127.0.0.1:8787" : "https://ykitie-relay.ykitie.workers.dev";
  // Cloudflare Turnstile (captcha) site key. On localhost: Cloudflare's public test key, which always passes.
  const CAPTCHA_KEY = LOCAL ? "1x00000000000000000000AA" : "0x4AAAAAAG-mwve3jLTsytC1";
  // The version of the marketing text in mock-test.html that people agree to. Raise it when that text changes.
  const CONSENT = "v1";
  const PARTS = ["reading", "listening", "writing", "speaking"];
  const LABELS = { reading: tr("Reading"), listening: tr("Listening"), writing: tr("Writing"), speaking: tr("Speaking") };
  const NAMES = {
    fi: { reading: "Luetun ymmärtäminen", listening: "Kuullun ymmärtäminen", writing: "Kirjoittaminen", speaking: "Puhuminen" },
    sv: { reading: "Läsförståelse", listening: "Hörförståelse", writing: "Skriva", speaking: "Tala" },
  };
  const LETTERS = { fi: ["ä", "ö", "Ä", "Ö"], sv: ["å", "ä", "ö", "Å", "Ä", "Ö"] };

  const $ = (id) => document.getElementById(id);
  const home = $("home"), exam = $("exam");

  /** Builds an element. Text always goes in as text, never as HTML. */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return el;
  }
  const words = (t) => t.trim().split(/\s+/).filter(Boolean).length;
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  /* ---------- Statistics: GoatCounter (no cookies), the dataLayer and PostHog, like assets/app.js ---------- */
  if (!LOCAL) {
    document.head.append(h("script", { async: true, src: "https://gc.zgo.at/count.js", "data-goatcounter": "https://polku.goatcounter.com/count" }));
  }
  function track(name) {
    if (window.ykitiePosthog) window.ykitiePosthog.event(name); // after consent only
    try { if (window.dataLayer) window.dataLayer.push({ event: "ykitie_event", event_name: name, event_label: name }); } catch (e) { /* statistics must never break the test */ }
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: name, title: name, event: true }); } catch (e) { /* same */ }
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-event]");
    if (a) track(a.dataset.event);
  });

  /* ---------- Saved answers: only in this browser ---------- */
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: keep going without saving */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* same */ } },
  };
  let lang = store.get("ykitie-mock-lang") === "sv" ? "sv" : "fi";
  const wanted = new URLSearchParams(location.search).get("lang");
  if (wanted === "fi" || wanted === "sv") lang = wanted;
  const tests = {};
  const saved = { fi: store.get("ykitie-mock-fi") || {}, sv: store.get("ykitie-mock-sv") || {} };
  const save = () => store.set(`ykitie-mock-${lang}`, saved[lang]);
  /** Speaking answers: object URLs of recordings, kept in memory only. */
  const recordings = { fi: [], sv: [] };
  const said = { fi: [], sv: [] }; // the same answers as text, once the learner has asked for it
  function forgetRecordings(l) { recordings[l].forEach((u) => u && URL.revokeObjectURL(u)); recordings[l] = []; said[l] = []; }

  /** Puts the English of a test (questions, tasks, checklists) into the language of the page. */
  function translated(node, words) {
    if (Array.isArray(node)) node.forEach((x) => translated(x, words));
    else if (node && typeof node === "object") {
      if (node.checklist) node.rubric = node.checklist.slice(); // the AI gets it in English
      for (const [k, v] of Object.entries(node)) {
        if (k === "rubric") continue;
        if (k === "checklist") node[k] = v.map((x) => words[x] || x);
        else if (typeof v !== "string") translated(v, words);
        else if (k === "en" || k.endsWith("_en")) node[k] = words[v] || v;
      }
    }
    return node;
  }

  async function loadTest(l) {
    if (!tests[l]) {
      const get = async (file) => {
        const res = await fetch(`${ROOT}mock/${file}`);
        if (!res.ok) throw new Error(`mock/${file}: ${res.status}`);
        return res.json();
      };
      const [test, words] = await Promise.all([get(`${l}.json`), PAGE_LANG === "en" ? {} : get(`${PAGE_LANG}/${l}.json`)]);
      tests[l] = translated(test, words);
    }
    return tests[l];
  }

  function ask(title, text, yes, no) {
    const d = $("ask"), [bNo, bYes] = d.querySelectorAll("button");
    $("ask-title").textContent = title;
    $("ask-text").textContent = text;
    bYes.textContent = yes;
    bNo.textContent = no;
    return new Promise((resolve) => {
      let answer = false;
      bYes.onclick = () => { answer = true; d.close(); };
      bNo.onclick = () => d.close();
      d.onclose = () => resolve(answer);
      d.showModal();
    });
  }

  /* ---------- Email and captcha, before the first part. The relay answers with a pass for 30 days. ---------- */
  let pass = store.get("ykitie-mock-pass");
  const hasPass = () => !!pass && pass.expires > Date.now();
  function forgetPass() { pass = null; store.del("ykitie-mock-pass"); }

  let captchaScript = null;
  function loadCaptcha() {
    if (!captchaScript) {
      captchaScript = new Promise((resolve, reject) => {
        const s = h("script", { src: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" });
        s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("captcha")));
        s.onerror = () => { captchaScript = null; s.remove(); reject(new Error("captcha")); };
        document.head.append(s);
      });
    }
    return captchaScript;
  }

  const GATE_ERRORS = {
    email: tr("Please check your email address."),
    wait: tr("Please wait for the security check, or complete it if it asks you to."),
    captcha: tr("The security check didn't work. Please try it again."),
    script: tr("The security check didn't load. Turn off your ad blocker for this page or check your connection, then reload the page."),
    limit: tr("Too many sign-ups from your network today. Please try again tomorrow."),
    other: tr("Something went wrong on our side. Please try again in a moment."),
  };
  /** Asks for the email. Resolves to true when the visitor has a pass, false if they close the form. */
  function gate() {
    if (hasPass()) return Promise.resolve(true);
    const d = $("gate"), form = $("gate-form"), error = $("gate-error"), send = $("gate-send"), box = $("gate-captcha");
    const say = (k) => { error.textContent = k ? GATE_ERRORS[k] : ""; error.hidden = !k; form.email.setAttribute("aria-invalid", String(k === "email")); };
    let token = "", widget = null, open = true;
    say(null);
    return new Promise((resolve) => {
      d.onclose = () => {
        open = false;
        if (widget !== null) window.turnstile.remove(widget);
        box.replaceChildren();
        resolve(hasPass());
      };
      $("gate-close").onclick = () => d.close();
      form.email.oninput = () => { if (error.textContent === GATE_ERRORS.email) say(null); };
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (send.disabled) return;
        const email = form.email.value.trim();
        if (!email || !form.email.checkValidity()) { say("email"); form.email.focus(); return; }
        if (!token) { say(widget === null ? "script" : "wait"); return; }
        say(null);
        send.disabled = true;
        const marketing = form.marketing.checked;
        let problem = null;
        try {
          const res = await fetch(`${RELAY}/web/start`, {
            method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
            body: JSON.stringify({ email, marketing, consent: CONSENT, lang, captcha: token }),
          });
          const r = await res.json();
          if (res.ok) {
            pass = { pass: r.pass, expires: r.expires };
            store.set("ykitie-mock-pass", pass);
            store.del("ykitie-mock-checks"); store.del("ykitie-mock-spoken-checks"); // perhaps another person; the relay knows
            track(`mock-signup-${marketing ? "marketing" : "only"}`);
            // Google Ads conversion: "Mock test sign-up" (only after the relay accepted the email; the email itself is not sent)
            try {
              if (typeof window.gtag === "function") {
                window.gtag("event", "conversion", { send_to: "AW-18571950570/Z-eVCIX0w9QdEOrz5ZdF", value: 1.0, currency: "EUR" });
              }
            } catch (e) { /* never break the sign-up for analytics */ }
          } else problem = res.status === 429 ? "limit" : r.error === "email" || r.error === "captcha" ? r.error : "other";
        } catch (err) { problem = "other"; }
        send.disabled = false;
        if (!open) return;
        if (!problem) { form.reset(); d.close(); return; }
        token = ""; // a captcha answer works only once
        window.turnstile.reset(widget);
        say(problem);
      };
      d.showModal();
      form.email.focus();
      loadCaptcha().then((t) => {
        if (!open) return;
        widget = t.render(box, {
          sitekey: CAPTCHA_KEY, action: "mock-start", theme: "light", size: "flexible",
          callback: (x) => { token = x; if (error.textContent === GATE_ERRORS.wait) say(null); },
          "expired-callback": () => { token = ""; },
          "error-callback": () => { token = ""; say("captcha"); return true; },
        });
      }).catch(() => { if (open) say("script"); });
    });
  }

  /* ---------- Sound: one audio element, so that Safari keeps allowing it to play ---------- */
  const audio = new Audio();
  audio.preload = "auto";
  let soundId = 0;
  /** Plays a file. Calls onEnd at the end, or onError if it can't be played. */
  function play(src, { onEnd, onError, onTime }) {
    const id = ++soundId;
    const mine = (f) => () => { if (id === soundId && f) f(); };
    audio.onended = mine(() => { soundId++; onEnd(); });
    const failed = mine(() => { soundId++; audio.pause(); onError(); });
    audio.onerror = failed;
    audio.ontimeupdate = mine(() => { if (onTime && audio.duration) onTime(audio.currentTime / audio.duration); });
    audio.src = src;
    audio.play().catch(failed);
  }
  function stopSound() { soundId++; audio.pause(); }

  let ctx = null;
  function audioContext() {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!ctx && C) ctx = new C();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function beep(freq) {
    const c = audioContext();
    if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.18, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.35);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.35);
  }

  /* ---------- The frame around every test screen ---------- */
  let cleanup = []; // run when the screen changes: timers, sound, microphone
  const onLeave = (f) => cleanup.push(f);
  function leaveScreen() { const c = cleanup; cleanup = []; c.forEach((f) => f()); }

  let zoom = 1;
  function setZoom(d) {
    zoom = Math.min(1.5, Math.max(0.9, Math.round((zoom + d) * 10) / 10));
    exam.style.setProperty("--zoom", zoom);
  }

  /** Draws a full-screen page. Returns its body, clock and bottom bar. */
  function frame(kind, { sub, onExit, clock, split } = {}) {
    const clockEl = clock ? h("div", { class: "ex-clock", role: "timer", "aria-label": tr("Time left") }) : null;
    const body = h("main", { class: `ex-body${split ? " split" : ""}` });
    const nav = h("nav", { class: "ex-nav", "aria-label": tr("Test pages") });
    exam.style.setProperty("--part", `var(--${kind})`);
    exam.replaceChildren(
      h("header", { class: "ex-top" },
        h("div", { class: "ex-name" }, h("span", { lang }, NAMES[lang][kind]), h("small", {}, sub || LABELS[kind])),
        clockEl,
        h("button", { type: "button", class: "ex-tool ex-zoom", "aria-label": tr("Smaller text"), onclick: () => setZoom(-0.1) }, "A−"),
        h("button", { type: "button", class: "ex-tool ex-zoom", "aria-label": tr("Larger text"), onclick: () => setZoom(0.1) }, "A+"),
        h("button", { type: "button", class: "ex-tool", onclick: onExit || showHome }, tr("Exit"))),
      body, nav);
    exam.hidden = false;
    home.hidden = true;
    document.body.classList.add("in-exam");
    return { body, nav, clock: clockEl };
  }
  function focusHeading(body) {
    const t = body.querySelector("h1, h2");
    if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); }
    body.scrollTop = 0;
  }
  const button = (label, onclick, cls) => h("button", { type: "button", class: `m-btn${cls ? ` ${cls}` : ""}`, onclick }, label);

  /* ---------- Start page ---------- */
  const pages = (kind, part) => (kind === "reading" ? part.texts : kind === "listening" ? part.clips : part.tasks);
  const questionCount = (kind, part) => pages(kind, part).reduce((n, p) => n + p.questions.length, 0);
  const speakingMinutes = (part) => Math.ceil(part.tasks.reduce((n, t) => n + t.prep_seconds + t.answer_seconds + 15, 0) / 60);

  const mins = (n) => trn(n, "{n} minute", "{n} minutes");
  function partInfo(kind, part) {
    if (kind === "writing") return [mins(part.minutes), trn(part.tasks.length, "{n} text", "{n} texts"), tr("AI correction")].join(" · ");
    if (kind === "speaking") return [trn(speakingMinutes(part), "About {n} minute", "About {n} minutes"), trn(part.tasks.length, "{n} task", "{n} tasks"), canTranscribe() && tr("AI correction")].filter(Boolean).join(" · ");
    return [mins(part.minutes), trn(questionCount(kind, part), "{n} question", "{n} questions")].join(" · ");
  }

  async function showHome() {
    leaveScreen();
    exam.hidden = true;
    exam.replaceChildren();
    home.hidden = false;
    document.body.classList.remove("in-exam");
    for (const b of document.querySelectorAll(".m-lang button")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    const box = $("parts"), l = lang;
    let test;
    try { test = await loadTest(l); } catch (e) {
      if (l !== lang) return;
      box.replaceChildren(h("p", {}, tr("The test didn't load. Check your connection. ")), button(tr("Try again"), showHome));
      return;
    }
    if (l !== lang) return; // another language was chosen while this one was loading
    box.replaceChildren(...PARTS.map((kind) => {
      const s = saved[lang][kind];
      const status = s && s.done
        ? (s.score !== undefined ? tr("Done: {score}. See your answers", { score: ltr(`${s.score} / ${s.max}`) }) : tr("Done. See your answers"))
        : s ? tr("Continue") : tr("Start");
      return h("button", { type: "button", class: "m-part", style: `--part: var(--${kind})`, onclick: () => openPart(kind) },
        h("strong", {}, LABELS[kind]), h("span", { lang }, NAMES[lang][kind]), h("span", {}, partInfo(kind, test.parts[kind])),
        h("span", { class: "go" }, `${status} ${rtl ? "←" : "→"}`));
    }));
    $("reset").hidden = !PARTS.some((k) => saved[lang][k]);
    showPoll();
  }

  /** One question after a finished part: is there a wish for the course on a computer? */
  function showPoll() {
    const box = $("poll");
    const answered = store.get("ykitie-mock-poll");
    const anyDone = ["fi", "sv"].some((l) => PARTS.some((k) => saved[l][k] && saved[l][k].done));
    box.hidden = !anyDone || !!answered;
    if (box.hidden) return;
    const answer = (v) => () => {
      store.set("ykitie-mock-poll", v);
      track(`mock-want-web-${v}`);
      box.replaceChildren(h("span", {}, tr("Thanks, that helps us decide what to build next.")));
    };
    box.replaceChildren(h("span", {}, tr("Would you use the whole YKItie course on a computer?")),
      h("div", {}, button(tr("Yes"), answer("yes")), button(tr("No, a phone is fine"), answer("no"), "ghost")));
  }

  document.querySelector(".m-lang").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-lang]");
    if (!b || b.dataset.lang === lang) return;
    lang = b.dataset.lang;
    store.set("ykitie-mock-lang", lang);
    showHome();
  });
  $("reset").addEventListener("click", async () => {
    if (!(await ask(tr("Delete your answers?"), lang === "sv" ? tr("This deletes your Swedish answers and results from this browser.") : tr("This deletes your Finnish answers and results from this browser."), tr("Delete"), tr("Keep them")))) return;
    saved[lang] = {};
    store.del(`ykitie-mock-${lang}`);
    forgetRecordings(lang);
    showHome();
  });

  /* ---------- Opening a part ---------- */
  const RULES = {
    reading: [tr("Each text has its own page. You can go back and change your answers."), tr("No dictionary or translator, as in the real test.")],
    listening: [tr("Use headphones if you can."), tr("You can play each recording twice. You can't pause it."), tr("Read the questions before you press play.")],
    writing: [tr("Write all three texts. You can move between them."), tr("When you finish, AI can correct each text for you."), tr("There is no spell-check, and no dictionary or translator."), tr("Letters such as ä and ö have their own buttons if your keyboard doesn't have them.")],
    speaking: [tr("Find a quiet place and use headphones with a microphone if you can."), tr("Each task gives you time to prepare, then time to speak. A sound tells you when to start and stop."), tr("You can't go back to an earlier task."), tr("Your answers are recorded only in this browser tab, so that you can listen to them afterwards.")],
  };

  async function openPart(kind) {
    if (saved[lang][kind] && saved[lang][kind].done) return REVIEW[kind]();
    if (!(await gate())) return showHome();
    const s = saved[lang][kind];
    leaveScreen();
    const part = tests[lang].parts[kind];
    const { body, nav } = frame(kind);
    const mic = kind === "speaking" ? micCheck() : null;
    body.append(h("div", { class: "ex-in" },
      h("h1", { lang }, NAMES[lang][kind]),
      h("p", { lang }, part.instructions_fi),
      h("div", { class: "ex-card" },
        h("p", {}, h("strong", {}, partInfo(kind, part))),
        h("ul", { class: "ex-list" }, RULES[kind].map((r) => h("li", {}, r)),
          kind !== "speaking" && h("li", {}, tr("The clock starts when you begin. If you leave, it stops and your answers are kept.")))),
      mic));
    nav.append(h("div", { class: "ex-tabs" }), button(s ? tr("Continue ({time} left)", { time: mmss(s.left) }) : tr("Begin"), () => {
      audioContext(); // allowed because this is a click
      if (!s) track(`mock-start-${kind}-${lang}`);
      if (kind === "speaking") runSpeaking(); else runTimed(kind);
    }));
    focusHeading(body);
  }

  /* ---------- Reading, listening and writing: pages with one shared clock ---------- */
  function runTimed(kind) {
    leaveScreen();
    const part = tests[lang].parts[kind];
    const list = pages(kind, part);
    const all = saved[lang];
    const s = all[kind] || (all[kind] = {
      left: part.minutes * 60, page: 0,
      ...(kind === "writing" ? { texts: list.map(() => "") } : { answers: list.map((p) => p.questions.map(() => null)) }),
      ...(kind === "listening" ? { plays: list.map(() => 0) } : {}),
    });
    save();

    const deadline = Date.now() + s.left * 1000;
    let clock = null, asking = false;
    const tick = () => {
      s.left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      if (clock) { clock.textContent = mmss(s.left); clock.classList.toggle("low", s.left <= 300); }
      if (s.left === 0) { if (asking) $("ask").close(); finish(); }
    };
    const timer = setInterval(tick, 500);
    const saver = setInterval(save, 5000);
    window.addEventListener("pagehide", save);
    onLeave(() => { clearInterval(timer); clearInterval(saver); window.removeEventListener("pagehide", save); stopSound(); save(); });

    const isDone = (i) => (kind === "writing" ? words(s.texts[i]) >= list[i].min_words : s.answers[i].every((a) => a !== null));

    function finish() {
      if (s.done) return;
      s.done = true;
      if (kind === "writing") s.ticks = list.map((t) => t.checklist.map(() => false));
      else {
        s.max = questionCount(kind, part);
        s.score = list.reduce((n, p, i) => n + p.questions.filter((q, j) => s.answers[i][j] === q.answer).length, 0);
      }
      save();
      finished(kind);
      REVIEW[kind]();
    }

    async function askFinish() {
      let text;
      if (kind === "writing") {
        const short = list.filter((t, i) => !isDone(i)).length;
        text = `${short ? `${trn(short, "{n} text is shorter than asked.", "{n} texts are shorter than asked.")} ` : ""}${tr("You can't change your texts after this.")}`;
      } else {
        const open = s.answers.flat().filter((a) => a === null).length;
        text = `${open ? `${trn(open, "{n} question is still unanswered.", "{n} questions are still unanswered.")} ` : ""}${tr("You can't change your answers after this.")}`;
      }
      asking = true;
      const yes = await ask(tr("Finish this part?"), text, tr("Finish"), tr("Keep going"));
      asking = false;
      if (yes) finish();
    }

    function show(i) {
      stopSound();
      s.page = i;
      save();
      const name = (j) => (kind === "listening" ? tr("Recording {i}", { i: j + 1 }) : tr("Text {i}", { i: j + 1 }));
      const n = list.length;
      const f = frame(kind, { sub: kind === "listening" ? tr("Recording {i} of {n}", { i: i + 1, n }) : tr("Text {i} of {n}", { i: i + 1, n }), clock: true, split: kind === "reading" });
      clock = f.clock;
      tick();
      if (s.done) return; // the time ran out on this very tick
      const tabs = list.map((_, j) => h("button", { type: "button", class: `ex-tab${isDone(j) ? " done" : ""}`, "aria-label": name(j), "aria-current": j === i ? "page" : null, onclick: () => show(j) }, String(j + 1)));
      const changed = () => tabs[i].classList.toggle("done", isDone(i));
      f.body.append(PAGE[kind](list[i], i, s, changed));
      const last = i === list.length - 1;
      const back = h("button", { type: "button", class: "m-btn ghost ex-arrow", "aria-label": tr("Previous"), disabled: i === 0, onclick: () => show(i - 1) }, "‹");
      f.nav.append(h("div", { class: "ex-tabs" }, tabs), back,
        last ? button(tr("Finish"), askFinish) : h("button", { type: "button", class: "m-btn ex-arrow", "aria-label": tr("Next"), onclick: () => show(i + 1) }, "›"));
      focusHeading(f.body);
    }
    show(Math.min(s.page, list.length - 1));
  }

  function questionList(questions, i, s, changed) {
    return questions.map((q, j) => h("fieldset", { class: "ex-q", lang }, h("legend", {}, `${j + 1}. ${q.q.fi}`),
      q.options.map((o, k) => h("label", { class: "ex-opt" },
        h("input", { type: "radio", name: `q${i}-${j}`, checked: s.answers[i][j] === k, onchange: () => { s.answers[i][j] = k; save(); changed(); } }),
        h("span", {}, o)))));
  }

  const PAGE = {
    reading: (t, i, s, changed) => h("div", { class: "ex-in" },
      h("article", { class: "ex-passage", lang }, h("h1", {}, t.title), h("div", { class: "ex-text" }, t.text)),
      h("div", { class: "ex-questions" }, questionList(t.questions, i, s, changed))),

    listening(c, i, s, changed) {
      const bar = h("i");
      const note = h("span", { class: "ex-muted", role: "status" });
      const left = () => c.plays - s.plays[i];
      const label = () => { b.textContent = left() > 0 ? tr("▶ Play") : tr("Played"); b.disabled = left() <= 0; note.textContent = left() > 0 ? trn(left(), "{n} of {all} plays left", "{n} of {all} plays left", { all: c.plays }) : tr("No plays left"); };
      const b = button("", () => {
        s.plays[i]++;
        save();
        b.disabled = true;
        b.textContent = tr("Playing…");
        note.textContent = tr("Opening another page stops the recording.");
        play(`${ROOT}mock/${c.audio}`, {
          onTime: (x) => { bar.style.width = `${x * 100}%`; },
          onEnd: () => { bar.style.width = "0"; label(); },
          // A recording that never started doesn't use up a play.
          onError: () => { s.plays[i]--; save(); label(); bar.style.width = "0"; note.textContent = tr("The recording didn't play. Check your connection and try again."); },
        });
      });
      label();
      return h("div", { class: "ex-in" }, h("h1", { lang }, c.title), h("p", { class: "ex-muted" }, c.situation_en),
        h("div", { class: "ex-card ex-player" }, b, h("div", { class: "ex-bar" }, bar), note),
        h("div", { class: "ex-questions" }, questionList(c.questions, i, s, changed)));
    },

    writing(t, i, s, changed) {
      const count = h("span", { class: "ex-muted" });
      const update = () => { count.textContent = tr("Words: {n}", { n: words(area.value) }); };
      const area = h("textarea", {
        class: "ex-area", id: "answer", lang, spellcheck: "false", autocorrect: "off", autocomplete: "off", autocapitalize: "sentences", maxlength: "2000",
        "aria-label": tr("Your text"), "data-gramm": "false", oninput: () => { s.texts[i] = area.value; update(); changed(); },
      });
      area.value = s.texts[i];
      update();
      const insert = (c) => () => {
        if (area.value.length >= 2000) return;
        area.setRangeText(c, area.selectionStart, area.selectionEnd, "end");
        area.focus();
        area.dispatchEvent(new Event("input"));
      };
      return h("div", { class: "ex-in" }, h("h1", { class: "ex-muted" }, tr("Text {i}", { i: i + 1 })), h("p", { lang }, t.task_fi),
        h("p", {}, h("strong", {}, tr("{range} words", { range: ltr(`${t.min_words}–${t.max_words}`) }))),
        h("div", {}, area, h("div", { class: "ex-write-bar" },
          h("div", { class: "ex-letters" }, LETTERS[lang].map((c) => h("button", { type: "button", class: "ex-tool", "aria-label": tr("Insert {letter}", { letter: c }), onclick: insert(c) }, c))), count)));
    },
  };

  /* ---------- Speaking ---------- */
  let stream = null; // the microphone, while the speaking part is open
  function closeMic() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; }

  function micCheck() {
    const bar = h("i");
    const note = h("p", { role: "status" }, tr("Check your microphone before you begin."));
    let raf = 0, source = null;
    const b = button(tr("Test the microphone"), async () => {
      b.disabled = true;
      const context = audioContext();
      let s;
      try {
        if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("unsupported");
        s = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        b.disabled = false;
        note.textContent = e.message === "unsupported"
          ? tr("This browser can't record sound. You can still do the tasks and speak aloud.")
          : tr("The microphone isn't available. Allow it in your browser and try again, or begin without recording.");
        return;
      }
      if (!note.isConnected) { s.getTracks().forEach((t) => t.stop()); return; } // left the page meanwhile
      stream = s;
      note.textContent = tr("Say something. The green bar should move.");
      b.hidden = true;
      if (!context) return;
      source = context.createMediaStreamSource(s);
      const an = context.createAnalyser();
      an.fftSize = 512;
      const data = new Uint8Array(an.fftSize);
      source.connect(an);
      const draw = () => {
        an.getByteTimeDomainData(data);
        const peak = data.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 128;
        bar.style.transform = `scaleX(${Math.min(1, peak * 2.5)})`;
        raf = requestAnimationFrame(draw);
      };
      draw();
    });
    let keep = false;
    onLeave(() => { cancelAnimationFrame(raf); if (source) source.disconnect(); if (!keep) closeMic(); });
    const el = h("div", { class: "ex-card ex-speak" }, note, h("div", { class: "ex-mic", "aria-hidden": "true" }, bar), b);
    el.keepMic = () => { keep = true; };
    micBox = el;
    return el;
  }
  let micBox = null;

  function runSpeaking() {
    if (micBox) micBox.keepMic();
    leaveScreen();
    const tasks = tests[lang].parts.speaking.tasks;
    const l = lang;
    forgetRecordings(l);
    let timer = 0, recorder = null, over = false, speaking = false;

    const exit = async () => {
      if (await ask(tr("Leave the speaking part?"), tr("Next time it starts again from the first task."), tr("Leave"), tr("Stay"))) { if (!over) showHome(); }
    };
    const warn = (e) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    onLeave(() => {
      over = true;
      clearInterval(timer);
      window.removeEventListener("beforeunload", warn);
      stopSound();
      if (recorder && recorder.state !== "inactive") recorder.stop();
      closeMic();
    });

    /** Counts down in real time, also when the tab is in the background. */
    function countdown(seconds, el, then) {
      clearInterval(timer);
      const end = Date.now() + seconds * 1000;
      const step = () => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        el.textContent = String(left);
        if (left === 0) { clearInterval(timer); then(); }
      };
      timer = setInterval(step, 200);
      step();
    }

    function record(i) {
      recorder = null;
      if (!stream) return;
      const chunks = [];
      try {
        const r = new MediaRecorder(stream);
        r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        r.onstop = () => {
          if (!chunks.length) return;
          recordings[l][i] = URL.createObjectURL(new Blob(chunks, { type: r.mimeType }));
          const slot = document.querySelector(`[data-recording="${i}"]`);
          if (slot) slot.replaceChildren(player(l, i)); // the results page can open before the last recording is ready
          const box = document.querySelector("[data-said-box]");
          if (box && !box.querySelector("[role=status]")) box.refresh();
        };
        r.start();
        recorder = r;
      } catch (e) { recorder = null; }
    }

    function show(i) {
      const t = tasks[i];
      const { body, nav } = frame("speaking", { sub: tr("Task {i} of {n}", { i: i + 1, n: tasks.length }), onExit: exit });
      const box = h("div", { class: "ex-card ex-speak", "aria-live": "off" });
      const next = button(i === tasks.length - 1 ? tr("See your answers") : tr("Next task ›"), () => (i === tasks.length - 1 ? done() : show(i + 1)));
      next.disabled = true;
      body.append(h("div", { class: "ex-in" }, h("h1", { class: "ex-muted" }, tr("Task {i}", { i: i + 1 })), h("p", { lang }, t.task_fi),
        h("p", { class: "ex-muted" }, tr("Prepare {prep} s · speak {answer} s", { prep: t.prep_seconds, answer: t.answer_seconds })), box));
      nav.append(h("div", { class: "ex-tabs" }, tasks.map((_, j) => h("button", { type: "button", class: `ex-tab${j < i ? " done" : ""}`, disabled: true, "aria-current": j === i ? "step" : null }, String(j + 1)))), next);
      focusHeading(body);

      const count = h("div", { class: "ex-count", role: "timer" });
      const prepare = (note) => {
        box.replaceChildren(...(note ? [note] : []), h("strong", {}, tr("Prepare your answer")), count, button(tr("Start speaking now"), speak, "ghost"));
        countdown(t.prep_seconds, count, speak);
      };
      const speak = () => {
        clearInterval(timer);
        speaking = true;
        beep(880);
        // The signal must not end up in the recording.
        setTimeout(() => { if (!over && speaking) record(i); }, 350);
        box.replaceChildren(h("span", { class: "ex-live" }, stream ? tr("● Speak now. Recording.") : tr("● Speak now")), count, button(tr("I'm done"), stop, "ghost"));
        countdown(t.answer_seconds, count, stop);
      };
      const stop = () => {
        clearInterval(timer);
        speaking = false;
        if (recorder && recorder.state !== "inactive") recorder.stop();
        beep(520);
        box.replaceChildren(h("strong", {}, tr("Time to move on.")), h("span", { class: "ex-muted" }, tr("Press the button at the bottom to continue.")));
        next.disabled = false;
        next.focus();
      };

      if (t.prompt) {
        box.replaceChildren(h("strong", {}, tr("🔊 Listen…")));
        play(`${ROOT}mock/${t.prompt.audio}`, { onEnd: () => prepare(), onError: () => prepare(h("p", { lang }, `“${t.prompt.fi}”`)) });
      } else prepare();
    }

    function done() {
      saved[l].speaking = { done: true, ticks: tasks.map((t) => t.checklist.map(() => false)) };
      save();
      finished("speaking");
      REVIEW.speaking();
    }
    show(0);
  }

  const player = (l, i) => (recordings[l][i]
    ? h("audio", { controls: true, src: recordings[l][i] })
    : h("p", { class: "ex-muted" }, tr("No recording. Recordings are kept only until you close or reload the page.")));

  /* What the learner said, as text. tinyasr runs in this browser (assets/speech/worker.js), so the recordings stay here.
     The model, about 40 MB, is the one the Android app uses; it is downloaded only when the learner asks. */
  const SPEECH_BASE = "https://packs.ykitie.com/asr/";
  const SPEECH_FILES = {
    "vad": [
      [
        "vad-v1.1.bin",
        1936861,
        "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13"
      ]
    ],
    "fi": [
      [
        "fi-v1.1.bin",
        20971520,
        "5a9b2cc46add7bdcaa5dae10e8496392bc7cf04a577f8bbc061ffd2b7d2d69b0"
      ],
      [
        "fi-v1.2.bin",
        16803246,
        "f4dafb6086e9810656b00dcfd259709f7aeaf5f272ee1d6b8971b05a5a64b229"
      ]
    ],
    "sv": [
      [
        "sv-v1.1.bin",
        20971520,
        "35abb4445ba6dd5da6098dffd68d38067011122b815baa88a470e8254b651a67"
      ],
      [
        "sv-v1.2.bin",
        17306696,
        "00e9b937a9463297cb25083bd4dd51a28c456bd502b0a7c508d6d7aa8f95aaf5"
      ]
    ]
  };
  const speechMb = (l) => Math.round([...SPEECH_FILES.vad, ...SPEECH_FILES[l]].reduce((n, f) => n + f[1], 0) / 1e6);
  const canTranscribe = () => !!(window.Worker && window.WebAssembly && window.DecompressionStream && window.OfflineAudioContext && window.isSecureContext && window.crypto && crypto.subtle);

  let speech = null; // { lang, ready, text(pcm), close() }
  function speechEngine(l, onProgress) {
    if (speech && speech.lang === l) { speech.onProgress = onProgress; return speech; }
    if (speech) speech.close();
    const w = new Worker(`${ROOT}assets/speech/worker.js?v=1`);
    const waiting = new Map();
    let next = 0, readyOk, readyFail;
    const me = { lang: l, onProgress,
      ready: new Promise((ok, fail) => { readyOk = ok; readyFail = fail; }),
      text: (pcm) => new Promise((ok, fail) => { const id = ++next; waiting.set(id, { ok, fail }); w.postMessage({ type: "text", id, pcm }, [pcm.buffer]); }),
      close(e = new Error("closed")) { w.terminate(); if (speech === me) speech = null; readyFail(e); waiting.forEach((x) => x.fail(e)); waiting.clear(); } };
    me.ready.catch(() => {});
    w.onerror = (e) => { e.preventDefault(); me.close(new Error(e.message || "worker")); };
    w.onmessage = ({ data: m }) => {
      if (m.type === "progress") me.onProgress(m.done);
      else if (m.type === "ready") readyOk();
      else if (m.type === "error" && m.stage === "load") me.close(new Error(m.message));
      else {
        const x = waiting.get(m.id);
        waiting.delete(m.id);
        if (x) { if (m.type === "text") x.ok(m.text); else x.fail(new Error(m.message)); }
      }
    };
    w.postMessage({ type: "load", base: SPEECH_BASE, files: { vad: SPEECH_FILES.vad, model: SPEECH_FILES[l] }, lang: l });
    return (speech = me);
  }

  /** A recording as the model wants it: one channel, 16 kHz. */
  async function pcmOf(url) {
    const bytes = await (await fetch(url)).arrayBuffer();
    const sound = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes); // also resamples to 16 kHz
    const out = new Float32Array(sound.length);
    for (let c = 0; c < sound.numberOfChannels; c++) sound.getChannelData(c).forEach((v, i) => { out[i] += v / sound.numberOfChannels; });
    return out;
  }

  const saidText = (l, i) => {
    const s = saved[l].speaking;
    if (said[l][i] === undefined && s.feedback && s.feedback[i]) said[l][i] = s.said[i]; // checked on an earlier visit
    return said[l][i] === undefined ? [] : [h("strong", {}, tr("What we heard")), ...(said[l][i]
      ? [h("div", { class: "ex-text ex-said", lang: l }, said[l][i]), feedbackBox(tests[l].parts.speaking.tasks[i], i, s, said[l][i])] : [h("p", { class: "ex-muted" }, tr("We didn't hear any words in this recording."))])];
  };

  function saidBox(l) {
    const box = h("div", { class: "ex-card ex-fb", "data-said-box": "", "aria-live": "polite" });
    const list = () => recordings[l].map((url, i) => ({ url, i })).filter((r) => r.url && said[l][r.i] === undefined);
    const offer = (message) => {
      if (!list().length) { box.hidden = !said[l].some((t) => t !== undefined); box.replaceChildren(note()); return; }
      box.hidden = false;
      box.replaceChildren(...(message ? [h("p", {}, message)] : []), button(tr("Show what I said"), run),
        h("p", { class: "ex-muted" }, tr("Turns your recordings into text, so you can compare them with the model answers. The first time it downloads about {mb} MB. Your voice stays in this browser.", { mb: speechMb(l) })));
    };
    const note = () => h("p", { class: "ex-muted" }, tr("The text shows which words the computer recognised. It can be wrong, and it doesn't judge your pronunciation or grammar."));
    async function run() {
      const line = h("p", { role: "status" }, tr("Getting ready…"));
      box.replaceChildren(line, h("div", { class: "ex-mic", "aria-hidden": "true" }, h("i")));
      const bar = box.querySelector(".ex-mic i");
      try {
        const engine = speechEngine(l, (done) => {
          bar.style.transform = `scaleX(${done})`;
          line.textContent = done < 1 ? tr("Downloading: {percent}", { percent: ltr(`${Math.floor(done * 100)}%`) }) : tr("Getting ready…");
        });
        onLeave(() => engine.close()); // stops the download and frees the memory
        await engine.ready;
        line.textContent = tr("Listening to your answers…");
        let failed = 0;
        for (const { url, i } of list()) {
          try {
            const text = await engine.text(await pcmOf(url));
            if (recordings[l][i] !== url) return; // started again meanwhile
            said[l][i] = text;
            const slot = document.querySelector(`[data-said="${i}"]`);
            if (slot) slot.replaceChildren(...saidText(l, i));
          } catch (e) { if (speech !== engine) throw e; failed++; }
        }
        track(`mock-said-${l}`);
        if (failed) offer(tr("Some recordings couldn't be turned into text. You can try again."));
        else box.replaceChildren(note());
      } catch (e) {
        offer(tr("That didn't work. Check your connection and try again. You can still listen to your recordings below."));
      }
    }
    box.refresh = offer;
    offer();
    return box;
  }

  /* ---------- Results ---------- */
  function finished(kind) {
    track(`mock-done-${kind}-${lang}`);
    if (PARTS.every((k) => saved[lang][k] && saved[lang][k].done)) track(`mock-done-all-${lang}`);
  }

  // The same rough limits as in the app (mobile/src/data/mock.ts); not official scoring.
  function estimate(score, max) {
    const r = max ? score / max : 0;
    return r >= 0.85 ? tr("level 4 (B2)") : r >= 0.6 ? tr("level 3 (B1)") : tr("below level 3");
  }

  function review(kind, content) {
    leaveScreen();
    const { body, nav } = frame(kind, { sub: tr("Your results") });
    body.append(h("div", { class: "ex-in" }, content,
      h("div", { class: "ex-card ex-item" }, h("h2", {}, tr("Want more mock tests?")),
        h("p", {}, lang === "sv" ? tr("The YKItie app has nine more full tests and two mini tests, with AI checks of your writing and a full Swedish course from zero to B1.")
          : tr("The YKItie app has nine more full tests and two mini tests, with AI checks of your writing and a full Finnish course from zero to B1.")),
        appLink(`mock-cta-${kind}`))));
    nav.append(h("div", { class: "ex-tabs" }), button(tr("Do this part again"), async () => {
      if (!(await ask(tr("Do this part again?"), kind === "writing" || kind === "speaking" ? tr("Your answers and AI feedback in this part will be deleted.") : tr("Your answers in this part will be deleted."), tr("Start again"), tr("Keep them")))) return;
      delete saved[lang][kind];
      if (kind === "speaking") forgetRecordings(lang);
      save();
      openPart(kind);
    }, "ghost"), button(tr("Back to the parts"), showHome));
    focusHeading(body);
  }

  function choiceReview(kind) {
    const part = tests[lang].parts[kind], s = saved[lang][kind];
    review(kind, [
      h("div", { class: "ex-score" }, h("h1", {}, kind === "reading" ? tr("Reading: your result") : tr("Listening: your result")), h("b", {}, ltr(`${s.score} / ${s.max}`)),
        h("span", { class: "ex-level" }, tr("Our estimate: {level}", { level: estimate(s.score, s.max) })),
        h("span", { class: "ex-muted" }, tr("A rough estimate from this practice test, not an official YKI result."))),
      ...pages(kind, part).map((p, i) => h("section", { class: "ex-card ex-item" }, h("h2", { lang }, p.title),
        h("details", {}, h("summary", {}, kind === "reading" ? tr("Show the text") : tr("Show what was said")),
          kind === "reading" ? h("div", { class: "ex-text", lang }, p.text)
            : h("div", { lang }, h("audio", { controls: true, preload: "none", src: `${ROOT}mock/${p.audio}` }), p.lines.map((x) => h("p", {}, h("strong", {}, `${x.name}: `), x.fi)))),
        p.questions.map((q, j) => {
          const a = s.answers[i][j], ok = a === q.answer;
          return h("div", { class: "ex-r" }, h("p", { lang }, h("strong", {}, `${j + 1}. ${q.q.fi}`)), h("p", { class: "ex-muted" }, q.q.en),
            !ok && h("p", { class: "bad" }, tr("✗ Your answer: "), h("span", { lang: a === null ? PAGE_LANG : lang }, a === null ? tr("none") : q.options[a])),
            h("p", { class: "ok" }, ok ? tr("✓ Right: ") : tr("Right answer: "), h("span", { lang }, q.options[q.answer])));
        }))),
    ]);
  }

  function checklist(items, ticks) {
    return h("div", {}, h("strong", {}, tr("Check yourself: tick what you did")),
      items.map((x, j) => h("label", { class: "ex-check" }, h("input", { type: "checkbox", checked: ticks[j], onchange: (e) => { ticks[j] = e.target.checked; save(); } }), h("span", {}, x))));
  }
  function model(m) {
    return h("details", {}, h("summary", {}, tr("Show a model answer")), h("div", { class: "ex-model" }, h("div", { class: "ex-text", lang }, m.fi),
      h("details", {}, h("summary", {}, tr("In English")), h("div", { class: "ex-text" }, m.en))));
  }

  /* AI feedback: the text goes to YKItie's relay only when the learner asks for it. The relay counts
     each person's free checks (WEB_PERSON_LIMIT, WEB_PERSON_SPOKEN_LIMIT); the browser only remembers them to
     show the right text. A spoken answer is sent as the text that this browser heard, never as sound. */
  const CHECKS = { written: { n: 3, key: "ykitie-mock-checks" }, spoken: { n: 4, key: "ykitie-mock-spoken-checks" } };
  const checksLeft = (c) => c.n - (store.get(c.key) || 0);
  const setChecksUsed = (c, n) => { store.set(c.key, n); document.querySelectorAll("[data-feedback]").forEach((el) => el.refresh()); };
  async function getFeedback(task, text, spoken) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    try {
      const res = await fetch(`${RELAY}/web/write-feedback`, {
        method: "POST", signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "X-Web-Pass": pass.pass },
        body: JSON.stringify({ task: task.task_fi, text, level: "B1", min_words: task.min_words, rubric: task.rubric, model_answer: task.model.fi, language: lang, explain_in: PAGE_LANG, spoken: spoken || undefined }),
      });
      if (res.status === 429) throw new Error((await res.json()).error === "used" ? "used" : "limit");
      if (res.status === 401) { forgetPass(); throw new Error("pass"); }
      if (!res.ok) throw new Error(`relay ${res.status}`);
      return await res.json();
    } finally { clearTimeout(timer); }
  }
  // The learner's text with each correction applied, as in the app (mobile/src/ai/writeFeedback.ts).
  const correctedText = (text, corrections) => corrections.reduce((t, c) => t.replace(c.original, () => c.fixed), text);
  const SCORE = [tr("Not yet"), tr("Needs work"), tr("Getting there"), tr("Good"), tr("Excellent")];
  function feedbackView(f, text, spoken) {
    const score = (label, n) => h("span", {}, `${label}: `, h("strong", {}, `${SCORE[n]} (${ltr(`${n}/4`)})`));
    return [h("h3", {}, tr("Feedback")), h("p", {}, f.summary),
      h("div", { class: "ex-actions" }, score(tr("Task"), f.scores.task), score(tr("Grammar"), f.scores.grammar), score(tr("Vocabulary"), f.scores.vocabulary)),
      ...(f.corrections.length ? [
        h("h3", {}, tr("Corrections")),
        h("ul", {}, f.corrections.map((c) => h("li", {}, h("div", { lang }, h("del", {}, c.original), " → ", h("ins", {}, c.fixed)), h("div", { class: "ex-muted" }, c.why)))),
        h("h3", {}, spoken ? tr("Your answer, corrected") : tr("Your text, corrected")),
        h("div", { class: "ex-text ex-fixed", lang }, correctedText(text, f.corrections)),
      ] : [h("p", { class: "ok" }, tr("✓ No mistakes found."))]),
      h("p", { class: "ex-muted" }, `${spoken ? `${tr("The AI read the text above. It can't hear your pronunciation, and if the computer misheard a word, the correction can be wrong too.")} ` : ""}${tr("Written by AI, which can make mistakes. Not an official YKI score.")}`)];
  }
  const appLink = (event) => h("div", {}, h("a", { class: "m-btn", href: "index.html#download", "data-event": event }, tr("See the YKItie app")));
  /** `heard`: the text of a spoken answer. Without it, the box is for the learner's own text (s.texts). */
  function feedbackBox(task, i, s, heard) {
    const box = h("div", { class: "ex-fb", "aria-live": "polite", "data-feedback": "" });
    const spoken = heard !== undefined, text = spoken ? heard : s.texts[i], checks = spoken ? CHECKS.spoken : CHECKS.written;
    let busy = false;
    s.feedback = s.feedback || [];
    const offer = (message) => {
      if (checksLeft(checks) <= 0) {
        box.replaceChildren(h("p", {}, spoken ? tr("You've used your free AI checks for speaking. The YKItie app has nine more full mock tests.") : tr("You've used your free AI checks. The YKItie app has nine more full mock tests, with AI checks of your writing.")), appLink("mock-cta-check"),
          h("p", { class: "ex-muted" }, tr("You can still compare this text with the model answer and use the checklist below.")));
        return;
      }
      const b = button(spoken ? tr("Correct my answer with AI") : tr("Correct my text with AI"), async () => {
        if (busy || !(await gate())) return;
        busy = b.disabled = true;
        b.textContent = spoken ? tr("Checking your answer…") : tr("Checking your text…");
        try {
          const f = await getFeedback(task, text, spoken);
          s.feedback[i] = f;
          if (spoken) (s.said = s.said || [])[i] = text;
          save();
          track(`mock-feedback-${spoken ? "spoken-" : ""}${lang}`);
          busy = false;
          setChecksUsed(checks, checks.n - checksLeft(checks) + 1);
        } catch (e) {
          busy = false;
          if (e.message === "used") {
            setChecksUsed(checks, checks.n);
            return;
          }
          offer(e.message === "limit" ? tr("AI feedback is busy today. This didn't use up a check. Try again tomorrow, or compare your text with the model answer.")
            : e.message === "pass" ? tr("Your access has ended. Press the button and enter your email again.")
            : tr("Feedback isn't available right now. Try again in a moment, or compare your text with the model answer."));
        }
      });
      box.replaceChildren(...(message ? [h("p", {}, message)] : []), b,
        h("p", { class: "ex-muted" }, `${trn(checksLeft(checks), "{n} free check left.", "{n} free checks left.")} ${spoken ? tr("The text above is sent to an AI service for checking, not your voice. We don't store it. If you said something private, don't send it.") : tr("Your text is sent to an AI service for checking. We don't store it. Leave out personal details.")} `, h("a", { href: `${ROOT}privacy.html#mock-test`, target: "_blank" }, tr("Privacy"))));
    };
    box.refresh = () => { if (s.feedback[i]) box.replaceChildren(...feedbackView(s.feedback[i], text, spoken)); else if (!busy) offer(); };
    box.refresh();
    return box;
  }

  const REVIEW = {
    reading: () => choiceReview("reading"),
    listening: () => choiceReview("listening"),
    writing() {
      const s = saved[lang].writing;
      review("writing", [h("div", { class: "ex-score" }, h("h1", {}, tr("Writing: check your texts")),
        h("p", { class: "ex-muted" }, tr("In the real test, trained assessors read your texts. Here AI can correct your texts, and you can compare them with a model answer and check yourself."))),
      ...tests[lang].parts.writing.tasks.map((t, i) => h("section", { class: "ex-card ex-item" }, h("h2", {}, tr("Text {i}", { i: i + 1 })), h("p", { class: "ex-muted" }, t.task_en),
        h("div", {}, h("strong", {}, `${tr("Your text")} · ${trn(words(s.texts[i]), "{n} word", "{n} words")}`), h("div", { class: "ex-text", lang }, s.texts[i].trim() || tr("(empty)"))),
        s.texts[i].trim() && feedbackBox(t, i, s), model(t.model), checklist(t.checklist, s.ticks[i])))]);
    },
    speaking() {
      const s = saved[lang].speaking, l = lang;
      review("speaking", [h("div", { class: "ex-score" }, h("h1", {}, tr("Speaking: listen to yourself")),
        h("p", { class: "ex-muted" }, tr("In the real test, trained assessors judge your pronunciation, fluency, grammar and vocabulary. This check is only a guide."))),
      canTranscribe() && saidBox(l),
      ...tests[lang].parts.speaking.tasks.map((t, i) => h("section", { class: "ex-card ex-item" }, h("h2", {}, tr("Task {i}", { i: i + 1 })), h("p", { lang }, t.task_fi), h("p", { class: "ex-muted" }, t.task_en),
        t.prompt && h("p", { lang }, `🔊 “${t.prompt.fi}”`),
        h("div", { "data-recording": String(i) }, player(l, i)), h("div", { "data-said": String(i) }, saidText(l, i)), model(t.model), checklist(t.checklist, s.ticks[i])))]);
    },
  };

  showHome();
})();
