# Simple POS Billing — ERP Suite

**Bill bhi, khata bhi — 30 second mein.** A static web app for small
Pakistani shops: fast billing with a bill-verification QR on an 80mm
thermal receipt (or a full A4 invoice), a complete digital khata (customer
udhaar, supplier khata, daily cash book, day-close, wa.me reminders),
12 shop-type templates + custom categories, and one-tap backup + restore.

- **100% static.** No build step, no server, no database, no CDN.
  Everything is vendored locally; the app works offline and from `file://`
  as well as GitHub Pages.
- **Free tier + Pro.** Free forever within caps (100 bills/mo, 100 products,
  50 khata customers, 20 suppliers). Pro Rs 499/mo or Rs 4,999/yr.
  The "Pro Lein" button honestly says purchase is not live in this demo —
  no fake checkout anywhere.
- **Honest by design.** Every bill says "Ye FBR invoice nahi hai".
  No FBR claims, no fake "synced to cloud" state, no profit figure
  (there is no cost price, so an honest P&L is impossible).
- **Business name + category are customisable** (Settings): rename the
  business, add a second business and switch between them, add your own
  category (products / services / both + custom fields). Switching never
  deletes bills or khata data — bills keep the category they were made under.

## Layout

```
index.html                  Landing page (site root)
css/landing.css             Landing styles
js/landing.js               Landing logic + counters + tiles
app/
  index.html                The app (hash routing: #/billing, #/khata, ...)
  css/app.css               All app styles (incl. thermal + A4 print)
  js/                       App modules (classic scripts, no bundler):
    templates-data.js       Generated bundle of templates/*.json + demo-data.json
    i18n.js                 Roman Urdu / Urdu-script labels
    sha256.js               SHA-256 (crypto.subtle + pure-JS fallback)
    store.js                localStorage (simplepos.*), derived balances
    qr.js                   QR payload + SVG render
    ui.js                   Modal / toast / upgrade prompts
    templates.js            Template fields + category switching
    charts.js               Hand-rolled SVG charts (landing + in-app)
    billing.js              Billing screen (10 interface decisions)
    products.js             Product / service CRUD
    customers.js            Minimal customers + khata party link
    khata.js                Udhaar ledger, suppliers, Lena Dena
    cashbook.js             Cash book + 5-tap day-close
    reminders.js            wa.me reminder queue (templates A–C)
    print.js                Thermal 80/58mm + A4 invoice + slips
    backup.js               Backup export / validated restore
    app.js                  Boot, router, setup, settings, bills, verify
  vendor/qrcode.js          qrcode-generator 1.5.0 (MIT, Kazuhiko Arase)
  templates/                12 V1 template JSONs + demo-data.json
tools/
  generate-demo-data.js     Regenerates app/templates/demo-data.json
  build-templates-bundle.js Regenerates app/js/templates-data.js
```

**Why classic scripts instead of ES modules?** The design spec says ES
modules, but `type="module"` is blocked from `file://` in Chrome, and the
app must work from `file://`. Classic scripts + one `window.SP` namespace
work everywhere. Same reason templates ship as `templates/*.json`
(canonical, editable source) **plus** a generated `js/templates-data.js`
bundle that the app actually loads — `fetch()` of local JSON is also
blocked on `file://`. After editing a template JSON, re-run:

```
node tools/build-templates-bundle.js
```

## Run locally

```bash
python3 -m http.server 8123
# open http://localhost:8123/        (landing)
# open http://localhost:8123/app/    (the app)
```

Or open `index.html` / `app/index.html` directly from the file system —
both work offline.

## GitHub Pages

- Repo: `pos-billing` under `jhonvick805-byte`.
- Push the whole `pos-web/` directory as the repo root.
- Pages → Deploy from branch → branch `main`, folder `/ (root)`.
  `.nojekyll` is included so folders starting with `_` are served as-is.
- The landing page is served at `/`, the app at `/app/`.

## Data model (localStorage, `simplepos.*`)

One key per collection: `shop_settings`, `products`, `bills`, `bill_lines`,
`customers`, `khata_parties`, `khata_entries` (append-only),
`cash_entries` (manual only — auto movements are derived),
`day_closes`, `reminders_log`, `templates`, `backup_history`, `meta`,
`businesses`, `custom_templates`. Balances are **derived** (SUM of the
entry log), never stored. Bill numbers are sequential (`BILL-0001`, never
reused). QR short-codes are 8 chars, no `0/O/1/I`.

Backup files are single versioned JSON documents with magic
`ERP-SUITE-SIMPLEPOS-BACKUP`, `format_version: 1`, per-table counts and a
SHA-256 checksum over the canonical `data` object. Restore validates the
file first, auto-backs-up current data, then replaces it.

## Print

- **Thermal 80mm** (48 chars/line, Font A) with a 58mm fallback
  (32 chars/line). `window.print()` with an 80mm CSS template.
- **A4** — a proper full-page invoice layout (business header, item table,
  totals, payment info, khata balance when Udhaar, QR + both mandatory
  wordings). Setting: Settings → Print size (Thermal 80mm / A4), stored
  per shop, applied to every print and reprint.
- Urdu-script lines print as a canvas bitmap (thermal printers have no
  Urdu font); when canvas is unavailable the line falls back to text.
- Service slips: dry-clean token, tailor delivery slip, repair job card,
  cake slip, kitchen token (from the bill detail screen).

