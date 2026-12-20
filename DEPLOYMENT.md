# Deployment (free)

**Live since 2026-12-20 at https://cjbarnes29.github.io/exact-age/** (GitHub Pages, chosen by you).
Every push to `main` runs the tests and redeploys automatically (`.github/workflows/pages.yml`).
Move to Cloudflare Pages (steps below) **before adding ads**, because GitHub Pages does not allow running an online business.

## Free hosts compared (checked 2026-12-20)
| Host | Free limits | Commercial use | Verdict |
|---|---|---|---|
| **Cloudflare Pages** | 500 builds/month, 20,000 files, 25 MiB per file, 100 projects; no bandwidth cap listed on the limits page ([limits](https://developers.cloudflare.com/pages/platform/limits)) | No restriction stated on the limits page; read the terms at sign-up | **Recommended** |
| GitHub Pages | 1 GB site, 100 GB/month soft bandwidth, 10 builds/hour ([limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)) | "Not intended for or allowed to be used as a free web-hosting service to run your online business" | Fine for a portfolio; risky once ads are added |
| Netlify | 300 credits/month hard limit; 1 GB bandwidth = 20 credits, so about 15 GB/month ([pricing](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)) | Not stated | OK backup |

## Steps: Cloudflare Pages, direct upload (no Git needed)
1. Create a free Cloudflare account (**ask first**: new account).
2. Dashboard > Workers & Pages > Create > Pages > **Upload assets**.
3. Project name, e.g. `exact-age` (gives `exact-age.pages.dev` if free).
4. Drag in the **contents of the `site` folder** (index.html must be at the top level). Deploy.
5. Open the URL on your phone and tick the "real device" boxes in TESTING.md.
6. Record the URL in PROJECT-REGISTER.md.

## Before/after launch
- `site/sitemap.xml` lists the live pages (update it if the address changes).
- Submit the URL to Google Search Console (free, needs a Google sign-in, ask first).
