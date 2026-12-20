# Week 1: Exact Age (Age Calculator)

A free, fast, private age calculator. Plain HTML, CSS and JavaScript: no server, no database,
no accounts, no paid APIs, no tracking. Total size about 28 KB.

**Live:** https://cjbarnes29.github.io/exact-age/

**Offline:** double-click `site/index.html`. It opens in your browser and works offline.

## What it does
- Exact age in years, months and days
- Countdown to the next birthday, with the weekday and a progress bar
- "Age on a different date" (past or future), e.g. for visa or school cut-off dates
- Weekday you were born, total days, weeks and months lived
- Age in Hijri years (Umm al-Qura calendar, built into the browser)
- Clear error messages for empty, impossible (e.g. 30 Feb), future and pre-1900 dates
- Explanation and FAQ section (useful for visitors and for search engines)

## Files
| Path | Purpose |
|---|---|
| `site/` | The whole website. This folder is what gets deployed. |
| `site/age.js` | All date maths (tested) |
| `site/app.js` | Connects the page to the maths |
| `tests/age.test.js` | 12 groups of automatic tests, incl. 5,000 random date pairs |
| `tests/ui.check.js` | Browser checks at phone, tablet and desktop sizes |
| [FEATURES.md](FEATURES.md) | Features and calculation rules |
| [INSTALL.md](INSTALL.md) | How to open and run tests on Windows |
| [TESTING.md](TESTING.md) | Testing checklist and results |
| [MONETIZATION.md](MONETIZATION.md) | Realistic money options, researched |
| [DEPLOYMENT.md](DEPLOYMENT.md) | How to put it online for free (needs your approval) |
| [MARKETING.md](MARKETING.md) | Higgsfield video scripts and prompts (no credits spent) |

## Cost
AED 0 / USD 0 so far. See `../TOTAL-BUDGET.md`.

## Tools on this site
- Age calculator (Week 1): `site/index.html`
- UAE end-of-service gratuity calculator (Week 2): `site/uae-gratuity-calculator/`. Logic in `gratuity.js`, rules from UAE Federal Decree-Law No. 33 of 2021, Articles 51-52. Tests: `tests/gratuity.test.js`, `tests/gratuity.ui.check.js`.

- UAE working days calculator (Week 3): `site/uae-working-days-calculator/`. Logic and the 2026-2027 holiday list in `workdays.js` (confirmed vs expected dates, private sector vs federal government). Tests: `tests/workdays.test.js`, `tests/workdays.ui.check.js`. **Update the `HOLIDAYS` list and the table in `index.html` whenever MOHRE/FAHR announce dates** (the unit test fails if the two disagree).

- UAE VAT calculator (Week 4): `site/uae-vat-calculator/`. Logic in `vat.js` (add or remove 5% VAT, zero-rated and exempt, money kept in whole fils, VAT rounded to the nearest fils with halves up). Rules from Federal Decree-Law No. 8 of 2017 (Articles 3, 38, 45, 46) and the FTA registration page. Tests: `tests/vat.test.js`, `tests/vat.ui.check.js`. Re-check the rate and thresholds once a year.