## Known deviations from the design spec (all deliberate, all flagged)

1. **Classic scripts, not ES modules** (see above — `file://` requirement).
2. **Templates bundle** (`js/templates-data.js` generated from the JSONs)
   so the app works from `file://` (see above).
3. **Expected-cash formula includes "+ Extra cash in"** — the spec §3.7
   formula omits it, but §3.6 defines extra cash in as a drawer-increasing
   manual entry; without the term every extra-cash-in day would show a
   false "Kam (Short)". The day-close screen prints the full formula
   including the term, so a hand-check still matches.
4. **Reminder stages 1–6 days overdue** map to Stage 1 ("due") — the
   spec's ladder jumps from due day to 7 days overdue; the in-between
   days show as Stage 1 rather than disappearing from the list.
5. **Urdu-script reminder templates B/C** are translations of the spec's
   Roman Urdu wording; only template A had a verbatim Urdu-script source
   (khata research §5.3).
6. **Business switching shares one data store** — switching business
   changes name + category only; all bills/khata stay visible. Separate
   books per business is a full-ERP / multi-branch item, out of V1 scope.

## Bugs found + fixed during QA (6 Dec 2026, jsdom harness)

1. **Receipts silently dropped filled fields** — the thermal/A4 special-lines
   block was a hardcoded per-key list, so cosmetics `expiry_note`, mobile
   `lock_noted` / `technician` / `warranty_months`, pharmacy `batch_note`,
   stationery `class_set`, tailor `suit_type` / `fabric` and ANY custom
   category's fields never printed. Fixed: a generic fallback prints every
   other filled field as an aligned `Label … value` pair (design §5.1).
2. **Print-size switch did not update the preview** — the format buttons
   navigated to the SAME `#/print/<no>` hash, which fires no hashchange, so
   the preview never re-drew. Fixed: the handler re-renders the preview
   in place after saving the setting.
3. **Every Pro/upgrade prompt crashed** — `ui.js` detached `SP.i18n.t` into
   a bare variable, so `this.lang` was undefined and the modal never opened
   (any cap hit: 100 bills/mo, 100 products, 50 khata customers,
   20 suppliers, Pro features). Fixed: the function is now bound
   (`SP.i18n.t.bind(SP.i18n)`).
4. **Day-close Expected double-counted returns (F1, CRITICAL, fixed 6 Dec 2026)** —
   `daySummary()` dropped a returned original bill from the sales buckets
   but kept its linked negative return bill in refunds, so a cash sale of
   Rs 1,000 + full return showed Expected −Rs 1,000 instead of 0. Fixed
   (QA's option a): returned originals count in the GROSS sales buckets,
   negative return bills count in refunds — sale + full return nets to 0,
   and a return whose original was sold on an earlier day still subtracts
   on the day the cash leaves the drawer. `billsCount` now counts sale
   bills only (the return bill has its own "Wapsi" row). Re-verified by
   hand calculation for cash, Udhaar, wallet, partial-day, cross-day and
   mixed days (see `hidden_files/pos-fix-report-2026-12-06.md`).
5. **Demo day-closes were invented numbers (F2, fixed 6 Dec 2026)** — stored
   expected 12,550 / 12,950 vs −1,310 / 6,660 hand-computed from the demo
   entry log, and every other stored figure (sales, wasooli, kharcha,
   supplier) disagreed too. Fixed: `tools/generate-demo-data.js` now
   COMPUTES all day-closes from the bills/entries/cash log (6 closes, one
   per bill day, openings chained from the previous close's counted cash)
   and asserts every stored figure against a fresh hand-computation;
   `demo-data.json` was regenerated and the bundle rebuilt. An
   independent verifier (`hidden_files/verify-demo.js`, no app or
   generator code) re-checks all 6 closes, denominations, khata balances
   and bundle equality: 100/100.
6. **Landing chart 3 "Baaki" included supplier balances (F3, fixed 6 Dec 2026)** —
   it showed Rs 32.7k; correct customer-only value is Rs 16.8k (suppliers'
   Rs 15.9k is "Dena hai", a different pot). Fixed: `monthlySummary()`
   counts only parties with `kind === 'customer'`. Same wrong-population
   class found and fixed in chart 1 `dailySales()`, the in-app `miniWeek()`
   and the hero preview (they kept the negative return bill but dropped
   the returned original, understating the return day by the bill total —
   day −1 bar was Rs 9.1k, now Rs 9.7k). Chart 2 and chart 3's sales
   segments checked: no error (segments are already net-correct).
7. **Restore wiped the before-restore history entry (F4, fixed 6 Dec 2026)** —
   `confirmRestore()` auto-backed up current data, then replaced
   `backup_history` wholesale with the file's history, deleting the entry
   it had just created. Fixed: the entry is captured before the restore
   and re-appended (deduped, 30-day pruned) afterwards. Found while
   testing this: `buildBackup()`'s envelope aliased the live DB arrays,
   so a bill saved while the checksum was computing silently corrupted
   the envelope (counts/checksum no longer matched the payload). Fixed:
   the envelope is now a frozen JSON snapshot before checksumming.

## No secrets

There are no API keys, passwords, tokens or credentials in this repo.
The only `https://` strings in the code are the QR verification URL
prefix (`https://bill.erpsuite.store/b/…`) and `wa.me` links.
