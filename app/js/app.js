/* app.js — boot, hash router, shell (top bar + tab bar), setup screen,
   settings screen (business name + category manager, print size, PIN,
   Free/Pro, backup/restore, data), bills list/detail, verification view. */
(function () {
  var viewEl, topEl, tabsEl;

  function go(hash) {
    // Same-hash navigation MUST still re-render: setting location.hash to
    // its current value fires NO hashchange, so without this every in-place
    // action silently did nothing and left stale UI on screen — khata tabs,
    // PIN unlock, settings save, sort, and "Naya Bill" after a save all
    // looked dead in the 6 Dec live test (R2). Re-rendering the current
    // route is safe: every render rebuilds from the live store.
    if (location.hash === hash) route();
    else location.hash = hash;
  }
  function shopName() { return (SP.store.settings().shop_name || 'ERP Suite Simple POS'); }

  function renderTopBar() {
    var s = SP.store.settings();
    var usage = SP.store.storageUsageBytes();
    var dotCls = usage > 4 * 1024 * 1024 ? 'amber' : 'green';
    topEl.innerHTML = '<button class="shop-name" id="top-shop">' + SP.store.esc(shopName()) + '</button>' +
      '<span class="top-right"><span class="badge ' + (SP.store.plan() === 'pro' ? 'pro' : 'free') + '">' + (SP.store.plan() === 'pro' ? SP.i18n.t('pro_badge') : SP.i18n.t('free_badge')) + '</span>' +
      '<span class="store-dot ' + dotCls + '" title="' + SP.i18n.t('saved_on_phone') + ' ✓"></span></span>';
    document.getElementById('top-shop').onclick = function () { go('#/settings'); };
    var banner = document.getElementById('demo-banner');
    if (banner) banner.style.display = s.demo_mode ? '' : 'none';
  }
  function renderTabs(active) {
    var tabs = [
      ['#/billing', 'tab_bill', 'tab_bill_en'],
      ['#/khata', 'tab_khata', 'tab_khata_en'],
      ['#/cashbook', 'tab_cashbook', 'tab_cashbook_en'],
      ['#/bills', 'tab_bills', 'tab_bills_en'],
      ['#/settings', 'tab_settings', 'tab_settings_en']
    ];
    tabsEl.innerHTML = tabs.map(function (t) {
      var isActive = active === t[0] || (active === '#/cashbook' && t[0] === '#/cashbook');
      return '<button class="tab' + (isActive ? ' active' : '') + '" data-go="' + t[0] + '"><span>' + SP.i18n.t(t[1]) + '</span><small>' + SP.i18n.t(t[2]) + '</small></button>';
    }).join('');
    tabsEl.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { go(b.getAttribute('data-go')); }; });
  }

  function route() {
    var hash = location.hash || '#/billing';
    var parts = hash.replace(/^#\//, '').split('/');
    var page = parts[0] || 'billing';
    var arg = parts[1] ? decodeURIComponent(parts[1]) : null;
    // Setup gate (verification view works without setup)
    if (!SP.store.isSetup() && page !== 'setup' && page !== 'b') {
      location.hash = '#/setup';
      return;
    }
    renderTopBar();
    var showTabs = ['billing', 'khata', 'cashbook', 'dayclose', 'reminders', 'bills', 'bill', 'products', 'settings', 'backup', 'print'].indexOf(page) >= 0;
    tabsEl.style.display = showTabs ? '' : 'none';
    topEl.style.display = (page === 'setup' || page === 'b') ? 'none' : '';
    renderTabs('#/' + (page === 'dayclose' ? 'cashbook' : (page === 'bill' || page === 'print' ? 'bills' : page)));
    window.scrollTo(0, 0);
    if (page === 'setup') renderSetup(viewEl);
    else if (page === 'billing') SP.billing.render(viewEl);
    else if (page === 'khata' && arg) SP.khata.renderDetail(viewEl, arg);
    else if (page === 'khata') SP.khata.render(viewEl, {});
    else if (page === 'suppliers') SP.khata.render(viewEl, { tab: 'suppliers' });
    else if (page === 'cashbook') SP.cashbook.render(viewEl, { date: arg });
    else if (page === 'dayclose') SP.cashbook.renderDayClose(viewEl);
    else if (page === 'reminders') SP.reminders.render(viewEl);
    else if (page === 'bills') renderBills(viewEl);
    else if (page === 'bill' && arg) renderBillDetail(viewEl, arg);
    else if (page === 'products') SP.products.render(viewEl);
    else if (page === 'settings') renderSettings(viewEl);
    else if (page === 'backup') renderBackupScreen(viewEl);
    else if (page === 'print' && arg) SP.printing.renderPreview(viewEl, arg);
    else if (page === 'b' && arg) renderVerification(viewEl, arg);
    else SP.billing.render(viewEl);
    applyI18nAttrs();
  }
  function applyI18nAttrs() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = SP.i18n.t(el.getAttribute('data-i18n')); });
  }

  // ---- setup ----
  function renderSetup(el) {
    var tiles = SP.store.templateList().filter(function (t) { return !t.custom; }).map(function (t) {
      return '<button class="tile template-tile" data-tpl="' + t.id + '"><span class="tile-name">' + SP.store.esc(SP.templates.templateName(t)) + '</span><span class="tile-price">' + SP.store.esc(t.one_line_use || '') + '</span></button>';
    }).join('');
    el.innerHTML = '<div class="setup"><h1>' + SP.i18n.t('setup_title') + '</h1><p class="muted">' + SP.i18n.t('setup_sub') + '</p>' +
      SP.ui.field(SP.i18n.t('shop_name') + ' *', '<input id="su-name" type="text" placeholder="e.g. Al-Madina General Store">') +
      SP.ui.field(SP.i18n.t('phone'), '<input id="su-phone" type="tel" inputmode="tel" placeholder="03xx xxxxxxx">') +
      SP.ui.field(SP.i18n.t('address'), '<input id="su-address" type="text" placeholder="e.g. Main Bazaar">') +
      '<h3>' + SP.i18n.t('shop_type') + '</h3><div class="quick-grid" id="su-tiles">' + tiles + '</div>' +
      '<p class="muted">Bill prefix: <b>BILL-</b> (fixed)</p>' +
      SP.ui.field(SP.i18n.t('language'), '<select id="su-lang"><option value="roman">Roman Urdu</option><option value="urdu">Urdu script — اردو</option></select>') +
      SP.ui.field(SP.i18n.t('pin') + ' (optional)', '<input id="su-pin" type="password" inputmode="numeric" maxlength="4" placeholder="4-digit PIN — khata ke liye">') +
      '<p class="muted">' + SP.i18n.t('setup_honesty') + '</p>' +
      '<p class="muted">Roz backup lein — aik file mein saara data mehfooz rahega.</p>' +
      '<div class="row-btns"><button class="btn primary big" id="su-start">' + SP.i18n.t('start') + '</button>' +
      '<button class="btn big" id="su-demo">' + SP.i18n.t('view_demo') + '</button></div>' +
      '<p class="error" id="su-error"></p></div>';
    var selected = 'kiryana';
    el.querySelectorAll('[data-tpl]').forEach(function (b) {
      if (b.getAttribute('data-tpl') === selected) b.classList.add('active');
      b.onclick = function () {
        el.querySelectorAll('[data-tpl]').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        selected = b.getAttribute('data-tpl');
      };
    });
    document.getElementById('su-start').onclick = function () {
      var name = document.getElementById('su-name').value.trim();
      if (!name) { document.getElementById('su-error').textContent = 'Dukaan ka naam zaroori hai'; return; }
      var phone = document.getElementById('su-phone').value.trim();
      if (phone && (phone.replace(/\D/g, '').length < 10 || phone.replace(/\D/g, '').length > 13)) {
        document.getElementById('su-error').textContent = 'Phone 10–13 digits hona chahiye'; return;
      }
      SP.store.setupShop({ shop_name: name, phone: phone, address: document.getElementById('su-address').value.trim(), template_id: selected, language: document.getElementById('su-lang').value });
      var pin = document.getElementById('su-pin').value.trim();
      var done = function () { go('#/billing'); };
      if (pin && pin.length === 4) SP.store.setPin(pin).then(done);
      else done();
    };
    document.getElementById('su-demo').onclick = function () {
      if (SP.store.loadDemo()) go('#/billing');
      else SP.ui.toast('Demo data nahi mila');
    };
  }

  // ---- bills list ----
  function renderBills(el) {
    var today = SP.store.todayStr();
    var s = SP.store.daySummary(today);
    var html = '<h2>' + SP.i18n.t('bills_title') + '</h2>' +
      '<div class="cards3"><div class="card"><span>' + SP.i18n.t('sales_total') + '</span><b>' + SP.store.fmtRs(s.salesTotal) + '</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('cash_total') + '</span><b>' + SP.store.fmtRs(s.cashSales) + '</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('returns_total') + '</span><b>' + SP.store.fmtRs(s.refundsTotal) + '</b></div></div>' +
      '<div class="mini-chart">' + SP.charts.miniWeek(SP.store.DB.bills) + '</div>' +
      '<div class="search-wrap"><input id="bills-search" type="text" placeholder="' + SP.i18n.t('search_bill') + '"></div>' +
      '<div class="list" id="bills-list"></div>';
    el.innerHTML = html;
    var draw = function (q) {
      q = (q || '').trim().toLowerCase();
      var cutoff = SP.store.addDaysStr(today, -90);
      var rows = SP.store.DB.bills.filter(function (b) { return b.status !== 'held' && b.date >= cutoff; })
        .sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); })
        .filter(function (b) { return !q || b.bill_no.toLowerCase().indexOf(q) >= 0 || b.date.indexOf(q) >= 0; })
        .slice(0, 100);
      document.getElementById('bills-list').innerHTML = rows.map(function (b) {
        return '<div class="row" data-bill="' + b.bill_no + '"><div><b>' + b.bill_no + '</b> <span class="chip ' + (b.status === 'returned' ? 'ret' : '') + '">' + (b.status === 'returned' ? SP.i18n.t('returned') : SP.i18n.t('valid')) + '</span><br>' +
          '<span class="muted">' + SP.store.fmtDate(b.created_at) + ' · ' + SP.printing.paymentLabel(b.payment_method) + '</span></div><b>' + SP.store.fmtRs(b.total) + '</b></div>';
      }).join('') || '<p class="muted">' + SP.i18n.t('no_bills_today') + '</p>';
      document.querySelectorAll('[data-bill]').forEach(function (r) { r.onclick = function () { go('#/bill/' + r.getAttribute('data-bill')); }; });
    };
    draw('');
    document.getElementById('bills-search').addEventListener('input', function (e) { draw(e.target.value); });
  }
  // ---- bill detail ----
  function renderBillDetail(el, billNo) {
    var bill = SP.printing.billByNo(billNo);
    if (!bill) { el.innerHTML = '<p class="muted">Bill nahi mila.</p>'; return; }
    var lines = SP.store.billLines(bill.id);
    var cust = bill.customer_id ? SP.store.DB.customers.find(function (c) { return c.id === bill.customer_id; }) : null;
    var t = SP.store.template(bill.template_id);
    var html = '<button class="btn small" id="bd-back">← ' + SP.i18n.t('back') + '</button>' +
      '<h2>' + bill.bill_no + ' <span class="chip ' + (bill.status === 'returned' ? 'ret' : '') + '">' + (bill.status === 'returned' ? SP.i18n.t('returned') : SP.i18n.t('valid')) + '</span></h2>' +
      '<p class="muted">' + SP.store.fmtDate(bill.created_at) + ' · ' + SP.store.esc(SP.templates.templateName(t)) + ' · ' + SP.printing.paymentLabel(bill.payment_method) + '</p>' +
      (cust ? '<p>Customer: <b>' + SP.store.esc(cust.name) + '</b> · Khata baaki: <b>' + SP.store.fmtRs(SP.store.partyBalance(cust.id)) + '</b> <a href="#/khata/' + cust.id + '">Khata dekhein</a></p>' : '') +
      '<div class="list">' + lines.map(function (l) {
        return '<div class="row"><div><b>' + SP.store.esc(l.name) + '</b><br><span class="muted">' + l.qty + ' ' + SP.store.esc(l.unit) + ' × ' + SP.store.fmtRs(l.charged_price) + '</span></div><b>' + SP.store.fmtRs(l.line_total) + '</b></div>';
      }).join('') + '</div>' +
      '<div class="card summary"><div class="srow"><span>Subtotal</span><b>' + SP.store.fmtRs(bill.subtotal) + '</b></div>' +
      (bill.discount > 0 ? '<div class="srow"><span>Discount</span><b>−' + SP.store.fmtRs(bill.discount) + '</b></div>' : '') +
      '<div class="srow total"><span>Total</span><b>' + SP.store.fmtRs(bill.total) + '</b></div>' +
      (bill.payment_method === 'cash' ? '<div class="srow"><span>Diye</span><b>' + SP.store.fmtRs(bill.tendered || 0) + '</b></div><div class="srow"><span>Baaki (change)</span><b>' + SP.store.fmtRs(bill.change_due || 0) + '</b></div>' : '') + '</div>' +
      '<p class="muted small">' + SP.i18n.t('bill_immutable') + '</p>' +
      '<div class="row-btns"><button class="btn primary" id="bd-print">' + SP.i18n.t('reprint') + '</button>' +
      '<button class="btn" id="bd-wa">' + SP.i18n.t('whatsapp_bhejein') + '</button>' +
      (bill.status === 'valid' && bill.total > 0 ? '<button class="btn" id="bd-return">' + SP.i18n.t('wapsi_karein') + '</button>' : '') + '</div>';
    el.innerHTML = html;
    document.getElementById('bd-back').onclick = function () { go('#/bills'); };
    document.getElementById('bd-print').onclick = function () { go('#/print/' + bill.bill_no); };
    document.getElementById('bd-wa').onclick = function () { SP.printing.shareBillWhatsApp(bill.bill_no); };
    var ret = document.getElementById('bd-return');
    if (ret) ret.onclick = function () { returnBill(bill); };
  }
  function returnBill(bill) {
    SP.ui.confirmDialog({
      title: SP.i18n.t('wapsi_karein') + ' — ' + bill.bill_no,
      body: 'Poora bill wapas hoga — aik linked negative bill banega aur verification "Returned" ho jayegi. Ye wapas nahi ho sakta.',
      okLabel: SP.i18n.t('wapsi_karein')
    }).then(function (ok) {
      if (!ok) return;
      var retNo = SP.store.consumeBillNo();
      var now = new Date();
      var ret = {
        id: SP.store.uid(), bill_no: retNo, date: SP.store.todayStr(), created_at: now.toISOString(),
        subtotal: -bill.subtotal, discount: 0, discount_type: 'flat', total: -bill.total,
        payment_method: bill.payment_method, tendered: null, change_due: 0,
        customer_id: bill.customer_id, template_id: bill.template_id, template_fields: {},
        status: 'valid', returned_by_bill_no: null, qr_code: SP.store.newShortCode(),
        held: false, hold_id: null, note: 'Wapsi — ' + bill.bill_no
      };
      SP.store.DB.bills.push(ret);
      SP.store.billLines(bill.id).forEach(function (l) {
        SP.store.DB.bill_lines.push({ id: SP.store.uid(), bill_id: ret.id, product_id: l.product_id, name: 'Wapsi — ' + l.name, qty: l.qty, unit: l.unit, list_price: l.list_price, charged_price: l.charged_price, line_total: -l.line_total });
      });
      bill.status = 'returned';
      bill.returned_by_bill_no = retNo;
      if (bill.payment_method === 'udhaar' && bill.customer_id) {
        SP.store.DB.khata_entries.push({ id: SP.store.uid(), party_id: bill.customer_id, kind: 'wapsi', amount: bill.total, method: null, bill_id: ret.id, corrects_entry_id: null, note: 'Wapsi — ' + bill.bill_no, date: SP.store.todayStr(), created_at: now.toISOString() });
      }
      SP.store.save('bills'); SP.store.save('bill_lines'); SP.store.save('khata_entries'); SP.store.save('shop_settings');
      SP.ui.toast('Wapsi ho gayi — ' + retNo);
      go('#/bill/' + bill.bill_no);
    });
  }
  // ---- verification view (public, no login, no customer phone/name) ----
  function renderVerification(el, code) {
    var bill = SP.store.DB.bills.find(function (b) { return b.qr_code === code; });
    var s = SP.store.settings();
    if (!bill) {
      el.innerHTML = '<div class="verify"><h2>' + SP.i18n.t('verification_title') + '</h2><p class="error">Ye bill nahi mila — code ghalat ho sakta hai.</p></div>';
      return;
    }
    var lines = SP.store.billLines(bill.id);
    el.innerHTML = '<div class="verify"><h2>' + SP.store.esc(s.shop_name || 'Dukaan') + '</h2>' +
      '<p class="muted">' + SP.i18n.t('verification_title') + '</p>' +
      '<div class="card"><div class="srow"><span>Bill no.</span><b>' + bill.bill_no + '</b></div>' +
      '<div class="srow"><span>Date</span><b>' + SP.store.fmtDate(bill.created_at) + '</b></div>' +
      '<div class="srow"><span>Status</span><b class="' + (bill.status === 'returned' ? 'overdue' : 'paid') + '">' + (bill.status === 'returned' ? SP.i18n.t('returned') : SP.i18n.t('valid')) + '</b></div></div>' +
      '<div class="list">' + lines.map(function (l) {
        return '<div class="row"><div>' + SP.store.esc(l.name) + '<br><span class="muted">' + l.qty + ' ' + SP.store.esc(l.unit) + ' × ' + SP.store.fmtRs(l.charged_price) + '</span></div><b>' + SP.store.fmtRs(l.line_total) + '</b></div>';
      }).join('') + '</div>' +
      '<div class="card summary"><div class="srow total"><span>Total</span><b>' + SP.store.fmtRs(bill.total) + '</b></div>' +
      '<div class="srow"><span>Payment</span><b>' + SP.printing.paymentLabel(bill.payment_method) + '</b></div></div>' +
      '<p class="muted center">Bill verify karne ke liye scan karein — Scan to verify this bill</p>' +
      '<p class="center"><b>Ye FBR invoice nahi hai — This is not an FBR invoice</b></p></div>';
  }

  // ---- settings ----
  function renderSettings(el) {
    var s = SP.store.settings();
    var u = SP.store.usage();
    var usageBar = function (label, used, cap) {
      var pct = cap === Infinity ? 0 : Math.min(100, Math.round((used / cap) * 100));
      return '<div class="usage"><span>' + label + ': <b>' + used + ' / ' + (cap === Infinity ? '∞' : cap) + '</b></span><div class="bar"><i style="width:' + pct + '%"></i></div></div>';
    };
    var businesses = SP.store.businesses();
    var active = SP.store.activeBusiness();
    var html = '<h2>' + SP.i18n.t('settings_title') + '</h2>';
    // 1. Business (name + category manager — Jhon 6 Dec ~16:27 PKT)
    html += '<section class="set-sec"><h3>Business — Dukaan</h3>' +
      SP.ui.field(SP.i18n.t('shop_name'), '<input id="st-name" type="text" value="' + SP.store.esc(s.shop_name) + '">') +
      SP.ui.field(SP.i18n.t('phone'), '<input id="st-phone" type="tel" value="' + SP.store.esc(s.phone || '') + '">') +
      SP.ui.field(SP.i18n.t('address'), '<input id="st-address" type="text" value="' + SP.store.esc(s.address || '') + '">') +
      '<div class="row-btns"><button class="btn primary" id="st-save-shop">' + SP.i18n.t('save') + '</button></div>' +
      '<p class="muted small">Naam badalne se purana data khatam nahi hota — bills aur khata waisay hi rehte hain. Naya naam header, bills aur print par foran aa jayega.</p>' +
      '<h4>Businesses</h4><div class="list">' + businesses.map(function (b) {
        var t = SP.store.template(b.template_id);
        return '<div class="row"><div><b>' + SP.store.esc(b.name) + '</b><br><span class="muted">' + SP.store.esc(SP.templates.templateName(t)) + '</span></div>' +
          (active && b.id === active.id ? '<span class="chip">Active</span>' : '<button class="btn small" data-switch-biz="' + b.id + '">Switch</button>') + '</div>';
      }).join('') + '</div>' +
      '<button class="btn" id="st-add-biz">+ Naya business</button>' +
      '<h4>' + SP.i18n.t('template') + '</h4><div class="quick-grid">' +
      SP.store.templateList().map(function (t) {
        return '<button class="tile' + (s.template_id === t.id ? ' active' : '') + '" data-cat="' + t.id + '"><span class="tile-name">' + SP.store.esc(SP.templates.templateName(t)) + '</span><span class="tile-price">' + SP.store.esc(t.custom ? 'Custom category' : (t.one_line_use || '')) + '</span></button>';
      }).join('') + '</div>' +
      '<button class="btn" id="st-add-cat">+ Add new category</button>' +
      '<p class="muted small">Category badalne se fields, labels aur slip foran badal jate hain. Purane bills apni category ke saath rehte hain — kuch delete nahi hota.</p></section>';
    // 2. Language
    html += '<section class="set-sec"><h3>' + SP.i18n.t('language') + '</h3><div class="seg">' +
      '<button class="seg-btn' + (s.language !== 'urdu' ? ' active' : '') + '" data-lang="roman">Roman Urdu</button>' +
      '<button class="seg-btn' + (s.language === 'urdu' ? ' active' : '') + '" data-lang="urdu">Urdu script — اردو</button></div></section>';
    // 3. Print size (Jhon 6 Dec ~16:30 PKT)
    var ps = s.print_size || 'thermal', pw = s.print_width || '80';
    html += '<section class="set-sec"><h3>Print size</h3><div class="seg">' +
      '<button class="seg-btn' + (ps === 'thermal' ? ' active' : '') + '" data-psize="thermal">Thermal 80mm</button>' +
      '<button class="seg-btn' + (ps === 'a4' ? ' active' : '') + '" data-psize="a4">A4</button></div>' +
      (ps === 'thermal' ? '<div class="seg"><button class="seg-btn' + (pw === '80' ? ' active' : '') + '" data-pwidth="80">80mm</button>' +
      '<button class="seg-btn' + (pw === '58' ? ' active' : '') + '" data-pwidth="58">58mm</button></div>' : '') +
      '<p class="muted small">Ye setting is dukaan ke liye save rehti hai — har print / reprint par lagoo hoti hai.</p></section>';
    // 4. PIN
    html += '<section class="set-sec"><h3>' + SP.i18n.t('pin') + '</h3>' +
      (SP.store.hasPin()
        ? '<div class="row-btns"><button class="btn" id="st-pin-change">' + SP.i18n.t('change_pin') + '</button><button class="btn" id="st-pin-remove">' + SP.i18n.t('remove_pin') + '</button></div>'
        : '<button class="btn" id="st-pin-set">' + SP.i18n.t('set_pin') + '</button>') + '</section>';
    // 5. Free/Pro
    html += '<section class="set-sec"><h3>' + SP.i18n.t('plan') + '</h3>' +
      '<p><b>' + (u.plan === 'pro' ? 'Pro' : 'Muft plan — Free') + '</b> — ' + SP.i18n.t(u.plan === 'pro' ? 'pro_price_line' : 'free_line') + '</p>' +
      usageBar(SP.i18n.t('usage_bills'), u.billsThisMonth, u.billsCap) +
      usageBar(SP.i18n.t('usage_products'), u.products, u.productsCap) +
      usageBar(SP.i18n.t('usage_customers'), u.khataCustomers, u.khataCustomersCap) +
      usageBar(SP.i18n.t('usage_suppliers'), u.suppliers, u.suppliersCap) +
      (u.plan === 'free' ? '<button class="btn primary" id="st-pro">' + SP.i18n.t('pro_lein') + '</button><p class="muted small" id="st-pro-note"></p>' : '') + '</section>';
    // 6. Backup + restore
    html += '<section class="set-sec" id="backup-sec"><h3>' + SP.i18n.t('backup_restore') + '</h3>' +
      '<div class="row-btns"><button class="btn primary" id="st-backup">' + SP.i18n.t('backup_now') + '</button>' +
      '<button class="btn" id="st-restore">Wapas Laayein / Restore Karein</button></div>' +
      '<input type="file" id="st-restore-file" accept=".json" hidden>' +
      '<p class="muted">' + SP.i18n.t('storage_usage') + ': <b>' + storageLabel() + '</b></p>' +
      '<div class="list">' + backupHistoryHtml() + '</div></section>';
    // 7. Data
    html += '<section class="set-sec"><h3>' + SP.i18n.t('data') + '</h3><div class="row-btns">' +
      (s.demo_mode ? '<button class="btn" id="st-clear-demo">' + SP.i18n.t('clear_demo') + '</button>' : '<button class="btn" id="st-load-demo">Demo data load karein</button>') +
      '<button class="btn danger" id="st-wipe">' + SP.i18n.t('wipe_all') + '</button></div></section>';
    // 8. About
    html += '<section class="set-sec"><h3>' + SP.i18n.t('about') + '</h3>' +
      '<p class="muted">ERP Suite Simple POS — version 1.0.0 · Static build — data sirf is phone par save hota hai.</p>' +
      '<p>' + SP.i18n.t('fbr_line') + '</p>' +
      '<label class="check"><input type="checkbox" id="st-taxreg"' + (s.sales_tax_registered ? ' checked' : '') + '> Main sales-tax registered hoon</label>' +
      (s.sales_tax_registered ? '<p class="warn">Aap sales-tax registered hain — FBR digital invoicing ke liye licensed integrator / PRAL chahiye, ye app us ke liye nahi hai.</p>' : '') +
      '<p class="muted">Product name: ERP Suite Simple POS (Jhon se confirm hona baaki — D4).</p></section>';
    el.innerHTML = html;
    // wire up
    document.getElementById('st-save-shop').onclick = function () {
      var name = document.getElementById('st-name').value.trim();
      if (!name) { SP.ui.toast('Dukaan ka naam zaroori hai'); return; }
      SP.store.updateActiveBusiness({ name: name, phone: document.getElementById('st-phone').value.trim(), address: document.getElementById('st-address').value.trim() });
      SP.ui.toast('Save ho gaya'); renderTopBar(); go('#/settings');
    };
    el.querySelectorAll('[data-switch-biz]').forEach(function (b) { b.onclick = function () { SP.store.switchBusiness(b.getAttribute('data-switch-biz')); SP.ui.toast('Business switch ho gaya'); go('#/settings'); }; });
    document.getElementById('st-add-biz').onclick = addBusinessForm;
    el.querySelectorAll('[data-cat]').forEach(function (b) {
      b.onclick = function () {
        SP.templates.switchTemplate(b.getAttribute('data-cat'));
        SP.ui.toast('Category badal gayi — purana data mehfooz hai');
        go('#/settings');
      };
    });
    document.getElementById('st-add-cat').onclick = addCategoryForm;
    el.querySelectorAll('[data-lang]').forEach(function (b) { b.onclick = function () { var s2 = SP.store.settings(); s2.language = b.getAttribute('data-lang'); SP.store.saveSettings(s2); go('#/settings'); }; });
    el.querySelectorAll('[data-psize]').forEach(function (b) { b.onclick = function () { var s2 = SP.store.settings(); s2.print_size = b.getAttribute('data-psize'); SP.store.saveSettings(s2); go('#/settings'); }; });
    el.querySelectorAll('[data-pwidth]').forEach(function (b) { b.onclick = function () { var s2 = SP.store.settings(); s2.print_width = b.getAttribute('data-pwidth'); SP.store.saveSettings(s2); go('#/settings'); }; });
    var pinSet = document.getElementById('st-pin-set'), pinChange = document.getElementById('st-pin-change'), pinRemove = document.getElementById('st-pin-remove');
    var pinForm = function () {
      SP.ui.openModal('<h3>' + SP.i18n.t('pin') + '</h3>' + SP.ui.field('4-digit PIN', '<input id="pin-new" type="password" inputmode="numeric" maxlength="4">') +
        '<div class="row-btns"><button class="btn primary" id="pin-save">' + SP.i18n.t('save') + '</button><button class="btn" id="pin-cancel">' + SP.i18n.t('cancel') + '</button></div>');
      document.getElementById('pin-cancel').onclick = SP.ui.closeModal;
      document.getElementById('pin-save').onclick = function () {
        var v = document.getElementById('pin-new').value.trim();
        if (!/^\d{4}$/.test(v)) { SP.ui.toast('PIN 4 digits ka hona chahiye'); return; }
        SP.store.setPin(v).then(function () { SP.ui.closeModal(); go('#/settings'); });
      };
    };
    if (pinSet) pinSet.onclick = pinForm;
    if (pinChange) pinChange.onclick = pinForm;
    if (pinRemove) pinRemove.onclick = function () { SP.store.clearPin(); go('#/settings'); };
    var proBtn = document.getElementById('st-pro');
    if (proBtn) proBtn.onclick = function () { document.getElementById('st-pro-note').textContent = SP.i18n.t('pro_not_live'); };
    document.getElementById('st-backup').onclick = function () {
      SP.backup.exportBackup('manual').then(function (r) {
        SP.ui.toast(SP.i18n.t('backup_done') + ' — ' + r.counts.bills + ' bills, ' + r.counts.khata_entries + ' khata entries, ' + r.counts.customers + ' customers mehfooz hain.');
        go('#/settings');
      });
    };
    document.getElementById('st-restore').onclick = function () { document.getElementById('st-restore-file').click(); };
    document.getElementById('st-restore-file').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      SP.backup.restoreFromFile(f).then(function (res) {
        if (res.ok) {
          SP.ui.toast(res.counts.bills + ' bills, ' + res.counts.khata_entries + ' khata entries, ' + res.counts.customers + ' customers wapas aa gaye — ' + res.shop_name);
          location.reload();
        } else if (!res.cancelled) {
          SP.ui.toast(res.error || 'Restore nahi ho saka');
        }
        e.target.value = '';
      });
    });
    var clearDemo = document.getElementById('st-clear-demo');
    if (clearDemo) clearDemo.onclick = function () {
      SP.ui.confirmDialog({ title: SP.i18n.t('demo_clear'), body: 'Demo data saaf ho jayega aur setup dobara khulega.', okLabel: 'Saaf karein' }).then(function (ok) {
        if (!ok) return;
        SP.store.wipeAll();
        location.hash = '#/setup'; location.reload();
      });
    };
    var loadDemo = document.getElementById('st-load-demo');
    if (loadDemo) loadDemo.onclick = function () {
      SP.ui.confirmDialog({ title: 'Demo data load karein', body: 'Maujooda data ki jagah demo data aa jayega. Pehle backup le lein.', okLabel: 'Demo load karein' }).then(function (ok) {
        if (!ok) return;
        SP.backup.exportBackup('before-restore').then(function () { SP.store.loadDemo(); location.reload(); });
      });
    };
    document.getElementById('st-wipe').onclick = function () {
      var name = SP.store.settings().shop_name;
      SP.ui.openModal('<h3>' + SP.i18n.t('wipe_all') + '</h3><p class="warn">Ye action wapas nahi ho sakta. Pehle aap ka backup download ho jayega.</p>' +
        SP.ui.field('Confirm karne ke liye dukaan ka naam likhein: ' + name, '<input id="wipe-name" type="text">') +
        '<div class="row-btns"><button class="btn danger" id="wipe-ok">' + SP.i18n.t('wipe_all') + '</button><button class="btn" id="wipe-cancel">' + SP.i18n.t('cancel') + '</button></div>');
      document.getElementById('wipe-cancel').onclick = SP.ui.closeModal;
      document.getElementById('wipe-ok').onclick = function () {
        if (document.getElementById('wipe-name').value.trim() !== name) { SP.ui.toast('Naam match nahi karta'); return; }
        SP.backup.exportBackup('before-wipe').then(function () {
          SP.store.wipeAll();
          location.hash = '#/setup'; location.reload();
        });
      };
    };
    document.getElementById('st-taxreg').addEventListener('change', function (e) {
      var s2 = SP.store.settings(); s2.sales_tax_registered = e.target.checked; SP.store.saveSettings(s2); go('#/settings');
    });
  }
  function storageLabel() {
    var b = SP.store.storageUsageBytes();
    if (b > 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(b / 1024) + ' KB';
  }
  function backupHistoryHtml() {
    var h = (SP.store.DB.backup_history || []).slice().sort(function (a, b) { return (b.time || '').localeCompare(a.time || ''); });
    if (!h.length) return '<p class="muted">Abhi tak koi backup nahi — aaj pehla backup lein.</p>';
    return h.map(function (x) {
      return '<div class="row"><div><b>' + SP.store.esc(x.file_name || '') + '</b><br><span class="muted">' + SP.store.fmtDateShort(x.date) + ' · ' + SP.store.esc(x.source || 'manual') + ' · ' + (x.counts ? x.counts.bills + ' bills' : '') + '</span></div></div>';
    }).join('');
  }
  function addBusinessForm() {
    var cats = SP.store.templateList().map(function (t) { return '<option value="' + t.id + '">' + SP.store.esc(SP.templates.templateName(t)) + '</option>'; }).join('');
    SP.ui.openModal('<h3>+ Naya business</h3>' +
      SP.ui.field(SP.i18n.t('shop_name') + ' *', '<input id="ab-name" type="text">') +
      SP.ui.field(SP.i18n.t('phone'), '<input id="ab-phone" type="tel">') +
      SP.ui.field(SP.i18n.t('address'), '<input id="ab-address" type="text">') +
      SP.ui.field(SP.i18n.t('template'), '<select id="ab-cat">' + cats + '</select>') +
      '<p class="muted small">Naya business isi data par chalega — purane bills aur khata mehfooz rehte hain.</p>' +
      '<div class="row-btns"><button class="btn primary" id="ab-save">' + SP.i18n.t('save') + '</button><button class="btn" id="ab-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('ab-cancel').onclick = SP.ui.closeModal;
    document.getElementById('ab-save').onclick = function () {
      var name = document.getElementById('ab-name').value.trim();
      if (!name) { SP.ui.toast('Naam zaroori hai'); return; }
      SP.store.addBusiness({ name: name, phone: document.getElementById('ab-phone').value.trim(), address: document.getElementById('ab-address').value.trim(), template_id: document.getElementById('ab-cat').value });
      SP.ui.closeModal();
      SP.ui.toast('Business add ho gaya — ' + name);
      go('#/settings');
    };
  }
  function addCategoryForm() {
    var fieldRow = function (i) {
      return '<div class="cat-field"><input type="text" placeholder="Field ka naam (e.g. Delivery date)" data-cf-label="' + i + '">' +
        '<select data-cf-type="' + i + '"><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option></select></div>';
    };
    SP.ui.openModal('<h3>+ Add new category</h3>' +
      SP.ui.field('Category ka naam *', '<input id="ac-name" type="text" placeholder="e.g. Juice Bar">') +
      SP.ui.field('Billing mode', '<select id="ac-mode"><option value="product">Products</option><option value="service">Services</option><option value="both">Dono (products + services)</option></select>') +
      SP.ui.field('Khata importance', '<select id="ac-khata"><option value="LOW">LOW</option><option value="MEDIUM" selected>MEDIUM</option><option value="HIGH">HIGH</option></select>') +
      '<label class="field"><span>Custom fields (optional — bill par dikhenge)</span>' + fieldRow(0) + fieldRow(1) + fieldRow(2) + '</label>' +
      SP.ui.field('Bill footer (optional)', '<input id="ac-footer" type="text" placeholder="e.g. 7 din mein exchange">') +
      '<p class="muted small">Nayi category foran kaam karegi — billing fields, bill aur khata labels sab is ke mutabiq badal jayenge.</p>' +
      '<div class="row-btns"><button class="btn primary" id="ac-save">' + SP.i18n.t('save') + '</button><button class="btn" id="ac-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('ac-cancel').onclick = SP.ui.closeModal;
    document.getElementById('ac-save').onclick = function () {
      var name = document.getElementById('ac-name').value.trim();
      if (!name) { SP.ui.toast('Naam zaroori hai'); return; }
      var fields = [];
      for (var i = 0; i < 3; i++) {
        var lab = (document.querySelector('[data-cf-label="' + i + '"]') || {}).value || '';
        lab = lab.trim();
        if (lab) {
          var type = (document.querySelector('[data-cf-type="' + i + '"]') || {}).value || 'text';
          fields.push({ key: 'custom_' + i, label_roman: lab, label_urdu: lab, type: type });
        }
      }
      var t = {
        id: 'custom-' + SP.store.uid().slice(0, 8), version: 1,
        name_roman: name, name_urdu: name, name_en: name,
        billing_mode: document.getElementById('ac-mode').value,
        khata_importance: document.getElementById('ac-khata').value,
        one_line_use: 'Custom category', special_fields: fields,
        line_variant: null, unit_options: ['pc'], unit_selector: false,
        per_line_service: null, slip: 'none',
        bill_footer: document.getElementById('ac-footer').value.trim(),
        seed_items: [], prices: 'Custom category — user-defined', custom: true
      };
      SP.store.saveCustomTemplate(t);
      SP.templates.switchTemplate(t.id);
      SP.ui.closeModal();
      SP.ui.toast('Category add ho gayi — ' + name);
      go('#/settings');
    };
  }
  function renderBackupScreen(el) {
    el.innerHTML = '<h2>' + SP.i18n.t('backup_restore') + '</h2><div class="card"><p class="muted">Backup aur restore Settings mein hai.</p><button class="btn primary" id="bk-go">Settings kholein</button></div>';
    document.getElementById('bk-go').onclick = function () { go('#/settings'); };
  }
  function boot() {
    viewEl = document.getElementById('view');
    topEl = document.getElementById('topbar');
    tabsEl = document.getElementById('tabbar');
    SP.ui.init();
    window.addEventListener('hashchange', route);
    route();
  }
  document.addEventListener('DOMContentLoaded', boot);
  window.SP = window.SP || {};
  SP.app = { go: go, route: route, renderTopBar: renderTopBar };
})();
