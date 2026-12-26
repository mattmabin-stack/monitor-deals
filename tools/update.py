#!/usr/bin/env python3
"""UK Monitor Deals — data tool.

  python3 tools/update.py matchlist      -> prints window.__L string for scrapers.js
  python3 tools/update.py dellmodels     -> prints window.__DELL object
  python3 tools/update.py amazonmodels   -> prints window.__AZM array
  python3 tools/update.py merge          -> reads results/<shop>.json, updates data.json + meta.json,
                                            renders index.html, writes summary.md
  python3 tools/update.py render         -> renders index.html only

Run from the folder that holds data.json, meta.json, savings.json, template.html.
results/ file names: currys.json currys_new.json amazon.json scan.json ocuk.json
                     ebuyer.json box.json argos.json dell.json
Each result file is a JSON array of [index, price, was|null, slugOrId, inStock].
A missing result file means "that shop could not be checked": its old offers are kept.
"""
import json, os, re, sys, statistics, datetime

TODAY = datetime.date.today().isoformat()
SHOPS = {
    'currys': ('Currys',        lambda s: f"https://www.currys.co.uk/products/monitor-{s}.html"),
    'amazon': ('Amazon UK',     lambda s: f"https://www.amazon.co.uk/dp/{s}"),
    'scan':   ('Scan',          lambda s: f"https://www.scan.co.uk/products/{s}"),
    'ocuk':   ('Overclockers',  lambda s: f"https://www.overclockers.co.uk/{s}.html" if '/' in str(s) else f"https://www.overclockers.co.uk/x/MON-{s}.html"),
    'ebuyer': ('Ebuyer',        lambda s: f"https://www.ebuyer.com/{s}"),
    'box':    ('Box',           lambda s: f"https://box.co.uk/{s}"),
    'argos':  ('Argos',         lambda s: f"https://www.argos.co.uk/product/{s}"),
    'dell':   ('Dell UK',       lambda s: f"https://www.dell.com/en-gb/shop/{s}"),
    # Added Dec 2026 — scrapers are written by the first scheduled run (see README "Adding a shop").
    # Result rows for these shops carry the FULL product URL in the slug position.
    'samsung':       ('Samsung UK',     lambda s: s),
    'lg':            ('LG UK',          lambda s: s),
    'asus':          ('ASUS eShop',     lambda s: s),
    'msi':           ('MSI UK Store',   lambda s: s),
    'lenovo':        ('Lenovo UK',      lambda s: s),
    'acer':          ('Acer UK',        lambda s: s),
    'johnlewis':     ('John Lewis',     lambda s: s),
    'very':          ('Very',           lambda s: s),
    'laptopsdirect': ('Laptops Direct', lambda s: s),
    'ao':            ('AO',             lambda s: s),
    'novatech':      ('Novatech',       lambda s: s),
}
BRAND_STORES = {'samsung': 'SAMSUNG', 'lg': 'LG', 'asus': 'ASUS', 'msi': 'MSI', 'lenovo': 'LENOVO', 'acer': 'ACER'}

def N(s): return re.sub(r'[^A-Z0-9]+', ' ', s.upper()).strip()
def toks(m): return [t for t in N(m).split() if re.search(r'\d', t) and not t.isdigit()]
def load(p, default=None):
    return json.load(open(p)) if os.path.exists(p) else default

def matchlist(d, brand=None):
    """Full list (position = index), or one brand's monitors with explicit 'index#' prefixes."""
    row = lambda x: f"{x['b'].upper()}|{' '.join(toks(x['m']))}|{x['s']}|{x.get('hz') or 0}|{1 if 'OLED' in x['p'] else 0}"
    if brand:
        return ';'.join(f"{i}#{row(x)}" for i, x in enumerate(d) if x['b'].upper() == brand.upper())
    return ';'.join(row(x) for x in d)

def best_price(x):
    o = [p for p in x.get('o', []) if p.get('stock', 1)]
    return min((p['price'] for p in o), default=None)

