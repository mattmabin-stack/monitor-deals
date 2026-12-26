/* =====================================================================
   UK Monitor Deals — retailer scrapers
   Run each block with the built-in browser's javascript_tool while the
   tab is ON that retailer's site (same-origin fetch). First paste the
   COMMON block with window.__L set to the match list printed by
   `python3 tools/update.py matchlist`. Each SHOP block ends by setting
   window.__out to rows [index, price, was|null, slugOrId, inStock 0|1]
   and returning a short status. Then run  JSON.stringify(window.__out)
   and save the text to results/<shop>.json.
   NOTE: never type a backslash-u escape in these scripts (tool rejects it).
   ===================================================================== */

/* ---------- COMMON (paste first on every site) ---------- */
window.__L = "PASTE_MATCHLIST_HERE";
window.__match = (prods) => {
  const N = s => (' ' + s.toUpperCase().replace(/[^A-Z0-9.]+/g, ' ').replace(/\.(?!\d)/g, ' ') + ' ');
  const items = window.__L.split(';').map((r, i) => { const h = r.indexOf('#'); if (h > 0 && /^\d+$/.test(r.slice(0, h))) { i = +r.slice(0, h); r = r.slice(h + 1); }
    const [b, t, s, hz, o] = r.split('|'); const toks = t ? t.split(' ') : [];
    return { i, b, toks, s: +s, hz: +hz, o: +o, weak: !toks.length || (toks.length === 1 && toks[0].length <= 3) }; });
  const best = {};
  for (const p of prods) {
    const T = N(p.t);
    const sz = [...p.t.matchAll(/(\d{2}(?:\.\d)?)\s*(?:"|”|″|''|-?inch|in\b)/gi)].map(m => +m[1]);
    const hzs = [...p.t.matchAll(/(\d{2,4})\s*Hz/gi)].map(m => +m[1]);
    const oled = /OLED/i.test(p.t);
    let pick = null;
    for (const it of items) {
      if (it.weak) continue;
      const bOk = it.b === 'DELL' ? /DELL|ALIENWARE/.test(T) : T.includes(' ' + it.b + ' ') || T.includes(' ' + it.b.replace(' ', '') + ' ');
      if (!bOk) continue;
      if (!(it.toks.every(k => T.includes(' ' + k + ' ')) || T.includes(' ' + it.toks.join('') + ' '))) continue;
      if (sz.length && !sz.some(v => Math.abs(v - it.s) <= 1)) continue;
      if (hzs.length && it.hz && !hzs.some(v => Math.abs(v - it.hz) / it.hz <= 0.1)) continue;
      if (oled !== !!it.o) continue;
      if (!pick || it.toks.join('').length > pick.toks.join('').length) pick = it;
    }
    if (pick) { const cur = best[pick.i]; if (!cur || (p.stock && !cur.stock) || (p.stock === cur.stock && p.price < cur.price)) best[pick.i] = p; }
    else if (p.keepUnmatched) (window.__unmatched = window.__unmatched || []).push(p);
  }
  return Object.entries(best).map(([i, p]) => [+i, p.price, p.was || null, p.url, p.stock ? 1 : 0]);
};
const BAD = /open.?box|refurb|b-?grade|ex-?display|clearance|pre-?owned/i;

/* ---------- CURRYS (on https://www.currys.co.uk) ---------- */
/* also collects unmatched gaming monitors into window.__unmatched for new-monitor detection */
(async () => {
  window.__unmatched = [];
  const h = await fetch('/gaming/pc-gaming/gaming-monitors?start=0&sz=300').then(r => r.text());
  const d = new DOMParser().parseFromString(h, 'text/html');
  const prods = [...d.querySelectorAll('.product-item-element')].map(t => {
    const txt = t.textContent.replace(/\s+/g, ' ');
    const name = (t.querySelector('h2,h3,[class*="product-name"]')?.textContent || '').trim().replace(/\s+/g, ' ');
    const a = [...t.querySelectorAll('a[href]')].find(a => /\/products\//.test(a.getAttribute('href')));
    const price = +((txt.match(/£([\d,]+\.\d{2})(?! per month)/) || [])[1] || '0').replace(',', '');
    const save = +((txt.match(/Save\s*£([\d,]+\.\d{2})/) || [])[1] || '0').replace(',', '');
    const res = (txt.match(/(\d{4}) ?x ?(\d{3,4}) ?p/) || []);
    const hz = (txt.match(/Refresh rate: (\d+) ?Hz/) || [])[1];
    const rt = (txt.match(/Response time: ([\d.]+) ?ms/) || [])[1];
    const rating = txt.match(/([\d.]+)\/5 (\d+) reviews/) || [];
    const id = ((a && a.getAttribute('href')) || '').match(/(\d+)\.html/);
    return { t: name + ' ' + (hz ? hz + 'Hz' : ''), name, price, was: save ? Math.round((price + save) * 100) / 100 : null,
      url: id ? id[1] : null, stock: /out of stock|sold out/i.test(txt) ? 0 : 1, keepUnmatched: true,
      res: res[1] ? res[1] + 'x' + res[2] : null, hz: hz ? +hz : null, rt: rt || null,
      rating: rating[1] ? +rating[1] : null, nrev: rating[2] ? +rating[2] : null };
  }).filter(p => p.price > 0 && p.url && !BAD.test(p.name));
  window.__out = window.__match(prods);
  window.__new = window.__unmatched.filter(p => p.res && /gaming monitor/i.test(p.name))
    .map(p => [p.name, p.price, p.was, p.url, p.stock, p.res, p.hz, p.rt, p.rating, p.nrev]);
  window.__status = `currys: ${prods.length} listings, ${window.__out.length} matched, ${window.__new.length} new candidates`;
})();
/* then: JSON.stringify(window.__out)  -> results/currys.json
         JSON.stringify(window.__new)  -> results/currys_new.json */

/* ---------- SCAN (on https://www.scan.co.uk/shop/computer-hardware/monitors/all — navigate there first; reads live DOM) ---------- */
(() => {
  const prods = [...document.querySelectorAll('li.product[data-wpid]')].map(li => {
    const a = li.querySelector('a[href^="/products/"]'); const price = +li.dataset.price; const disc = +li.dataset.discount || 0;
    const txt = li.textContent;
    return { t: (li.dataset.description || '') + ' ' + (li.querySelector('img')?.title || ''), price,
      was: disc > 0 ? Math.round((price + disc) * 100) / 100 : null, url: a ? a.getAttribute('href').replace('/products/', '') : null,
      stock: !/out of stock|pre-?order|due/i.test(txt) || /in stock/i.test(txt) ? 1 : 0 };
  }).filter(p => p.price > 0 && p.price < 20000 && p.url && !BAD.test(p.t + p.url));
  const u = {}; prods.forEach(p => u[p.url] = p);
  window.__out = window.__match(Object.values(u));
  window.__status = `scan: ${Object.keys(u).length} listings, ${window.__out.length} matched`;
})();

/* ---------- OVERCLOCKERS (on https://www.overclockers.co.uk — any page) ---------- */
/* their grid caps at ~40 results per query, so many query x sort combos are merged */
(async () => {
  const u = {};
  const rules = ['relevance', 'rating-desc', 'price-ascending', 'price-descending'];
  const qs = ['gaming%20monitor', 'oled%20monitor', '144hz', '240hz', 'asus%20monitor', 'lg%20monitor', 'samsung%20monitor', 'msi%20monitor',
    'gigabyte%20monitor', 'aoc%20monitor', 'acer%20monitor', 'dell%20monitor', 'philips%20monitor', 'benq%20monitor'];
  for (const q of qs) for (const r of rules) {
    const h = await fetch(`/on/demandware.store/Sites-Overclockers-UK-Site/en_GB/Search-UpdateGrid?cgid=CAT-0800000&q=${q}&srule=${r}&start=0&sz=60`).then(r => r.text());
    const d = new DOMParser().parseFromString(h, 'text/html');
    [...d.querySelectorAll('.product-tile-row')].forEach(x => {
      const a = x.querySelector('.pdp-link a, a[href$=".html"]'); const sale = x.querySelector('.sales .value')?.getAttribute('content');
      const list = x.querySelector('.strike-through .value')?.getAttribute('content'); const txt = x.textContent.replace(/\s+/g, ' ');
      const href = a?.getAttribute('href') || ''; const code = (href.match(/\/(MON-[A-Z]+-\d+)\.html$/) || [])[1];
      if (href && !/\/BG-/.test(href)) u[href] = { t: (x.querySelector('img')?.title || '') + ' ' + txt.slice(0, 300), price: +sale, was: list ? +list : null,
        url: code ? code.replace('MON-', '') : href.replace(/^\//, '').replace(/\.html$/, ''), stock: /In Stock/i.test(txt) ? 1 : 0 };
    });
  }
  window.__out = window.__match(Object.values(u).filter(p => p.price > 0 && !BAD.test(p.t)));
  window.__status = `ocuk: ${Object.keys(u).length} listings, ${window.__out.length} matched`;
})();

/* ---------- EBUYER (on https://www.ebuyer.com) ---------- */
(async () => {
  const u = {};
  const qs = ['gaming monitor', 'oled monitor', '4k monitor', 'ultrawide monitor', 'curved monitor', 'asus monitor', 'lg monitor', 'samsung monitor',
    'msi monitor', 'gigabyte monitor', 'aoc monitor', 'acer monitor', 'philips monitor', 'benq monitor', 'dell monitor', 'iiyama monitor'];
  for (const q of qs) for (let pg = 1; pg <= 2; pg++) {
    const h = (await fetch('/search?q=' + encodeURIComponent(q) + '&dcp=' + pg).then(r => r.text())).replace(/\\"/g, '"');
    for (const m of h.matchAll(/"brand":"([^"]*)","name":"([^"]*)".*?"price":([\d.]+),"frasersPlusPrice":[^,]*,"discountedPrice":([\d.]+|null),"key":"(\d+)","productUrl":"([^"]*)"/g)) {
      const price = m[4] !== 'null' ? +m[4] : +m[3]; const was = m[4] !== 'null' && +m[3] > +m[4] ? +m[3] : null;
      u[m[5]] = { t: m[1] + ' ' + m[2], price, was, url: m[6].split('#')[0], stock: 1 };
    }
  }
  window.__out = window.__match(Object.values(u).filter(p => p.price > 0 && !BAD.test(p.t)));
  window.__status = `ebuyer: ${Object.keys(u).length} listings, ${window.__out.length} matched`;
})();

/* ---------- BOX (on https://box.co.uk) ---------- */
(async () => {
  const all = [];
  for (let pg = 1; pg <= 4; pg++) { const j = await fetch('/api/products?category_id=53819&page=' + pg + '&limit=100&showBy=position&sort_by=asc').then(r => r.json());
    if (!j.products?.length) break; all.push(...j.products); }
  const prods = all.map(p => { const a = p.attributes || {}; const price = +(a.special_price || a.price);
    const was = a.price && a.special_price && +a.price > +a.special_price ? +a.price : null;
    return { t: (a.name || '') + ' ' + (p.sku || ''), price, was, url: a.url_key, stock: p.qty > 0 ? 1 : 0 }; })
    .filter(p => p.price > 0 && !BAD.test(p.t));
  window.__out = window.__match(prods);
  window.__status = `box: ${prods.length} listings, ${window.__out.length} matched`;
})();

/* ---------- ARGOS (on https://www.argos.co.uk) ---------- */
(async () => {
  const u = {};
  for (const q of ['gaming-monitor', 'oled-monitor', 'monitor']) for (let pg = 1; pg <= 4; pg++) {
    const h = await fetch(`/search/${q}/` + (pg > 1 ? `opt/page:${pg}/` : '')).then(r => r.text());
    const d = new DOMParser().parseFromString(h, 'text/html');
    const cards = [...d.querySelectorAll('[data-test="component-product-card"]')]; if (!cards.length) break;
    cards.forEach(c => { const id = c.getAttribute('data-product-id'); const txt = c.textContent.replace(/\s+/g, ' ');
      const prices = (txt.match(/£[\d,]+\.\d{2}/g) || []).map(x => +x.replace(/[£,]/g, '')); const was = (txt.match(/Was £([\d,]+\.\d{2})/i) || [])[1];
      if (id && prices.length) u[id] = { t: txt.replace(/Sponsored|Add to wishlist/g, '').slice(0, 200), price: prices[0], was: was ? +was.replace(',', '') : null, url: id, stock: 1 }; });
  }
  window.__out = window.__match(Object.values(u).filter(p => !BAD.test(p.t)));
  window.__status = `argos: ${Object.keys(u).length} listings, ${window.__out.length} matched`;
})();

/* ---------- DELL UK (on https://www.dell.com/en-gb/...) ---------- */
/* set window.__DELL = {index:'aw2725d', ...} from `python3 tools/update.py dellmodels` before running */
(async () => {
  const out = [];
  for (const [i, m] of Object.entries(window.__DELL)) {
    const h = await fetch('/en-gb/shop/search/' + m + '?t=Shopping').then(r => r.text());
    const t = new DOMParser().parseFromString(h, 'text/html').body.textContent;
    const re = /\{"offerid":"([^"]+)".*?"productData":\{"shopUrl":"([^"]+)","marketPrice":"([\d.]+)","dellPrice":"([\d.]+)"\}/g;
    for (const x of t.matchAll(re)) { if (new RegExp('-' + m + '/').test(x[2].toLowerCase())) {
      const p = +x[4], w = +x[3]; out.push([+i, p, w > p ? w : null, x[2].replace('https://www.dell.com/en-gb/shop/', ''), 1]); break; } }
  }
  window.__out = out; window.__status = `dell: ${out.length} matched`;
})();

/* ---------- AMAZON UK (on https://www.amazon.co.uk) ---------- */
/* set window.__AZM = [[index, 'Brand', 'Model'], ...] from `python3 tools/update.py amazonmodels`.
   Runs in the background (~2-3 min); poll window.__azDone, then read window.__out */
(() => {
  window.__out = []; window.__azDone = false;
  (async () => {
    const N = s => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    for (const [i, b, m] of window.__AZM) {
      const toks = N(m).split(' ').filter(t => /\d/.test(t) && !/^\d+$/.test(t)); const joined = toks.join('');
      try {
        const h = await fetch('/s?k=' + encodeURIComponent(b + ' ' + m + ' monitor')).then(r => r.text());
        if (/captcha/i.test(h.slice(0, 8000))) { window.__azCaptcha = true; break; }
        const d = new DOMParser().parseFromString(h, 'text/html');
        const hit = [...d.querySelectorAll('[data-component-type="s-search-result"]')].find(el => {
          const raw = (el.querySelector('[data-cy="title-recipe"]') || el).textContent; if (/Sponsored/.test(raw)) return false;
          const words = ' ' + N(raw) + ' ';
          return toks.length && (toks.every(k => words.includes(' ' + k + ' ')) || words.includes(' ' + joined + ' '));
        });
        if (hit) { const p = hit.querySelector('.a-price:not(.a-text-price) .a-offscreen')?.textContent; const w = hit.querySelector('.a-price.a-text-price .a-offscreen')?.textContent;
          if (p) { const pv = +p.replace(/[£,]/g, ''), wv = w ? +w.replace(/[£,]/g, '') : null; window.__out.push([i, pv, wv && wv > pv ? wv : null, hit.dataset.asin, 1]); } }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 300));
    }
    window.__azDone = true;
  })();
})();


/* =====================================================================
   NEW SHOPS (Dec 2026) — blocks added by scheduled runs go below.
   Each block: build prods [{t, price, was, url:FULL_URL, stock}], then
   window.__out = window.__match(prods); window.__status = '...';
   Brand stores: set window.__L from `update.py matchlist BRAND`.
   ===================================================================== */

/* ---------- LAPTOPS DIRECT (on https://www.laptopsdirect.co.uk — any page; added 2026-12-10) ---------- */
/* server-rendered .OfferBox tiles, 24 per page, ~19 pages of all monitors; results carry FULL URLs */
(async () => {
  const u = {};
  for (let pg = 1; pg <= 40; pg++) {
    const h = await fetch('/ct/monitors-and-projectors/monitors?pageNumber=' + pg).then(r => r.text());
    const d = new DOMParser().parseFromString(h, 'text/html');
    const bs = [...d.querySelectorAll('.OfferBox')]; if (!bs.length) break;
    let newc = 0;
    bs.forEach(b => {
      const a = b.querySelector('a[href$="/version.asp"]'); if (!a) return;
      const href = 'https://www.laptopsdirect.co.uk' + a.getAttribute('href');
      const name = (b.querySelector('.OfferBoxTitle, h2, .offerboxtitle')?.textContent || a.textContent || '').replace(/\s+/g, ' ').trim();
      const price = +((b.querySelector('.offerprice')?.textContent || '').replace(/[£,\s]/g, ''));
      const save = +(((b.querySelector('.SavingsPrice')?.textContent || '').match(/£([\d,.]+)/) || [])[1] || '0').replace(',', '');
      const txt = b.textContent.replace(/\s+/g, ' ');
      if (!u[href]) newc++;
      u[href] = { t: name, price, was: save ? Math.round((price + save) * 100) / 100 : null, url: href, stock: /out of stock|sold out|coming soon/i.test(txt) ? 0 : 1 };
    });
    if (!newc) break;
  }
  window.__out = window.__match(Object.values(u).filter(p => p.price > 0 && !BAD.test(p.t + p.url)));
  window.__status = `laptopsdirect: ${Object.keys(u).length} listings, ${window.__out.length} matched`;
})();
/* then: JSON.stringify(window.__out) -> results/laptopsdirect.json */
/* ---------- JOHN LEWIS (on https://www.johnlewis.com — any page; added 2026-12-10) ---------- */
/* products live in each search page's __NEXT_DATA__ (productId/title/variantPriceRange); 72 per page */
(async () => {
  const u = {};
  const walk = (o, f) => { if (o && typeof o === 'object') { if (o.productId && o.title && o.variantPriceRange) f(o); for (const k in o) walk(o[k], f); } };
  for (const q of ['gaming monitor', 'oled monitor', 'monitor']) for (let pg = 1; pg <= 5; pg++) {
    const h = await fetch('/search?search-term=' + encodeURIComponent(q) + '&page=' + pg).then(r => r.text());
    const m = h.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/); if (!m) break;
    let nw = 0;
    walk(JSON.parse(m[1]), o => { const id = o.productId; if (!u[id]) nw++;
      const price = +o.variantPriceRange.value.min; const rh = o.variantPriceRange.reductionHistory || [];
      const w = rh.length ? +String(rh[0].display?.min || '').replace(/[^\d.]/g, '') : 0;
      u[id] = { t: o.title, price, was: w > price ? w : null, url: 'https://www.johnlewis.com' + o.url, stock: o.outOfStock ? 0 : 1 }; });
    if (!nw) break;
  }
  window.__out = window.__match(Object.values(u).filter(p => p.price > 0 && !BAD.test(p.t)));
  window.__status = `johnlewis: ${Object.keys(u).length} listings, ${window.__out.length} matched`;
})();
/* then: JSON.stringify(window.__out) -> results/johnlewis.json */
/* Tried 2026-12-10 and skipped: Novatech (Cloudflare bot check), Amazon UK (blocked by the built-in browser) */
/* ---------- SAMSUNG UK (on https://www.samsung.com/uk/monitors/gaming/ ; window.__L from `matchlist SAMSUNG`; added 2026-12-11) ---------- */
/* uses the finder API the page itself calls (searchapi.samsung.com, CORS-allowed from samsung.com). promotionPrice = current, price = RRP.
   Hz is stripped from titles (dual-mode monitors list only one rate) and the G-series (G93SD -> G9) is added so match tokens line up. */
(async () => {
  const prods = [];
  for (let start = 1; start <= 301; start += 100) {
    const j = await fetch(`https://searchapi.samsung.com/v6/front/b2c/product/finder/newhybris?type=07010000&siteCode=uk&start=${start}&num=100&sort=newest&onlyFilterInfoYN=N&keySummaryYN=Y`).then(r => r.json());
    const pl = j.response?.resultData?.productList || []; if (!pl.length) break;
    for (const f of pl) for (const m of f.modelList || []) {
      const price = +(m.promotionPrice || m.price || 0); if (!price) continue;
      const list = +(m.price || 0), lw = +(m.lowestWasPrice || 0); const w = Math.max(list, lw);
      const name = (m.displayName || f.fmyMarketingName || '').replace(/\d{2,4}\s*Hz/gi, ' ');
      const ser = [...name.matchAll(/\bG(\d)\d{1,2}[A-Z]{0,2}\b/g)].map(x => 'G' + x[1]).join(' ');
      prods.push({ t: 'SAMSUNG ' + name + ' ' + ser + ' ' + m.modelCode, price, was: w > price ? w : null,
        url: 'https://www.samsung.com' + m.pdpUrl, stock: /outOfStock|soldOut/i.test(m.ctaType + ' ' + (m.stockStatusText || '')) ? 0 : 1 });
    }
    if (pl.length < 100) break;
  }
  window.__out = window.__match(prods.filter(p => !BAD.test(p.t)));
  window.__status = `samsung: ${prods.length} priced listings, ${window.__out.length} matched`;
})();
/* then: JSON.stringify(window.__out) -> results/samsung.json */
/* Tried 2026-12-11 and skipped: LG UK (PLP is rendered from a Coveo search API needing a token; DOM only holds ~13 cards),
   AO (ld+json ItemList only has 12 items and /l/<cat>/<page>/ pagination does not page server-side),
   Amazon UK (still blocked by the built-in browser). Not tried yet: ASUS eShop, MSI UK Store, Lenovo, Acer, Very. */
/* ---------- MSI UK STORE (on https://uk-store.msi.com — any page; window.__L from `matchlist MSI`; added 2026-12-13) ---------- */
/* Shopify store: /collections/all-monitors/products.json lists every monitor with price, compare_at_price and availability.
   Check MAG 272F X24 vs MAG 272F (index 148) by hand — the bare "272F" token also matches the X24 model. */
(async () => {
  const prods = [];
  for (let pg = 1; pg <= 5; pg++) {
    const j = await fetch('/collections/all-monitors/products.json?limit=250&page=' + pg).then(r => r.json());
    if (!j.products?.length) break;
    for (const p of j.products) { const v = p.variants[0]; const price = +v.price; const w = +(v.compare_at_price || 0);
      prods.push({ t: 'MSI ' + p.title.replace(/^MSI\s+/i, ''), price, was: w > price ? w : null, url: 'https://uk-store.msi.com/products/' + p.handle, stock: p.variants.some(x => x.available) ? 1 : 0 }); }
    if (j.products.length < 250) break;
  }
  window.__out = window.__match(prods.filter(p => p.price > 0 && !BAD.test(p.t)));
  window.__status = `msi: ${prods.length} listings, ${window.__out.length} matched`;
})();
/* then: JSON.stringify(window.__out) -> results/msi.json */
/* ---------- ACER UK STORE (on https://store.acer.com/en-gb/monitors ; window.__L from `matchlist ACER`; added 2026-12-13) ---------- */
/* Magento listing, ~15 monitors; titles omit the brand, so 'ACER ' is prefixed. Usually only 1-2 match the tracked list. */
(async () => {
  const h = await fetch('/en-gb/monitors?product_list_limit=all').then(r => r.text());
  const d = new DOMParser().parseFromString(h, 'text/html');
  const prods = [...d.querySelectorAll('.product-item')].map(x => { const a = x.querySelector('a.product-item-link') || x.querySelector('a[href]');
    const fp = +(x.querySelector('[data-price-type="finalPrice"]')?.getAttribute('data-price-amount') || 0);
    const op = +(x.querySelector('[data-price-type="oldPrice"]')?.getAttribute('data-price-amount') || 0);
    return { t: 'ACER ' + (a?.textContent || '').trim().replace(/\s+/g, ' '), price: fp, was: op > fp ? op : null, url: a?.href, stock: /out of stock/i.test(x.textContent) ? 0 : 1 }; })
    .filter(p => p.price > 0 && p.url && !BAD.test(p.t));
  window.__out = window.__match(prods);
  window.__status = `acer: ${prods.length} listings, ${window.__out.length} matched`;
})();
/* then: JSON.stringify(window.__out) -> results/acer.json */
/* Tried 2026-12-13 and skipped: ASUS eShop (shop.asus.com/uk redirects to the Taiwan site / 403 in the built-in browser),
   Very (Access Denied bot page), Amazon UK (still blocked by the built-in browser). Lenovo block added 2026-12-14 (below). */
/* ---------- LENOVO UK (on https://www.lenovo.com/gb/en/ — any page; added 2026-12-14) ---------- */
/* uses the search API the site itself calls (openapi.lenovo.com, works from lenovo.com with credentials).
   Only 4 Lenovo models are tracked and their match-list tokens are weak (e.g. empty for "Legion 25-10"), so this block
   maps product names to data.json indexes directly. inventoryStatus 1 = in stock, 2 = treated as out of stock.
   As of 2026-12-14 only Legion 25-10 (137) and LOQ 27Q-10 (248) are listed; Legion Pro 27UD-10 and Legion 27Q-2c are not. */
(async () => {
  const MAP = [[/^Legion Pro 27UD-10/i, 102], [/^Legion 25-10/i, 137], [/^Legion 27Q-2c/i, 240], [/^LOQ 27Q-10/i, 248]];
  const u = {};
  for (const q of ['legion monitor', 'loq monitor', 'gaming monitor']) {
    const j = await fetch('https://openapi.lenovo.com/gb/en/ofp/search/global/cache/products/get/_tsc?text=' + encodeURIComponent(q) + '&rows=60&sort=Recommended&contentNum=0&productNum=60', { credentials: 'include' }).then(r => r.json());
    for (const g of j.data?.data || []) for (const p of g.products || []) {
      if (!(p.categoryPath || []).some(c => /Monitors/i.test(c))) continue;
      const hit = MAP.find(([re]) => re.test(p.productName)); if (!hit) continue;
      const price = +p.finalPrice, w = +p.webPrice;
      u[hit[1]] = [hit[1], price, w > price ? w : null, 'https://www.lenovo.com/gb/en' + p.url, p.inventoryStatus === 1 ? 1 : 0];
    }
  }
  window.__out = Object.values(u); window.__status = `lenovo: ${window.__out.length} matched`;
})();
/* then: JSON.stringify(window.__out) -> results/lenovo.json */
/* Run 2026-12-14: Amazon UK still blocked by the built-in browser ("Claude cannot access this site"); LG, AO, ASUS, Very, Novatech not retried (see notes above). */
/* Run 2026-12-16: Amazon UK still blocked by the built-in browser. LG UK: the page gets a Coveo token from /ncms/eu/api/v1/coveo/token, but reading that token was refused by the run's permission check, so no LG block yet. ASUS, Very, AO, Novatech not retried. */
/* Run 2026-12-17: Amazon UK still blocked by the built-in browser. AO now serves a Cloudflare "Just a moment" check (403) on /l/ pages; ASUS eShop still 403.
   Not retried: LG (token read refused 2026-12-16), Very, Novatech (bot checks). Argos returned one bogus £30 row (index 173) - drop sub-£40 Argos rows by hand.
   MSI store: drop the 272F row (148) - it matches MAG 272F X24. */
/* Run 2026-12-20: Amazon UK still blocked by the built-in browser; LG, ASUS, Very, AO, Novatech not retried (see notes above).
   Overclockers: "M27Q2" (GIG-06412) is NOT "M27Q2 QD" (index 103, GIG-09222) - the matcher picks the cheaper plain model, so correct that row by hand.
   Argos bogus 30-pound row (173) and MSI 272F X24 row (148) dropped by hand again.
   update.py now attaches Currys offers from currys_new.json to tracked monitors with no model code in the name (e.g. "Odyssey G5"); they used to be lost. */
/* Run 2026-12-21: Amazon UK still blocked by the built-in browser; LG, ASUS, Very, AO, Novatech not retried (see notes above).
   Tip: instead of pasting the match list on every site, collect the raw prods array in the page and return
   JSON.stringify(prods) + ' '.repeat(120000). The oversized result is saved to a file, and __match can then run locally in Node.
   Acer: wait for the page to finish loading before the fetch - the first try returned 0 items. Hand fixes as on 2026-12-20 (M27Q2 QD, Argos sub-40, MSI 272F).
   Savings: scrimpr's "scancom" page is a home & garden brand, not Scan Computers - don't use it for Scan cashback. */
/* Run 2026-12-22: Amazon UK still blocked by the built-in browser. ASUS eShop still 403. Very: homepage loads but search returns "Access Denied" (403).
   Novatech: homepage is now a B2B site; /products/monitors/ pages sit behind a Cloudflare "Just a moment" check (403) - skipped. LG, AO not retried.
   Laptops Direct no longer lists the LG 27GM950B in its monitor category. Hand fixes as on 2026-12-20 (M27Q2 QD -> GIG-09222, Argos sub-40 row 173, MSI 272F row 148). */
/* Run 2026-12-24: Amazon UK still blocked by the built-in browser; LG, ASUS, Very, AO, Novatech not retried (see notes above).
   Used the 2026-12-21 tip throughout (return raw prods + padding, then run __match locally in Node) - works for every __match shop.
   Hand fixes as before: M27Q2 QD (103) -> GIG-09222, Argos sub-40 row 173 dropped, MSI 272F row 148 dropped. */
/* Run 2026-12-26: Amazon UK still blocked by the built-in browser; LG, ASUS, Very, AO, Novatech not retried (see notes above).
   Raw-prods + local __match used for every shop again. Hand fixes as before (M27Q2 QD 103 -> GIG-09222, Argos sub-40 row 173, MSI 272F row 148).
   Savings: scrimpr's Currys and John Lewis pages returned errors to WebFetch today; scrimpr's Argos page came back as a stale October copy - don't trust it. */
