# UK Monitor Deals — twice-weekly update runbook

This artifact holds everything needed to refresh the page:

| File | What it is |
|---|---|
| `index.html` | The published page (generated — never edit by hand) |
| `template.html` | Page template with `/*DATA*/`, `/*SAVINGS*/`, `/*META*/` placeholders |
| `data.json` | All monitors: specs + offers per retailer. Array index = monitor id used by the scrapers |
| `meta.json` | Last update date, per-shop last-checked dates |
| `savings.json` | "Ways to save" cards (cashback, PayPal, codes, student offers) |
| `tools/scrapers.js` | Browser scripts, one block per retailer |
| `tools/update.py` | Builds match lists, merges results, renders `index.html`, writes `summary.md` |

## Steps

1. **Fetch the files** into a working folder with the artifact tools (`list_files`, then `read_file` for each file above). Write them to disk with the same paths.
2. `python3 tools/update.py matchlist` → copy the output; it replaces `PASTE_MATCHLIST_HERE` in the COMMON block of `scrapers.js`. Also run `dellmodels` and `amazonmodels`.
3. **For each retailer**, using the built-in browser (`mcp__remote-devices__Claude_Browser__*`) on the user's computer:
   - navigate to the site shown in that block's header (Scan must be on `/shop/computer-hardware/monitors/all`, the others any page on the domain),
   - run the COMMON block (with the match list), then the shop block, then read `window.__status`,
   - read `JSON.stringify(window.__out)` and save it to `results/<shop>.json` (currys, amazon, scan, ocuk, ebuyer, box, argos, dell). For Currys also save `JSON.stringify(window.__new)` to `results/currys_new.json`.
   - Amazon runs in the background: poll `window.__azDone` every ~20 s.
   - If a site shows a bot check / CAPTCHA, or its page structure has changed and the block returns 0 matches when it normally returns dozens, **skip that shop** (don't try to bypass checks). Its old prices are kept automatically.
   - CCL Computers blocks automated access — do not attempt it.
4. **Refresh savings**: web-search for current UK offers (PayPal cashback/Pay Later offers, TopCashback/Quidco rates for these shops, Overclockers/Scan/Currys/Dell voucher codes for monitors, student discounts). Update `savings.json`: remove anything expired, update rates, add genuinely new monitor-relevant offers, set `checked` to today. Paraphrase; keep the source URL.
4b. **Expert reviews** (every run): add reviews for up to **15 monitors** that have no `rv` yet, writing them straight into `data.json` before merging. Priority: the Deal of the week, then monitors with a UK price, Best In Class / Recommended first, then most shops. For each, web-search `"<brand> <model> review"` and keep up to 6 results that are **a review of that exact model**: the model code must be in the title or URL (watch near-twins such as AW2725D vs AW2725DF, 27GX790A vs 27GX790B, X24 vs X28 vs X50). Prefer RTINGS, TFTCentral, Tom's Hardware, PC Gamer, TechRadar, Tom's Guide, Trusted Reviews, Expert Reviews, TechSpot/Hardware Unboxed, KitGuru, Club386, PCWorld, T3, Monitornerds. Skip shops, forums, spec-aggregators and deal posts. Store as `"rv":[{"s":"Outlet","u":"https://…","v":"score or award, only if the result states it","c":"YYYY-MM-DD"}]` — never invent a score. If nothing qualifies, store `"rv":[]` so it isn't searched again for a month (re-check monitors whose newest `c` is >30 days old when there's spare budget). Mention in the message how many monitors got reviews.
5. `python3 tools/update.py merge` → updates `data.json`, `meta.json`, renders `index.html`, prints/writes `summary.md`. It also keeps the **Deal of the week** in `meta.json`: re-picked on Monday runs (or if the pick goes out of stock), kept on Thursday runs. Mention it in the message to Matt.
6. Sanity check: the summary should show 250+ monitors with a UK price. If it collapsed (e.g. a scraper returned bad data), drop that shop's results file and re-merge.
7. **Republish** with `publish_files` to the same slug: `index.html`, `data.json`, `meta.json`, `savings.json` (and any changed tool files), passing the current `base_version`.
8. Message the user with the summary: biggest drops, new monitors, new savings/codes, shops that couldn't be checked.

## Adding a shop (11 new shops queued, Dec 2026)

`update.py` already knows these shops; each just needs a scraper block in `tools/scrapers.js`.
**On each run, for any of these shops that has no block yet, try to write one** (budget: about 10 minutes per shop; give up and move on if it isn't working). Once a block works, save it into `scrapers.js` under its own heading and republish `tools/scrapers.js` so later runs reuse it.

| results file | Shop | Start page | Match list |
|---|---|---|---|
| samsung.json | Samsung UK | https://www.samsung.com/uk/monitors/gaming/ | `matchlist SAMSUNG` |
| lg.json | LG UK | https://www.lg.com/uk/monitors/gaming/ | `matchlist LG` |
| asus.json | ASUS eShop | https://shop.asus.com/uk/ (monitors / ROG) | `matchlist ASUS` |
| msi.json | MSI UK Store | https://uk-store.msi.com/ (Monitors) | `matchlist MSI` |
| lenovo.json | Lenovo UK | https://www.lenovo.com/gb/en/ (Legion monitors) | `matchlist LENOVO` |
| acer.json | Acer UK | https://store.acer.com/en-gb/ (Monitors) | `matchlist ACER` |
| johnlewis.json | John Lewis | https://www.johnlewis.com/ search "gaming monitor" | full `matchlist` |
| very.json | Very | https://www.very.co.uk/ search "gaming monitor" | full `matchlist` |
| laptopsdirect.json | Laptops Direct | https://www.laptopsdirect.co.uk/ gaming monitors | full `matchlist` |
| ao.json | AO | https://ao.com/ search "gaming monitor" | full `matchlist` |
| novatech.json | Novatech | https://www.novatech.co.uk/ gaming monitors | full `matchlist` |

Brand-store match lists carry explicit `index#` prefixes; the COMMON block handles them.

How to find the data (what worked for the existing shops, most reliable first):
1. Structured data in the page: `script[type="application/ld+json"]` with an `ItemList`/`Product` (worked for Box), or embedded app state (`__NEXT_DATA__`, `window.__INITIAL_STATE__`, escaped JSON with `"price"` fields — worked for Ebuyer).
2. The site's own JSON API: click "Show more"/next page, then `read_network_requests` (or `performance.getEntriesByType('resource')`) to spot an `/api/...products` call, and fetch it with a large page size (worked for Box and Overclockers).
3. Server-rendered product tiles parsed with `DOMParser` from a same-origin `fetch` (worked for Currys, Argos, Scan).

Rules: product URL must be the **full** `https://…` URL (these shops use full-URL rows); prices inc. VAT in £; set `stock` 0 when the tile says out of stock; skip refurbished/open-box/B-grade; **never bypass a bot check or CAPTCHA**, just skip that shop for this run. Don't sign in, don't add to basket.

In the message to Matt, list which new shops were added this run and which still couldn't be read.