def parse_new(row):
    name, price, was, pid, stock, res, hz, rt, rating, nrev = row
    brand = name.split()[0]
    BR = {'SAMSUNG': 'Samsung', 'GIGABYTE': 'Gigabyte', 'PHILIPS': 'Philips', 'ACER': 'Acer', 'KOORUI': 'Koorui', 'AROZZI': 'Arozzi',
          'SONY': 'Sony', 'XIAOMI': 'Xiaomi', 'LENOVO': 'Lenovo', 'HISENSE': 'Hisense', 'IIYAMA': 'iiyama'}
    model = re.split(r'\s(?:Full HD|Quad HD|Ultra Wide|Wide Quad|WQHD|4K|Ultra HD|UHD|Dual Quad|Dual QHD|5K|QHD|WFHD|\d{2}(?:\.\d)?["”])', name[len(brand) + 1:])[0].strip()
    size = re.search(r'([\d.]+) ?(?:"|”|inch)', name)
    panel = 'QD-OLED' if re.search('QD-OLED', name, re.I) else 'OLED' if re.search('OLED', name, re.I) else 'IPS LCD' if re.search('IPS', name) else 'VA LCD' if re.search(r'\bVA\b', name) else 'LCD'
    if not size or not res: return None
    off = dict(shop='Currys', price=price, url=SHOPS['currys'][1](pid), stock=stock)
    if was: off['was'] = was
    if rating: off['rating'], off['nrev'] = rating, nrev
    item = dict(b=BR.get(brand, brand), m=model, p=panel, r=res, s=float(size.group(1)), c=1 if re.search('curved', name, re.I) else 0, o=[off], added=TODAY)
    if hz: item['hz'] = hz
    if rt: item['S'] = {'rt': rt}
    return item

RANK = {'Best In Class': 4, 'Recommended': 3, 'Similar': 2, 'Not Recommended': 0}

def pick_dotw(d):
    """Deal of the week: in-stock UK offer, rated Recommended/Best In Class, biggest real saving."""
    best = None
    for i, x in enumerate(d):
        offers = [o for o in x.get('o', []) if o.get('stock', 1)]
        if not offers or RANK.get(x.get('t'), 1) < 3: continue
        p = offers[0]['price']
        was = offers[0].get('was') or 0
        pct = (1 - p / was) * 100 if was > p else 0
        hi = max(o['price'] for o in offers)
        spread = (hi - p) / p * 100 if len(offers) > 1 else 0
        score = pct + 0.6 * spread + (6 if RANK.get(x.get('t')) == 4 else 0) + min(len(offers), 5)
        if pct < 8 and spread < 8: continue
        if not best or score > best[0]: best = (score, i)
    return best[1] if best else None

def ensure_dotw(d, meta, force=False):
    cur = (meta.get('dotw') or {}).get('i')
    still_ok = cur is not None and cur < len(d) and any(o.get('stock', 1) for o in d[cur].get('o', []))
    if force or not still_ok or datetime.date.today().weekday() == 0 and meta.get('dotw', {}).get('date') != TODAY:
        i = pick_dotw(d)
        if i is not None:
            meta['dotw'] = {'i': i, 'date': TODAY, 'b': d[i]['b'], 'm': d[i]['m']}
    return meta

def render(d, meta, savings):
    t = open('template.html').read()
    t = t.replace('/*DATA*/', json.dumps(d, separators=(',', ':'), ensure_ascii=False))
    t = t.replace('/*SAVINGS*/', json.dumps(savings, separators=(',', ':'), ensure_ascii=False))
    t = t.replace('/*META*/', json.dumps(meta, separators=(',', ':'), ensure_ascii=False))
    open('index.html', 'w').write(t)

