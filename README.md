# YKItie — YKI prep landing page

Domain: **ykitie.com**

Static landing page for **YKItie**, a mobile app (iOS & Android) that is a complete course from **A0 to B1 in six months** for the Finnish **YKI** language test. The page sells the course (182 lessons in order), not loose exercises. In **Finnish or Swedish**. Since version 2.4.0 the app itself is in seven languages: English, Arabic, Hindi, Persian, Russian, Spanish and Ukrainian. This site is in the same seven languages (see [Languages](#languages)).

Learners study **30 minutes to 2 hours a day** (30 min = one lesson). Each lesson has five steps: Words + grammar (8 min) → Read (7) → Listen (7) → Speak (word-by-word feedback, 8) → Write (AI feedback, 5).

The design follows the app's current look (theme colours, step colours, Today path, glow background): see `prisikarm/ykiapp`, `mobile/src/theme/index.ts`.

![Landing page](mockups/landing-hero.png)

## Pages

| File | What it is |
|---|---|
| `index.html` | The landing page. The app screens are built in HTML/CSS and placed through the page: Today, flashcard and speaking in the hero; grammar, reading, listening, role-play and writing in the lesson switcher; progress next to the daily-time slider. |
| `privacy.html` | Privacy policy (GDPR). Contact: info@ykitie.com. |
| `terms.html` | Terms of use for the app, linked from its Settings and paywall and from the store listings (`ykitie.com/terms`). |
| `mock-test.html` | Free mock test in the browser (Finnish and Swedish): reading, listening, writing with AI feedback, speaking. Code in `assets/mock.js` and `assets/mock.css`, content in `mock/`. See below. |
| `assets/styles.css` | Site styles and phone-mockup styles. |
| `assets/mock-widget.js` | Link to the free mock test in the corner of `index.html`, `privacy.html` and `terms.html`. Once closed, it stays hidden in that browser. |
| `assets/app.js` | FI/SV preview toggle, lesson step switcher, daily-time slider, generated waveform/heatmap, scroll reveal, waitlist. |
| `mockups/landing-hero.png` | Screenshot of the landing page, used in this README. |

No build step and no dependencies apart from Google Fonts.

When you change `assets/styles.css` or a script in `assets/`, bump the `?v=` number where they're linked in `index.html`, `privacy.html`, `terms.html` and `mock-test.html`, so visitors don't get a stale cached copy.

## Languages

The site is in English at `/` and in Arabic, Hindi, Persian, Russian, Spanish and Ukrainian at `/ar/`, `/hi/`, `/fa/`, `/ru/`, `/es/` and `/uk/`: the landing page and the free mock test. The privacy policy and terms are only in English. Visitors choose the language in the menu at the top; nobody is redirected.

English is the source. **Don't edit the pages in the language folders:** they are built from `index.html`, `mock-test.html`, the texts in `assets/*.js` and the translations in `i18n/<language>.json`. After any change to an English text:

```bash
python3 tools/build_languages.py --todo   # adds new texts to i18n/*.json as "" and counts them
# fill in the translations
python3 tools/build_languages.py          # builds the pages; stops if one is missing
```

- In scripts, write visible text as `tr("...")`, or `trn(n, "one", "many")` when it depends on a number (`assets/i18n.js`).
- The mock test's questions and tasks (`mock/<language>/`) come from the app: `python3 tools/build_languages.py --course ../ykiapp`. Run it after rebuilding `mock/`.
- AI feedback in the mock test explains mistakes in the page's language (`explain_in`, see `relay/README.md` in `ykiapp`).
- Arabic and Persian read right to left: use `margin-inline-start` and `inset-inline-start` in the CSS, not `left` and `right`.
- When the marketing or waitlist consent text changes, change its translations too.

## Free mock test

`mock-test.html` is the course's Mock YKI 1 (week 22), laid out for a computer because the Finnish and Swedish YKI tests are taken on one from 2027. Don't edit `mock/` by hand. It is built from the app's repository:

```bash
python3 ../ykiapp/content/tools/build_web_mock.py mock
```

- Answers are kept in the visitor's browser (`ykitie-mock-*` in local storage). Speaking recordings stay in the tab's memory.
- **Show what I said** (speaking results) turns the recordings into text with [tinyasr](https://github.com/dkaraush/tinyasr) (Apache-2.0), in the browser: `assets/speech/worker.js` and the two `.wasm` files, taken from tinyasr's commit `c2e03f2`. The models (about 40 MB per language) are the Android app's, at `https://packs.ykitie.com/asr/`; their names, sizes and SHA-256 are `SPEECH_FILES` in `assets/mock.js`. **Don't delete those files from the server.** The browser caches them (`ykitie-speech-v1`). After changing `worker.js` or a `.wasm` file, raise the worker's `?v=` in `assets/mock.js`.
- AI feedback goes to the app's relay, path `/web/write-feedback` (see `relay/README.md` in `ykiapp`). It only works from ykitie.com and allows 3 checks of texts and 4 of spoken answers per email address, plus daily caps. A spoken answer is sent as the text that the browser recognised, with `spoken: true`, so the AI ignores mishearings and accepts spoken forms. If it fails, the page says so, and the model answer and checklist still work.
- To test feedback locally, run `node relay/dev-server.mjs` in `ykiapp` and serve this site on port 8000.
- Before the first part, visitors enter their email, can tick marketing consent (optional) and solve a Cloudflare Turnstile captcha. The relay (`/web/start`) checks the captcha, saves the email and returns a pass for 30 days. The emails are in Cloudflare D1; see `relay/README.md` in `ykiapp` for how to list, unsubscribe and delete people.
- The captcha's site key is `CAPTCHA_KEY` in `assets/mock.js`. It works only on ykitie.com; on localhost the page uses Cloudflare's test key.
- The form only guards the page. The test files in `mock/` are public, like everything on this site. AI feedback is guarded on the server.
- `?lang=sv` opens the Swedish test.

| Event | Meaning |
|---|---|
| `nav-mock-test` / `yki-mock-test` | Clicked through from the landing page's menu / YKI section |
| `mock-signup-marketing` / `mock-signup-only` | Entered an email with / without marketing consent |
| `mock-start-<part>-<language>` | Began a part, e.g. `mock-start-reading-fi` |
| `mock-done-<part>-<language>` / `mock-done-all-<language>` | Finished a part / all four |
| `mock-feedback-<language>` | Got AI feedback on a text |
| `mock-feedback-spoken-<language>` | Got AI feedback on a spoken answer |
| `mock-said-<language>` | Turned speaking answers into text |
| `mock-want-web-yes` / `mock-want-web-no` | Would they use the whole course on a computer? |
| `mock-cta-home` / `mock-cta-<part>` | Clicked “See the YKItie app” (`mock-cta-check`: after using the free AI checks) |

## Run locally

```bash
python3 -m http.server 8000
```

Open http://localhost:8000.

## Deploy to GitHub Pages

Served by GitHub Pages from `main` / root at **https://ykitie.com** (the `CNAME` file holds the domain). DNS is at Namecheap: 4 A records `185.199.108–111.153`, 4 AAAA records `2606:50c0:8000–8003::153`, and `www` CNAME → `prisikarm.github.io`.

## Analytics

The site uses [GoatCounter](https://www.goatcounter.com): free, open source, no cookies, so no cookie banner is needed under GDPR.

**Dashboard:** https://polku.goatcounter.com. To change accounts, edit `GOATCOUNTER_CODE` at the top of `assets/app.js` and push. While the code is empty, no analytics script loads at all. Local visits (`localhost`) are never counted.

**What gets counted**

| Event | Meaning |
|---|---|
| page views | Visitors and pages, plus referrers, countries, devices (automatic) |
| `download-ios-hero` / `download-ios-cta` | App Store button, top of page / bottom of page |
| `download-android-hero` / `download-android-cta` / `download-android-waitlist` | Google Play button, top / bottom / link in the waitlist form |
| `trial-click-pricing` | “Start 3-day free trial” on the Monthly card |
| `lifetime-click-pricing` | “Get lifetime access” on the Lifetime card |
| `pace-<minutes>` | Visitor set the daily-time slider, e.g. `pace-60` |
| `nav-get-app` | “Get the app” in the top menu |
| `site-lang-<language>` | Chose a language for the site |
| `lang-fi` / `lang-sv` | Visitor switched the language preview (interest in Finnish vs Swedish) |

| `waitlist-open-<source>` | Waitlist form opened, and from which button |
| `waitlist-signup` / `waitlist-signup-<language>-<platform>` | Someone joined the waitlist (e.g. `waitlist-signup-finnish-ios`) |

### Google Tag Manager

Container `GTM-MH88VLHT` loads on `index.html`, `privacy.html` and `terms.html`, using **Google Consent Mode v2**: everything defaults to `denied`. A banner (`assets/consent.js`) asks for consent, and a “Cookie settings” footer link reopens it. `analytics_storage` becomes `granted` only after the visitor clicks Accept. Advertising consent stays denied.

Every site event is also pushed to the dataLayer as `{ event: "ykitie_event", event_name: "<name>" }` (same names as in the table above), plus `consent_granted` / `consent_denied`. In GTM, create a Custom Event trigger on `ykitie_event` and use a Data Layer Variable `event_name`.

### PostHog

`assets/posthog.js` sends page views and the site events to the app's PostHog project (403804, https://eu.posthog.com). It loads only after the visitor clicks Accept, and only on ykitie.com. Website events have `$lib` = `web`; the app's have `posthog-react-native`. Event names are the same as in the table above, except that all store buttons send one event, `store_clicked`, with `store` (`google_play` / `app_store`) and `placement` (`hero`, `cta`, `waitlist`). Session recording, autocapture and surveys are off. Visitors who accepted the older, Google-only banner are not counted until they accept again in Cookie settings.

Ads are told apart by the `utm_source`, `utm_medium` and `utm_campaign` tags on their links. GoatCounter shows the same campaigns without needing consent.

### Google Ads conversions

Sent straight from the site code with the Google tag `AW-18571950570`, not through Tag Manager. Don't add the same conversions in GTM, or they are counted twice.

| Conversion | When | Code |
|---|---|---|
| Mock test sign-up | The relay accepted the email that opens the free mock test | `assets/mock.js` |
| Google Play click | Click on any Google Play link | `assets/app.js` |
| Sign-up | Joined the iPhone waitlist | `assets/app.js` |

## Launch waitlist (email collection)

The Google Play buttons link to the live Android app. The App Store link is still a placeholder, so the App Store buttons, the plan buttons (on iPhone only) and the “Get an email when the iPhone app is out” links open a **waitlist form** for the iPhone launch. It asks for an email and Finnish or Swedish, plus a required consent checkbox. It also records which button opened it.

The form has a Cloudflare Turnstile captcha (the same widget as the mock test) and sends to the relay, `/web/waitlist`, which saves the sign-up in Cloudflare D1, table `ios_waitlist`. See `relay/README.md` in `ykiapp` for how to list and delete people. Nobody is notified of a new sign-up. Sign-ups up to 26 December 2026 are in [Formspree](https://formspree.io).

If you change the consent text in `index.html`, raise `WAITLIST_CONSENT` in `assets/app.js`: the version is saved with each sign-up. To test locally, run `node relay/dev-server.mjs` in `ykiapp` and serve this site on port 8000.

**At the iPhone launch:** set the App Store URL in the `href` of each `data-store="ios"` link, remove the `waitForIos` check in `assets/app.js`, and update the waitlist text in `index.html`. Buttons with a real link go straight to the store.

## TODO before launch

- Replace the `href="#"` App Store links (search for `data-store="ios"`) with the real URL.
- Use official Apple / Google badge artwork per their brand guidelines.
- Terms page (footer link is still a placeholder).
