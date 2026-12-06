/* store.js — localStorage layer (namespace simplepos.*), IDs, derived values.
   Balances are ALWAYS derived as SUM of the entry log — never stored.
   Extra localStorage key (not in the design-spec §4 table): simplepos.held_bills
   is NOT used; held bills live in simplepos.bills with status 'held',
   bill_no null and a hold_id (spec §13 decision 4).
   NOTE (deviation, see README): Expected-cash includes "+ Extra cash in"
   because §3.6 defines extra cash in as a drawer-increasing manual entry;
   the §3.7 printed formula omits it, which would show a false "Kam"
   on any day with extra cash in. The formula line on the day-close
   screen lists the extra-cash-in term so the hand-check still matches. */
(function () {
  var PREFIX = 'simplepos.';
  // New keys (Jhon 6 Dec ~16:27 PKT — business name + category manager):
  // simplepos.businesses = named business profiles sharing one data store;
  // simplepos.custom_templates = user-added categories (same shape as the
  // built-in template JSONs). Both are included in backup/restore.
  var KEYS = ['shop_settings', 'products', 'bills', 'bill_lines', 'customers', 'khata_parties', 'khata_entries', 'cash_entries', 'day_closes', 'reminders_log', 'templates', 'backup_history', 'meta', 'businesses', 'custom_templates'];
  var COLLECTIONS = ['products', 'bills', 'bill_lines', 'customers', 'khata_parties', 'khata_entries', 'cash_entries', 'day_closes', 'reminders_log', 'backup_history', 'templates', 'businesses', 'custom_templates'];

  var DB = {};
  var khataUnlocked = false;

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* storage full — caller surfaces it */ }
  }
  function loadAll() {
    KEYS.forEach(function (k) {
      DB[k] = read(k, COLLECTIONS.indexOf(k) >= 0 ? [] : (k === 'shop_settings' ? null : {}));
    });
    if (!DB.shop_settings) DB.shop_settings = null;
    if (!DB.meta || typeof DB.meta !== 'object') DB.meta = {};
    ensureBusinesses();
  }
  // Migration / first-run: one business profile mirrors the shop settings.
  // Switching business only changes identity + category — it NEVER moves
  // or deletes bills/khata data (shared store; separate books per business
  // is a full-ERP / multi-branch item, out of V1 scope).
  function ensureBusinesses() {
    if (!Array.isArray(DB.businesses)) DB.businesses = [];
    if (!Array.isArray(DB.custom_templates)) DB.custom_templates = [];
    if (!DB.businesses.length && DB.shop_settings && DB.shop_settings.shop_name) {
      var b = {
        id: uid(), name: DB.shop_settings.shop_name, phone: DB.shop_settings.phone || '',
        address: DB.shop_settings.address || '', template_id: DB.shop_settings.template_id || 'kiryana',
        created_at: new Date().toISOString()
      };
      DB.businesses.push(b);
      DB.shop_settings.active_business_id = b.id;
      write('businesses', DB.businesses);
      write('shop_settings', DB.shop_settings);
    }
  }
  function save(key) { write(key, DB[key]); }
  function saveAll() { KEYS.forEach(function (k) { if (DB[k] !== undefined && DB[k] !== null) write(k, DB[k]); }); }

  // ---- dates / formatting ----
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayStr() { return dateStr(new Date()); }
  function addDaysStr(ds, n) { var p = ds.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return dateStr(d); }
  function daysBetween(a, b) { // b - a in whole days (YYYY-MM-DD strings)
    var pa = a.split('-'), pb = b.split('-');
    var da = new Date(+pa[0], +pa[1] - 1, +pa[2]), db = new Date(+pb[0], +pb[1] - 1, +pb[2]);
    return Math.round((db - da) / 86400000);
  }
  function fmtRs(n) {
    n = Math.round(Number(n) || 0);
    var neg = n < 0, s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return 'Rs ' + (neg ? '-' : '') + s;
  }
  function fmtNum(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    var h = d.getHours(), m = pad(d.getMinutes()), ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ', ' + h + ':' + m + ' ' + ap;
  }
  function fmtDateShort(ds) { // YYYY-MM-DD -> 6 Dec 2026
    if (!ds) return '';
    var p = ds.split('-');
    return (+p[2]) + ' ' + MONTHS[+p[1] - 1] + ' ' + p[0];
  }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---- ids / numbering ----
  function uid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  var QR_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O/1/I
  function newShortCode() {
    var code, tries = 0;
    do {
      code = '';
      for (var i = 0; i < 8; i++) code += QR_ALPHABET[Math.floor(Math.random() * QR_ALPHABET.length)];
      tries++;
    } while (tries < 50 && DB.bills.some(function (b) { return b.qr_code === code; }));
    return code;
  }
  function nextBillNo() {
    var c = (DB.shop_settings && DB.shop_settings.bill_counter) || 0;
    return 'BILL-' + String(c + 1).padStart(4, '0');
  }
  function consumeBillNo() {
    DB.shop_settings.bill_counter = (DB.shop_settings.bill_counter || 0) + 1;
    save('shop_settings');
    return 'BILL-' + String(DB.shop_settings.bill_counter).padStart(4, '0');
  }

  // ---- settings ----
  function settings() {
    return DB.shop_settings || { shop_name: '', phone: '', address: '', template_id: 'kiryana', template_version: 1, language: 'roman', bill_prefix: 'BILL-', bill_counter: 0, pin_salt: null, pin_hash: null, plan: 'free', sales_tax_registered: false, demo_mode: false, trial_days: null, active_business_id: null };
  }
  function isSetup() { return !!(DB.shop_settings && DB.shop_settings.shop_name); }
  function saveSettings(s) { DB.shop_settings = s; save('shop_settings'); }

  // ---- businesses (name + category manager, Jhon 6 Dec ~16:27 PKT) ----
  function businesses() { return Array.isArray(DB.businesses) ? DB.businesses : []; }
  function activeBusiness() {
    var s = settings();
    var list = businesses();
    var found = list.find(function (b) { return b.id === s.active_business_id; });
    return found || list[0] || null;
  }
  // Apply a business profile to the live settings (header, bills, receipts).
  // Data (products/bills/khata) is untouched — only identity + category change.
  function applyBusiness(b) {
    var s = settings();
    s.shop_name = b.name; s.phone = b.phone || ''; s.address = b.address || '';
    s.template_id = b.template_id; s.active_business_id = b.id;
    saveSettings(s);
  }
  function addBusiness(data) {
    var b = {
      id: uid(), name: data.name, phone: data.phone || '', address: data.address || '',
      template_id: data.template_id || 'kiryana', created_at: new Date().toISOString()
    };
    DB.businesses.push(b);
    save('businesses');
    applyBusiness(b);
    return b;
  }
  function switchBusiness(id) {
    var b = businesses().find(function (x) { return x.id === id; });
    if (!b) return false;
    applyBusiness(b);
    return true;
  }
  function updateActiveBusiness(fields) {
    var b = activeBusiness();
    if (!b) return false;
    if (fields.name !== undefined) b.name = fields.name;
    if (fields.phone !== undefined) b.phone = fields.phone;
    if (fields.address !== undefined) b.address = fields.address;
    if (fields.template_id !== undefined) b.template_id = fields.template_id;
    save('businesses');
    applyBusiness(b);
    return true;
  }

  // ---- custom categories (user-added templates) ----
  function customTemplates() { return Array.isArray(DB.custom_templates) ? DB.custom_templates : []; }
  function saveCustomTemplate(t) {
    var existing = DB.custom_templates.find(function (x) { return x.id === t.id; });
    if (existing) {
      Object.keys(t).forEach(function (k) { existing[k] = t[k]; });
    } else {
      DB.custom_templates.push(t);
    }
    save('custom_templates');
    return t;
  }
  function customTemplateUsed(id) {
    return DB.bills.some(function (b) { return b.template_id === id; });
  }

  // ---- caps (config-driven per design §8; trial_days null = caps, not a clock) ----
  var CAPS = {
    free: { billsPerMonth: 100, products: 100, khataCustomers: 50, suppliers: 20, users: 1 },
    pro: { billsPerMonth: Infinity, products: 500, khataCustomers: Infinity, suppliers: Infinity, users: 1 }
  };
  function plan() { return (DB.shop_settings && DB.shop_settings.plan) || 'free'; }
  function caps() { return CAPS[plan()] || CAPS.free; }
  function billsThisMonth() {
    var mk = todayStr().slice(0, 7);
    return DB.bills.filter(function (b) { return b.status === 'valid' && b.date && b.date.slice(0, 7) === mk; }).length;
  }
  function usage() {
    var c = caps();
    return {
      plan: plan(),
      billsThisMonth: billsThisMonth(), billsCap: c.billsPerMonth,
      products: DB.products.filter(function (p) { return !p.archived; }).length, productsCap: c.products,
      khataCustomers: DB.khata_parties.filter(function (p) { return p.kind === 'customer'; }).length, khataCustomersCap: c.khataCustomers,
      suppliers: DB.khata_parties.filter(function (p) { return p.kind === 'supplier'; }).length, suppliersCap: c.suppliers
    };
  }
  function capCheck(kind) { // 'bill' | 'product' | 'khataCustomer' | 'supplier'
    var u = usage(), c = caps();
    var map = { bill: [u.billsThisMonth, c.billsPerMonth, '100 bill / mahina'], product: [u.products, c.products, '100 products'], khataCustomer: [u.khataCustomers, c.khataCustomers, '50 khata customers'], supplier: [u.suppliers, c.suppliers, '20 suppliers'] };
    var m = map[kind];
    return { allowed: m[0] < m[1], used: m[0], cap: m[1], capLabel: m[2] };
  }

  // ---- khata derived values ----
  var SIGNED = { udhaar_diya: 1, bill_udhaar: 1, wasooli: -1, maal_aaya: 1, payment_diya: -1, wapsi: -1, correction: 1 };
  function signedAmount(e) { return (SIGNED[e.kind] || 0) * (Number(e.amount) || 0); }
  function partyEntries(partyId) {
    return DB.khata_entries.filter(function (e) { return e.party_id === partyId; })
      .sort(function (a, b) { return (a.date + ' ' + (a.created_at || '')).localeCompare(b.date + ' ' + (b.created_at || '')); });
  }
  function partyBalance(partyId) {
    var p = DB.khata_parties.find(function (x) { return x.id === partyId; });
    var open = p ? (Number(p.opening_balance) || 0) : 0;
    return open + partyEntries(partyId).reduce(function (s, e) { return s + signedAmount(e); }, 0);
  }
  function partyAgeDays(partyId) {
    var bal = partyBalance(partyId);
    if (bal <= 0) return 0;
    var entries = partyEntries(partyId);
    if (!entries.length) return 0;
    var oldest = entries[0].date;
    return Math.max(0, daysBetween(oldest, todayStr()));
  }
  function agingBucket(days) { return days <= 7 ? '0–7 din' : (days <= 30 ? '8–30 din' : '31+ din'); }
  function milnaHai() {
    return DB.khata_parties.filter(function (p) { return p.kind === 'customer'; })
      .reduce(function (s, p) { var b = partyBalance(p.id); return s + (b > 0 ? b : 0); }, 0);
  }
  function denaHai() {
    return DB.khata_parties.filter(function (p) { return p.kind === 'supplier'; })
      .reduce(function (s, p) { var b = partyBalance(p.id); return s + (b > 0 ? b : 0); }, 0);
  }
  function milnaCount() { return DB.khata_parties.filter(function (p) { return p.kind === 'customer' && partyBalance(p.id) > 0; }).length; }
  function denaCount() { return DB.khata_parties.filter(function (p) { return p.kind === 'supplier' && partyBalance(p.id) > 0; }).length; }

  // ---- bills / day summary ----
  function billsOn(ds) {
    return DB.bills.filter(function (b) { return b.date === ds && b.status !== 'held'; })
      .sort(function (a, b) { return (a.created_at || '').localeCompare(b.created_at || ''); });
  }
  function billLines(billId) {
    return DB.bill_lines.filter(function (l) { return l.bill_id === billId; });
  }
  function daySummary(ds) {
    // Returned originals count in the GROSS sales buckets for their day;
    // their linked negative return bills count in refunds. The two sides
    // must stay together: sale + full return nets to 0 (cashSales 1000 −
    // cashRefunds 1000), which is exactly the §3.7 formula wording
    // ("Cash sales … − Cash refunds"). Dropping the original while keeping
    // the refund (the old code) made Expected too LOW by the bill total.
    // A return whose original was sold on an earlier day still subtracts
    // here, on the day the cash actually leaves the drawer — that is
    // correct, because the earlier day's close already counted the sale.
    // billsCount counts sale bills only (total >= 0): the return bill is
    // shown on its own "Wapsi" row, not as another sale.
    var bills = billsOn(ds).filter(function (b) { return b.status === 'valid' || b.status === 'returned'; });
    var cashSales = 0, walletSales = 0, udhaarGiven = 0, refunds = 0, cashRefunds = 0;
    bills.forEach(function (b) {
      if (b.total < 0) { refunds += -b.total; if (b.payment_method === 'cash') cashRefunds += -b.total; return; }
      if (b.payment_method === 'cash') cashSales += b.total;
      else if (b.payment_method === 'udhaar') udhaarGiven += b.total;
      else walletSales += b.total;
    });
    var entries = DB.khata_entries.filter(function (e) { return e.date === ds; });
    var wasooliCash = 0, wasooliTotal = 0, supplierPaidCash = 0;
    entries.forEach(function (e) {
      if (e.kind === 'wasooli') { wasooliTotal += Number(e.amount) || 0; if (e.method === 'cash') wasooliCash += Number(e.amount) || 0; }
      if (e.kind === 'payment_diya' && e.method === 'cash') supplierPaidCash += Number(e.amount) || 0;
    });
    var kharcha = 0, gharBank = 0, extraIn = 0;
    DB.cash_entries.filter(function (e) { return e.date === ds; }).forEach(function (e) {
      var a = Number(e.amount) || 0;
      if (e.direction === 'out' && String(e.category).indexOf('kharcha_') === 0) kharcha += a;
      if (e.direction === 'out' && (e.category === 'ghar_le_gaya' || e.category === 'bank_jama')) gharBank += a;
      if (e.direction === 'in' && e.category === 'extra_cash_in') extraIn += a;
    });
    var salesTotal = cashSales + walletSales + udhaarGiven - refunds;
    return {
      date: ds, billsCount: bills.filter(function (b) { return b.total >= 0; }).length,
      // Cash-only bill count: the cash-book "Cash sales (N bills)" row used
      // billsCount (ALL sale bills), so 1 cash + 1 udhaar bill printed
      // "(2 bills)" (R2). Cash sales must count cash bills only.
      cashBillsCount: bills.filter(function (b) { return b.total >= 0 && b.payment_method === 'cash'; }).length,
      salesTotal: salesTotal, cashSales: cashSales,
      walletSales: walletSales, udhaarGiven: udhaarGiven, refundsTotal: refunds, cashRefunds: cashRefunds,
      wasooliTotal: wasooliTotal, wasooliCash: wasooliCash, kharchaTotal: kharcha,
      supplierPaidCash: supplierPaidCash, gharBank: gharBank, extraCashIn: extraIn
    };
  }
  function openingFloat(ds) {
    var closes = DB.day_closes.filter(function (c) { return c.date < ds; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    return closes.length ? (Number(closes[closes.length - 1].counted_cash) || 0) : 0;
  }
  function expectedCash(ds) {
    var s = daySummary(ds);
    return openingFloat(ds) + s.cashSales + s.wasooliCash + s.extraCashIn - s.cashRefunds - s.kharchaTotal - s.supplierPaidCash - s.gharBank;
  }
  function heldBills() { return DB.bills.filter(function (b) { return b.status === 'held'; }); }

  // ---- PIN (salted SHA-256, never plaintext) ----
  function hasPin() { var s = settings(); return !!(s.pin_hash && s.pin_salt); }
  function setPin(pin) {
    var salt = uid();
    return SP.sha256.hex(salt + ':' + pin).then(function (hash) {
      var s = settings(); s.pin_salt = salt; s.pin_hash = hash; saveSettings(s);
      khataUnlocked = true;
    });
  }
  function clearPin() { var s = settings(); s.pin_salt = null; s.pin_hash = null; saveSettings(s); khataUnlocked = false; }
  function checkPin(pin) {
    var s = settings();
    if (!s.pin_hash) return Promise.resolve(true);
    return SP.sha256.hex(s.pin_salt + ':' + pin).then(function (hash) {
      var ok = hash === s.pin_hash;
      if (ok) khataUnlocked = true;
      return ok;
    });
  }

  // ---- templates / seeds ----
  function templates() { return window.SIMPLEPOS_TEMPLATES || {}; }
  function template(id) {
    if (templates()[id]) return templates()[id];
    var c = customTemplates().find(function (x) { return x.id === id; });
    return c || templates().kiryana;
  }
  function templateList() {
    var order = ['kiryana', 'barber', 'tailor', 'dryclean', 'mobile', 'cosmetics', 'garments', 'footwear', 'bakery', 'fastfood', 'stationery', 'pharmacy'];
    var list = order.map(function (id) { return templates()[id]; }).filter(Boolean);
    return list.concat(customTemplates());
  }
  function loadTemplateSeeds(templateId) {
    var t = template(templateId);
    var added = 0;
    (t.seed_items || []).forEach(function (item) {
      var exists = DB.products.some(function (p) { return !p.archived && p.name.toLowerCase() === item.name.toLowerCase(); });
      if (!exists) {
        DB.products.push({ id: uid(), name: item.name, price: item.price, barcode: item.barcode || '', on_hand: null, unit: item.unit || 'pc', variant: '', kind: item.kind || 'product', archived: false, created_at: new Date().toISOString() });
        added++;
      }
    });
    if (added) save('products');
    return added;
  }

  // ---- demo data ----
  function materializeDemo() {
    var demo = window.SIMPLEPOS_DEMO_DATA;
    if (!demo) return null;
    var d0 = new Date();
    function isoFor(daysAgo, time) {
      var d = new Date(d0); d.setDate(d.getDate() - daysAgo);
      var p = (time || '12:00').split(':');
      d.setHours(+p[0], +p[1], 0, 0);
      return d;
    }
    function dateFor(daysAgo, time) { return dateStr(isoFor(daysAgo, time)); }
    var out = JSON.parse(JSON.stringify(demo));
    // shop
    var s = settings();
    s.shop_name = out.shop.name; s.phone = out.shop.phone; s.address = out.shop.address;
    s.template_id = out.shop.template_id; s.template_version = 1; s.language = out.shop.language || 'roman';
    s.demo_mode = true; s.plan = 'free';
    // bills + lines
    var bills = [], lines = [];
    var usedCodes = {};
    function demoShortCode() {
      var code;
      do { code = SP.store.newShortCode(); } while (usedCodes[code]);
      usedCodes[code] = true;
      return code;
    }
    out.bills.forEach(function (b) {
      var created = isoFor(b.days_ago, b.time);
      bills.push({
        id: b.id, bill_no: b.bill_no, date: dateFor(b.days_ago, b.time), created_at: created.toISOString(),
        subtotal: b.subtotal, discount: b.discount || 0, discount_type: b.discount_type || 'flat', total: b.total,
        payment_method: b.payment_method, tendered: b.tendered, change_due: b.change_due,
        customer_id: b.customer_id || null, template_id: b.template_id || 'kiryana',
        template_fields: b.template_fields || {}, status: b.status, returned_by_bill_no: b.returned_by_bill_no || null,
        qr_code: demoShortCode(), held: false, hold_id: null, note: b.note || ''
      });
      (b.lines || []).forEach(function (l) {
        lines.push({ id: l.id, bill_id: b.id, product_id: l.product_id || null, name: l.name, qty: l.qty, unit: l.unit, list_price: l.list_price, charged_price: l.charged_price, line_total: l.line_total });
      });
    });
    s.bill_counter = bills.length;
    // khata entries
    var entries = out.khata_entries.map(function (e) {
      return { id: e.id, party_id: e.party_id, kind: e.kind, amount: e.amount, method: e.method || null, bill_id: e.bill_id || null, corrects_entry_id: e.corrects_entry_id || null, note: e.note || '', date: dateFor(e.days_ago, e.time), created_at: isoFor(e.days_ago, e.time).toISOString() };
    });
    var cash = out.cash_entries.map(function (e) {
      return { id: e.id, direction: e.direction, category: e.category, amount: e.amount, method: e.method || 'cash', note: e.note || '', date: dateFor(e.days_ago, e.time), created_at: isoFor(e.days_ago, e.time).toISOString() };
    });
    var closes = out.day_closes.map(function (c) {
      return { id: c.id, date: dateFor(c.date_days_ago, c.closed_at_time), opening_float: c.opening_float, expected_cash: c.expected_cash, counted_cash: c.counted_cash, difference: c.difference, denominations: c.denominations, sales_total: c.sales_total, cash_sales: c.cash_sales, wallet_sales: c.wallet_sales, udhaar_given: c.udhaar_given, wasooli_total: c.wasooli_total, kharcha_total: c.kharcha_total, supplier_paid_cash: c.supplier_paid_cash, note: c.note || '', closed_at: isoFor(c.date_days_ago, c.closed_at_time).toISOString(), supersedes_id: null };
    });
    var reminders = out.reminders_log.map(function (r) {
      return { id: r.id, party_id: r.party_id, stage: r.stage, template: r.template, date: dateFor(r.days_ago, r.time), sent_at: isoFor(r.days_ago, r.time).toISOString(), channel: r.channel || 'whatsapp' };
    });
    return { settings: s, bills: bills, lines: lines, entries: entries, cash: cash, closes: closes, reminders: reminders, customers: out.customers, parties: out.khata_parties };
  }
  function loadDemo() {
    var m = materializeDemo();
    if (!m) return false;
    DB.shop_settings = m.settings;
    DB.customers = m.customers;
    DB.khata_parties = m.parties;
    DB.khata_entries = m.entries;
    DB.bills = m.bills;
    DB.bill_lines = m.lines;
    DB.cash_entries = m.cash;
    DB.day_closes = m.closes;
    DB.reminders_log = m.reminders;
    DB.backup_history = [];
    DB.custom_templates = [];
    DB.businesses = [{
      id: uid(), name: m.settings.shop_name, phone: m.settings.phone || '',
      address: m.settings.address || '', template_id: m.settings.template_id,
      created_at: new Date().toISOString()
    }];
    DB.shop_settings.active_business_id = DB.businesses[0].id;
    DB.meta = { app_version: '1.0.0', data_version: 1, demo: true };
    loadTemplateSeeds('kiryana');
    saveAll();
    return true;
  }
  function setupShop(data) {
    var s = settings();
    s.shop_name = data.shop_name; s.phone = data.phone || ''; s.address = data.address || '';
    s.template_id = data.template_id; s.template_version = 1; s.language = data.language || 'roman';
    s.demo_mode = false; s.plan = 'free'; s.bill_counter = 0;
    DB.shop_settings = s;
    DB.products = []; DB.bills = []; DB.bill_lines = []; DB.customers = [];
    DB.khata_parties = []; DB.khata_entries = []; DB.cash_entries = [];
    DB.day_closes = []; DB.reminders_log = []; DB.backup_history = [];
    DB.custom_templates = [];
    DB.businesses = [{
      id: uid(), name: data.shop_name, phone: data.phone || '', address: data.address || '',
      template_id: data.template_id, created_at: new Date().toISOString()
    }];
    DB.shop_settings.active_business_id = DB.businesses[0].id;
    DB.meta = { app_version: '1.0.0', data_version: 1 };
    loadTemplateSeeds(data.template_id);
    saveAll();
  }
  function wipeAll() {
    KEYS.forEach(function (k) { try { localStorage.removeItem(PREFIX + k); } catch (e) {} });
    loadAll();
    khataUnlocked = false;
  }
  function storageUsageBytes() {
    var total = 0;
    KEYS.forEach(function (k) {
      var raw = localStorage.getItem(PREFIX + k);
      if (raw) total += raw.length * 2; // UTF-16 approx
    });
    return total;
  }

  // ---- canonical JSON (key-sorted) for backup checksum ----
  function canonical(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canonical(v[k]); }).join(',') + '}';
  }

  loadAll();
  window.SP = window.SP || {};
  SP.store = {
    DB: DB, KEYS: KEYS, loadAll: loadAll, save: save, saveAll: saveAll,
    settings: settings, saveSettings: saveSettings, isSetup: isSetup,
    dateStr: dateStr, todayStr: todayStr, addDaysStr: addDaysStr, daysBetween: daysBetween,
    fmtRs: fmtRs, fmtNum: fmtNum, fmtDate: fmtDate, fmtDateShort: fmtDateShort, esc: esc,
    uid: uid, newShortCode: newShortCode, nextBillNo: nextBillNo, consumeBillNo: consumeBillNo,
    plan: plan, caps: caps, usage: usage, capCheck: capCheck, billsThisMonth: billsThisMonth,
    signedAmount: signedAmount, partyEntries: partyEntries, partyBalance: partyBalance,
    partyAgeDays: partyAgeDays, agingBucket: agingBucket, milnaHai: milnaHai, denaHai: denaHai,
    milnaCount: milnaCount, denaCount: denaCount,
    billsOn: billsOn, billLines: billLines, daySummary: daySummary, openingFloat: openingFloat,
    expectedCash: expectedCash, heldBills: heldBills,
    hasPin: hasPin, setPin: setPin, clearPin: clearPin, checkPin: checkPin,
    isKhataUnlocked: function () { return khataUnlocked || !hasPin(); },
    unlockKhata: function () { khataUnlocked = true; },
    lockKhata: function () { khataUnlocked = false; },
    businesses: businesses, activeBusiness: activeBusiness, addBusiness: addBusiness,
    switchBusiness: switchBusiness, updateActiveBusiness: updateActiveBusiness,
    customTemplates: customTemplates, saveCustomTemplate: saveCustomTemplate,
    customTemplateUsed: customTemplateUsed,
    templates: templates, template: template, templateList: templateList, loadTemplateSeeds: loadTemplateSeeds,
    loadDemo: loadDemo, setupShop: setupShop, wipeAll: wipeAll, storageUsageBytes: storageUsageBytes,
    canonical: canonical
  };
})();