def merge():
    d = load('data.json'); meta = load('meta.json', {'shops': {}}); savings = load('savings.json', [])
    before = {i: best_price(x) for i, x in enumerate(d)}
    checked, failed = [], []
    for key, (shop, url) in SHOPS.items():
        rows = load(f'results/{key}.json')
        if rows is None:
            failed.append(shop); continue
        checked.append(shop)
        for x in d:  # keep Currys ratings, then drop this shop's old offers
            x['_rating'] = next(((o.get('rating'), o.get('nrev')) for o in x.get('o', []) if o['shop'] == shop and o.get('rating')), None)
            x['o'] = [o for o in x.get('o', []) if o['shop'] != shop]
        for i, price, was, slug, stock in rows:
            if not price or price > 20000 or i >= len(d): continue
            if url(slug) == slug and not str(slug).startswith('http'): continue  # full-URL shops: skip malformed rows
            o = dict(shop=shop, price=price, url=url(slug), stock=stock)
            if was and was > price: o['was'] = was
            if d[i].get('_rating'): o['rating'], o['nrev'] = d[i]['_rating']
            d[i]['o'].append(o)
        meta['shops'][shop] = TODAY
    for x in d: x.pop('_rating', None)
    # new Currys monitors
    added = []
    # Same brand + name + size (+/-0.6") + Hz = a monitor we already track whose name has no model code
    # (e.g. "Odyssey G5"), which the scraper's token match skips: attach the Currys offer to it.
    def known(it):
        for x in d:
            if x['b'].upper() == it['b'].upper() and N(x['m']) == N(it['m']) and abs(x['s'] - it['s']) <= 0.6 \
               and (not x.get('hz') or not it.get('hz') or abs(x['hz'] - it['hz']) <= 5): return x
    for row in load('results/currys_new.json', []) or []:
        it = parse_new(row)
        if not it: continue
        x = known(it)
        if x is None: d.append(it); added.append(it)
        else:
            cur = next((o for o in x.setdefault('o', []) if o['shop'] == 'Currys'), None)
            new = it['o'][0]
            if cur is None: x['o'].append(new)
            elif (new['stock'], -new['price']) > (cur.get('stock', 1), -cur['price']): x['o'].remove(cur); x['o'].append(new)
    # outlier guard + sort
    dropped = []
    for x in d:
        offers = x.get('o', [])
        if len(offers) >= 3:
            keep = []
            for o in offers:
                med = statistics.median([p['price'] for p in offers if p is not o])
                (dropped if (o['price'] > med * 1.6 or o['price'] < med * 0.5) else keep).append(o)
            x['o'] = keep
        if x.get('o'):
            x['o'].sort(key=lambda o: (0 if o.get('stock', 1) else 1, o['price'])); x.pop('est', None)
    meta['updated'] = TODAY
    ensure_dotw(d, meta)
    json.dump(d, open('data.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    json.dump(meta, open('meta.json', 'w'), indent=1)
    render(d, meta, savings)
    # summary
    drops, rises = [], []
    for i, x in enumerate(d[:len(before)]):
        a, b = before[i], best_price(x)
        if a and b and abs(b - a) / a >= 0.05:
            (drops if b < a else rises).append((x['b'], x['m'], a, b, x['o'][0]['shop']))
    drops.sort(key=lambda r: r[3] - r[2])
    L = [f"# Update {TODAY}", f"Shops checked: {', '.join(checked) or 'none'}"]
    if failed: L.append(f"Shops NOT checked (old prices kept): {', '.join(failed)}")
    L.append(f"Monitors: {len(d)} ({len(added)} new) · with a UK price: {sum(1 for x in d if x.get('o'))} · with expert reviews: {sum(1 for x in d if x.get('rv'))}")
    L.append("\n## Biggest price drops (best UK price, ≥5%)")
    L += [f"- {b} {m}: £{a:.2f} → £{n:.2f} at {s} (−{round((1-n/a)*100)}%)" for b, m, a, n, s in drops[:15]] or ['- none']
    L.append("\n## New monitors")
    L += [f"- {x['b']} {x['m']} {x['s']}\" {x['r']} {x.get('hz','?')}Hz — £{x['o'][0]['price']} at Currys" for x in added] or ['- none']
    if meta.get('dotw'):
        x = d[meta['dotw']['i']]; L.append(f"\n## Deal of the week (picked {meta['dotw']['date']})\n- {x['b']} {x['m']}: £{x['o'][0]['price']} at {x['o'][0]['shop']}")
    L.append(f"\nPrice rises ≥5%: {len(rises)} · outlier offers dropped: {len(dropped)}")
    open('summary.md', 'w').write('\n'.join(L))
    print('\n'.join(L))

if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'merge'
    d = load('data.json')
    if cmd == 'matchlist': print(matchlist(d, sys.argv[2] if len(sys.argv) > 2 else None))
    elif cmd == 'dellmodels':
        print(json.dumps({i: t[0].lower() for i, x in enumerate(d) if x['b'] == 'Dell' and (t := toks(x['m']))}))
    elif cmd == 'amazonmodels':
        print(json.dumps([[i, x['b'], x['m']] for i, x in enumerate(d) if x.get('sku')], ensure_ascii=False))
    elif cmd == 'render': render(d, load('meta.json', {}), load('savings.json', []))
    elif cmd == 'dotw':
        m = ensure_dotw(d, load('meta.json', {'shops': {}}), force=True); json.dump(m, open('meta.json', 'w'), indent=1)
        print(m.get('dotw')); render(d, m, load('savings.json', []))
    else: merge()
