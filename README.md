# YKItie — YKI prep landing page

Domain: **ykitie.com**

Static landing page for **YKItie**, a mobile app (iOS & Android) that is a complete course from **A0 to B1 in six months** for the Finnish **YKI** language test. The page sells the course (182 lessons in order), not loose exercises. In **Finnish or Swedish** (the Swedish track is coming soon).

Learners study **30 minutes to 2 hours a day** (30 min = one lesson). Each lesson has five steps: Words + grammar (8 min) → Read (7) → Listen (7) → Speak (word-by-word feedback, 8) → Write (AI feedback, 5).

The design follows the app's current look (theme colours, step colours, Today path, glow background): see `prisikarm/ykiapp`, `mobile/src/theme/index.ts`.

![Landing page](mockups/landing-hero.png)

## Pages

| File | What it is |
|---|---|
| `index.html` | The landing page. The app screens are built in HTML/CSS and placed through the page: Today, flashcard and speaking in the hero; grammar, reading, listening, role-play and writing in the lesson switcher; progress next to the daily-time slider. |
| `privacy.html` | Privacy policy (GDPR). Contact: info@ykitie.com. |
| `terms.html` | Terms of use for the app, linked from its Settings and paywall and from the store listings (`ykitie.com/terms`). |
| `assets/styles.css` | Site styles and phone-mockup styles. |
| `assets/app.js` | FI/SV preview toggle, lesson step switcher, daily-time slider, generated waveform/heatmap, scroll reveal, waitlist. |
| `mockups/landing-hero.png` | Screenshot of the landing page, used in this README. |

No build step and no dependencies apart from Google Fonts.

When you change `assets/styles.css` or `assets/app.js`, bump the `?v=` number where they're linked in `index.html`, `privacy.html` and `terms.html`, so visitors don't get a stale cached copy.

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
| `download-android-hero` / `download-android-cta` | Google Play button, top / bottom |
| `trial-click-pricing` | “Start 3-day free trial” on the Monthly card |
| `lifetime-click-pricing` | “Get lifetime access” on the Lifetime card |
| `pace-<minutes>` | Visitor set the daily-time slider, e.g. `pace-60` |
| `nav-get-app` | “Get the app” in the top menu |
| `lang-fi` / `lang-sv` | Visitor switched the language preview (interest in Finnish vs Swedish) |

| `waitlist-open-<source>` | Waitlist form opened, and from which button |
| `waitlist-signup` / `waitlist-signup-<language>-<platform>` | Someone joined the waitlist (e.g. `waitlist-signup-finnish-ios`) |

### Google Tag Manager

Container `GTM-MH88VLHT` loads on `index.html`, `privacy.html` and `terms.html`, using **Google Consent Mode v2**: everything defaults to `denied`. A banner (`assets/consent.js`) asks for consent, and a “Cookie settings” footer link reopens it. `analytics_storage` becomes `granted` only after the visitor clicks Accept. Advertising consent stays denied.

Every site event is also pushed to the dataLayer as `{ event: "ykitie_event", event_name: "<name>" }` (same names as in the table above), plus `consent_granted` / `consent_denied`. In GTM, create a Custom Event trigger on `ykitie_event` and use a Data Layer Variable `event_name`.

## Launch waitlist (email collection)

While the store links are placeholders, the Download buttons, the “Start 3-day free trial” button and a “Get launch updates by email” link open a **waitlist form**. It asks for an email, Finnish or Swedish, and iPhone or Android, plus a required consent checkbox. It also records which button opened it.

Signups go to [Formspree](https://formspree.io) (the free plan takes 50 a month). Each one is emailed to you and can be exported as CSV.

**Setup:** create a form on Formspree, copy its ID (the part after `/f/`), set `FORMSPREE_ID` near the top of `assets/app.js`, and push. While it's empty, buttons show a “coming soon” toast and the email link is hidden.

**At launch:** set the real store URLs in the `href` of each `class="store"` link. Buttons with a real link go straight to the store.

## TODO before launch

- Replace the `href="#"` store links (search for `class="store"`) with real App Store / Google Play URLs.
- Use official Apple / Google badge artwork per their brand guidelines.
- Terms page (footer link is still a placeholder).
