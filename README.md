# UK Monitor Deals

A gaming monitor price tracker for the UK. It shows over 300 monitors with prices from the big UK retailers in one place, plus deal of the week, new monitors, side-by-side comparisons, expert reviews and ways to save (cashback, PayPal offers, codes).

**Live page:** https://mattmabin-stack.github.io/monitor-deals/ (or open `index.html`, a single self-contained page).

## What's in here

| File | What it is |
| --- | --- |
| `index.html` | The finished page (what people see) |
| `template.html` | The page design, with the data left out |
| `data.json` | Every monitor: specs, prices at each shop, reviews |
| `meta.json` | When each shop was last checked, and the deal of the week |
| `savings.json` | Cashback, PayPal and discount-code offers |
| `icon.svg`, `icon-small.svg`, `icon-32/48.png`, `favicon.ico`, `apple-touch-icon.png`, `icon-192/512.png`, `manifest.webmanifest` | The site icon (browser tab, phone home screen) |
| `tools/` | The update kit: price-checking scripts, merge script and step-by-step runbook |

## Desktop app and deal alerts

- **Install app:** open the live page in Chrome or Edge and click **Install app** at the top (or the install icon in the address bar). It opens in its own window with the Monitor Deals icon, and you can pin it to the taskbar or desktop.
- **Deal alerts:** click **Deal alerts** to turn on pop-ups. While the app is open (even minimised) it checks for new prices every hour and pops up in the bottom right with any price drops or new monitors. When you open it, it also shows what's changed since your last visit. It remembers prices on this device only.

## How it updates

A daily update collects prices from each retailer, merges them into `data.json` with `tools/update.py`, and rebuilds `index.html` from `template.html`. See `tools/README.md` for the full steps.

Prices and stock change all the time – always check the retailer's page before buying. Specs, ratings and US price history originally from [monitor.deals](https://monitor.deals) and Monitors Unboxed; not affiliated with any retailer.
