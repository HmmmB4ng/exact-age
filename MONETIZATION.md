# Monetization (researched 2026-12-20)

**Honest summary:** an age calculator is one of the most crowded tool niches (Omni Calculator,
Calculator Soup, timeanddate-style sites, and Google's own answers rank for it). Expect little or
no income from this project alone. Its real value is as the first page of a future "tools" website.
No earnings or approval are promised.

## Google AdSense
Facts from Google's help pages:
- Must be **18+**, own **original, high-quality content**, and be able to edit the site's HTML. ([eligibility](https://support.google.com/adsense/answer/9724?hl=en))
- Google must verify you "own the domain or have the ability to modify its content" (code snippet, ads.txt or meta tag). Review takes days, sometimes 2-4 weeks. ([add a site](https://support.google.com/adsense/answer/12169212))
- Sites need "enough unique content" and should add value compared with other sites on the same topic; thin pages get rejected as "low value content". ([guidance](https://support.google.com/adsense/answer/10015918?hl=en))
- UAE: AdSense lists the **AED** currency; payment threshold **AED 350**, address verification at about USD 10 equivalent. ([thresholds](https://support.google.com/adsense/answer/1709871?hl=en)) Which payout methods are offered in the UAE was not confirmed on that page; check inside AdSense.

My assessment (evidence + judgment):
- A **free subdomain** (`*.pages.dev`, `*.github.io`) is a weak candidate. Google has no published rule against it, but developers report rejections and ads.txt must sit at the root of a domain you control. ([one developer's report](https://dev.to/morinaga/why-google-adsense-will-not-approve-a-vercelapp-site-110b), anecdotal). Likely needs a custom domain (a spend decision for later).
- **One calculator page is probably too thin.** Better: apply after 4-6 tools plus About/Contact/Privacy pages exist on one domain.
- If ads are added: update the privacy page, add a consent banner where required, and loosen the Content-Security-Policy for Google's ad domains.

## Alternatives
| Option | Fit | Notes |
|---|---|---|
| Other ad networks (Ezoic, Mediavine, Raptive) | Poor now | Need established traffic first |
| Affiliate links | Weak | Possible: birthday gift ideas, horoscope/astrology apps. Low intent; disclose clearly |
| Premium features | Not realistic | Nobody pays for an age calculator |
| Donations ("buy me a coffee") | Small | Free to add later, needs an account (ask first) |
| Portfolio value | Good | Shows a polished, tested tool |

## Search traffic potential
High volume but very competitive. Small angles that might rank: **Hijri age**, **age on a specific date
(visa/school cut-off)**, and an **Arabic version** for the UAE/Gulf. These are the differentiators built in or proposed.
