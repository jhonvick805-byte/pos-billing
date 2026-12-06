/* billing.js — the core billing screen (design §3.2, 10 interface decisions).
   Cart is in-memory until saved; held bills live in simplepos.bills with
   status 'held' and a hold_id (bill no assigned only on completion). */
(function () {
  var cart = null; // {lines, discount, discountType, method, tendered, customerId, templateFields, holdId}
  var searchEl, resultsEl;

  function blankCart() {
    return { lines: [], discount: 0, discountType: 'flat', method: 'cash', tendered: '', customerId: null, templateFields: {}, holdId: null };
  }
  function products() { return SP.store.DB.products.filter(function (p) { return !p.archived; }); }
  function activeProducts() { return products(); }

  function render(el) {
    if (!cart) cart = blankCart();
    var t = SP.templates.current();
    var held = SP.store.heldBills();
    var html = '';
    // Held bills chips
    if (held.length) {
      html += '<div class="held-row">' + held.map(function (h) {
        return '<button class="chip held-chip" data-resume-hold="' + h.hold_id + '">Hold #' + SP.store.esc(h.hold_id.slice(-4)) + ' · ' + SP.store.fmtRs(heldTotal(h)) + ' ✕</button>';
      }).join('') + '<span class="muted small">' + held.length + '/3 hold</span></div>';
    }
    html += '<div class="search-wrap"><input id="billing-search" type="text" inputmode="search" autocomplete="off" placeholder="' + SP.i18n.t('search_placeholder') + '" value=""><div id="billing-results" class="results"></div></div>';
    html += '<div class="quick-grid">' + quickTiles(t) + '</div>';
    html += '<div id="special-fields" class="special-fields"></div>';
    html += '<div id="cart-lines" class="cart-lines"></div>';
    html += '<div class="bill-options">' +
      '<label class="field inline"><span>' + SP.i18n.t('discount') + '</span><span class="disc-row"><input id="disc-amount" type="number" min="0" step="1" inputmode="numeric" value="' + (cart.discount || '') + '">' +
      '<select id="disc-type"><option value="flat"' + (cart.discountType === 'flat' ? ' selected' : '') + '>Rs</option><option value="pct"' + (cart.discountType === 'pct' ? ' selected' : '') + '>%</option></select></span></label>' +
      '</div>';
    html += '<div class="pay-row" id="pay-row">' + paymentChips() + '</div>';
    html += '<div id="customer-box" class="customer-box"></div>';
    html += '<div class="tender-row" id="tender-row">' +
      '<label class="field"><span>' + SP.i18n.t('tendered') + '</span><input id="tendered" type="number" min="0" step="1" inputmode="numeric" value="' + SP.store.esc(cart.tendered) + '"></label>' +
      '<div class="change-box"><span>' + SP.i18n.t('change_due') + '</span><b id="change-due">Rs 0</b></div></div>';
    html += '<div class="fast-cash" id="fast-cash">' +
      [100, 500, 1000, 5000].map(function (v) { return '<button class="btn fast" data-fast="' + v + '">Rs ' + v.toLocaleString('en-US') + '</button>'; }).join('') +
      '<button class="btn fast" data-fast="exact">' + SP.i18n.t('exact') + '</button></div>';
    html += '<div class="total-bar"><span>' + SP.i18n.t('grand_total') + '</span><b id="grand-total">Rs 0</b></div>';
    html += '<div class="action-row">' +
      '<button class="btn primary big" id="btn-save-print">' + SP.i18n.t('save_print') + '</button>' +
      '<button class="btn big" id="btn-save">' + SP.i18n.t('save_only') + '</button>' +
      '<button class="btn big" id="btn-hold">' + SP.i18n.t('hold') + '</button>' +
      '<button class="btn big" id="btn-new">' + SP.i18n.t('new_bill') + '</button></div>';
    html += '<p class="muted small hints">' + SP.i18n.t('search_hint') + '</p>';
    el.innerHTML = html;
    searchEl = document.getElementById('billing-search');
    resultsEl = document.getElementById('billing-results');
    SP.templates.renderSpecialFields(document.getElementById('special-fields'), cart.templateFields);
    bind(el);
    renderCart();
    renderCustomerBox();
    setTimeout(function () { try { searchEl.focus(); } catch (e) {} }, 30);
  }

  function heldTotal(h) {
    return SP.store.billLines(h.id).reduce(function (s, l) { return s + (Number(l.line_total) || 0); }, 0);
  }
  function quickTiles(t) {
    var items = activeProducts().slice(0, 12);
    if (!items.length) return '<p class="muted">Koi product nahi — neeche search se naya item banayein.</p>';
    return items.map(function (p) {
      return '<button class="tile" data-add="' + p.id + '"><span class="tile-name">' + SP.store.esc(p.name) + '</span><span class="tile-price">' + SP.store.fmtRs(p.price) + '</span></button>';
    }).join('');
  }
  function paymentChips() {
    var methods = ['cash', 'jazzcash', 'easypaisa', 'bank', 'card', 'udhaar'];
    return methods.map(function (m) {
      return '<button class="chip pay-chip' + (cart.method === m ? ' active' : '') + '" data-method="' + m + '">' + SP.i18n.t('method_' + m) + '</button>';
    }).join('');
  }
  function bind(el) {
    searchEl.addEventListener('input', function () { renderResults(searchEl.value); });
    searchEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var first = resultsEl.querySelector('[data-pick]');
        if (first) { addProductById(first.getAttribute('data-pick')); }
        else if (searchEl.value.trim()) { inlineCreateProduct(searchEl.value.trim()); }
      }
    });
    // The delegated click handler lives on the PERSISTENT #view element,
    // but bind() runs on EVERY billing render — addEventListener without a
    // remove stacked one more identical handler per visit, so one tile
    // click added the item N times (R2 live test: Rice/Daal doubled on
    // BILL-0001). Remove-then-add with the single stored reference keeps
    // exactly one handler no matter how often billing re-renders.
    el.removeEventListener('click', onContainerClick);
    el.addEventListener('click', onContainerClick);
    el.querySelector('#disc-amount').addEventListener('input', function (e) { cart.discount = Number(e.target.value) || 0; renderCart(); });
    el.querySelector('#disc-type').addEventListener('change', function (e) { cart.discountType = e.target.value; renderCart(); });
    el.querySelector('#tendered').addEventListener('input', function (e) { cart.tendered = e.target.value; renderCart(); });
    el.querySelector('#btn-save-print').addEventListener('click', function () { saveBill(true); });
    el.querySelector('#btn-save').addEventListener('click', function () { saveBill(false); });
    el.querySelector('#btn-hold').addEventListener('click', holdBill);
    el.querySelector('#btn-new').addEventListener('click', function () { cart = blankCart(); SP.app.go('#/billing'); });
  }

  // Single delegated click handler for the billing view (see bind() —
  // stored once at module level so removeEventListener can de-duplicate it).
  function onContainerClick(e) {
    var addBtn = e.target.closest('[data-add]');
    if (addBtn) { addProductById(addBtn.getAttribute('data-add')); return; }
    var pick = e.target.closest('[data-pick]');
    if (pick) { addProductById(pick.getAttribute('data-pick')); return; }
    var newItem = e.target.closest('[data-new-item]');
    if (newItem) { inlineCreateProduct(searchEl.value.trim()); return; }
    var chip = e.target.closest('[data-method]');
    if (chip) { setMethod(chip.getAttribute('data-method')); return; }
    var fast = e.target.closest('[data-fast]');
    if (fast) { applyFastCash(fast.getAttribute('data-fast')); return; }
    var resume = e.target.closest('[data-resume-hold]');
    if (resume) { resumeHold(resume.getAttribute('data-resume-hold')); return; }
    var cust = e.target.closest('[data-pick-customer]');
    if (cust) { pickCustomer(cust.getAttribute('data-pick-customer')); return; }
    var newCust = e.target.closest('[data-new-customer]');
    if (newCust) { inlineCreateCustomer(); return; }
    var clearCust = e.target.closest('[data-clear-customer]');
    if (clearCust) { cart.customerId = null; renderCustomerBox(); return; }
  }
  function renderResults(q) {
    q = (q || '').trim().toLowerCase();
    if (!q) { resultsEl.innerHTML = ''; return; }
    var matches = activeProducts().filter(function (p) {
      return p.name.toLowerCase().indexOf(q) >= 0 || (p.barcode && String(p.barcode).toLowerCase().indexOf(q) >= 0);
    }).slice(0, 8);
    var html = matches.map(function (p) {
      return '<button class="result" data-pick="' + p.id + '"><span>' + SP.store.esc(p.name) + '</span><b>' + SP.store.fmtRs(p.price) + '</b></button>';
    }).join('');
    if (!matches.length) html += '<button class="result new" data-new-item>' + SP.i18n.t('add_item') + ': "' + SP.store.esc(q) + '"</button>';
    resultsEl.innerHTML = html;
  }
  function addProductById(id) {
    var p = activeProducts().find(function (x) { return x.id === id; });
    if (!p) return;
    var existing = cart.lines.find(function (l) { return l.product_id === p.id && !l.variant; });
    if (existing && (p.unit === 'pc' || p.unit === 'service')) { existing.qty += 1; existing.line_total = existing.qty * existing.charged_price; }
    else cart.lines.push({ product_id: p.id, name: p.name, qty: 1, unit: p.unit || 'pc', list_price: p.price, charged_price: p.price, line_total: p.price, variant: '', service: '' });
    searchEl.value = ''; resultsEl.innerHTML = '';
    renderCart();
    setTimeout(function () { try { searchEl.focus(); } catch (e) {} }, 10);
  }
  function inlineCreateProduct(name) {
    var cap = SP.store.capCheck('product');
    if (!cap.allowed) { SP.ui.upgradePrompt({ body: 'Products ki muft limit (100) poori ho gayi. Pro lein — Rs 499/mahina, 500 products.' }); return; }
    SP.ui.openModal('<h3>' + SP.i18n.t('add_item') + '</h3>' +
      SP.ui.field(SP.i18n.t('item_name'), '<input id="np-name" type="text" value="' + SP.store.esc(name) + '">') +
      SP.ui.field(SP.i18n.t('price'), '<input id="np-price" type="number" min="0" step="1" inputmode="numeric">') +
      SP.ui.field(SP.i18n.t('barcode_optional'), '<input id="np-barcode" type="text">') +
      '<div class="row-btns"><button class="btn primary" id="np-save">' + SP.i18n.t('save') + '</button><button class="btn" id="np-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('np-cancel').onclick = SP.ui.closeModal;
    document.getElementById('np-save').onclick = function () {
      var nm = document.getElementById('np-name').value.trim();
      var pr = Math.floor(Number(document.getElementById('np-price').value) || 0);
      if (!nm || pr <= 0) { SP.ui.toast('Naam aur price zaroori hai'); return; }
      var p = { id: SP.store.uid(), name: nm, price: pr, barcode: document.getElementById('np-barcode').value.trim(), on_hand: null, unit: 'pc', variant: '', kind: 'product', archived: false, created_at: new Date().toISOString() };
      SP.store.DB.products.push(p); SP.store.save('products');
      SP.ui.closeModal();
      addProductById(p.id);
    };
  }
  function renderCart() {
    var box = document.getElementById('cart-lines');
    if (!box) return;
    if (!cart.lines.length) { box.innerHTML = '<p class="muted">' + SP.i18n.t('cart_empty') + '</p>'; }
    else {
      box.innerHTML = cart.lines.map(function (l, i) {
        return '<div class="cart-line"><div class="cl-main"><b>' + SP.store.esc(l.name) + '</b>' +
          SP.templates.lineVariantField(l) + SP.templates.lineServiceOptions(l) +
          '<span class="cl-detail"><button class="step" data-dec="' + i + '">−</button><span class="qty">' + l.qty + ' ' + SP.store.esc(l.unit) + '</span><button class="step" data-inc="' + i + '">+</button>' +
          ' × <button class="price-override" data-price="' + i + '">' + SP.store.fmtRs(l.charged_price) + '</button>' +
          (l.charged_price !== l.list_price ? ' <s class="muted">' + SP.store.fmtRs(l.list_price) + '</s>' : '') +
          '</span></div>' +
          '<div class="cl-right"><b>' + SP.store.fmtRs(l.line_total) + '</b><button class="icon-btn" data-del="' + i + '" title="Hatayein">✕</button></div></div>';
      }).join('');
      box.querySelectorAll('[data-inc]').forEach(function (b) { b.onclick = function () { changeQty(+b.getAttribute('data-inc'), 1); }; });
      box.querySelectorAll('[data-dec]').forEach(function (b) { b.onclick = function () { changeQty(+b.getAttribute('data-dec'), -1); }; });
      box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { cart.lines.splice(+b.getAttribute('data-del'), 1); renderCart(); }; });
      box.querySelectorAll('[data-price]').forEach(function (b) { b.onclick = function () { overridePrice(+b.getAttribute('data-price')); }; });
      box.querySelectorAll('[data-line-variant]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var idx = Array.prototype.indexOf.call(box.querySelectorAll('[data-line-variant]'), inp);
          cart.lines[idx].variant = inp.value;
        });
      });
      box.querySelectorAll('[data-line-unit]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var idx = Array.prototype.indexOf.call(box.querySelectorAll('[data-line-unit]'), sel);
          cart.lines[idx].unit = sel.value;
        });
      });
      box.querySelectorAll('[data-line-service]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var idx = Array.prototype.indexOf.call(box.querySelectorAll('[data-line-service]'), sel);
          cart.lines[idx].service = sel.value;
        });
      });
    }
    var totals = calcTotals();
    var gt = document.getElementById('grand-total');
    if (gt) gt.textContent = SP.store.fmtRs(totals.total);
    var ch = document.getElementById('change-due');
    if (ch) {
      var tendered = Math.floor(Number(cart.tendered) || 0);
      ch.textContent = SP.store.fmtRs(Math.max(0, tendered - totals.total));
    }
    var tr = document.getElementById('tender-row');
    if (tr) tr.style.display = cart.method === 'cash' ? '' : 'none';
    var fc = document.getElementById('fast-cash');
    if (fc) fc.style.display = cart.method === 'cash' ? '' : 'none';
  }
  function changeQty(i, d) {
    var l = cart.lines[i];
    if (!l) return;
    l.qty = Math.max(0, +(l.qty + d).toFixed(2));
    if (l.qty === 0) cart.lines.splice(i, 1);
    else l.line_total = Math.round(l.qty * l.charged_price);
    renderCart();
  }
  function overridePrice(i) {
    var l = cart.lines[i];
    SP.ui.openModal('<h3>Price badlein</h3><p class="muted">' + SP.store.esc(l.name) + ' — list price ' + SP.store.fmtRs(l.list_price) + '</p>' +
      SP.ui.field('Charged price (Rs)', '<input id="op-price" type="number" min="0" step="1" inputmode="numeric" value="' + l.charged_price + '">') +
      '<div class="row-btns"><button class="btn primary" id="op-save">' + SP.i18n.t('save') + '</button><button class="btn" id="op-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('op-cancel').onclick = SP.ui.closeModal;
    document.getElementById('op-save').onclick = function () {
      var v = Math.floor(Number(document.getElementById('op-price').value) || 0);
      if (v < 0) return;
      l.charged_price = v; l.line_total = Math.round(l.qty * v);
      SP.ui.closeModal(); renderCart();
    };
  }
  function calcTotals() {
    var subtotal = cart.lines.reduce(function (s, l) { return s + (Number(l.line_total) || 0); }, 0);
    var discount = cart.discountType === 'pct' ? Math.round(subtotal * (Number(cart.discount) || 0) / 100) : Math.floor(Number(cart.discount) || 0);
    discount = Math.min(discount, subtotal);
    return { subtotal: subtotal, discount: discount, total: subtotal - discount };
  }
  function setMethod(m) {
    cart.method = m;
    document.querySelectorAll('.pay-chip').forEach(function (c) { c.classList.toggle('active', c.getAttribute('data-method') === m); });
    renderCart();
    renderCustomerBox();
  }
  function renderCustomerBox() {
    var box = document.getElementById('customer-box');
    if (!box) return;
    if (cart.method !== 'udhaar') { box.innerHTML = ''; return; }
    var cust = cart.customerId ? SP.store.DB.customers.find(function (c) { return c.id === cart.customerId; }) : null;
    if (cust) {
      var bal = SP.store.partyBalance(cust.id);
      box.innerHTML = '<div class="cust-picked"><b>' + SP.store.esc(cust.name) + '</b> <span class="muted">' + SP.store.esc(cust.phone || '') + ' · Khata baaki: ' + SP.store.fmtRs(bal) + '</span> <button class="btn small" data-clear-customer>' + SP.i18n.t('remove') + '</button></div>';
      return;
    }
    var list = SP.store.DB.customers.slice(0, 6);
    box.innerHTML = '<div class="cust-picker"><input id="cust-search" type="text" placeholder="' + SP.i18n.t('choose_customer') + ' — naam ya phone…">' +
      '<div class="cust-list">' + list.map(function (c) {
        return '<button class="result" data-pick-customer="' + c.id + '"><span>' + SP.store.esc(c.name) + '</span><b>' + SP.store.esc(c.phone || '') + '</b></button>';
      }).join('') + '</div>' +
      '<button class="btn" data-new-customer>' + SP.i18n.t('new_customer') + '</button></div>';
    var inp = document.getElementById('cust-search');
    if (inp) inp.addEventListener('input', function () {
      var q = inp.value.trim().toLowerCase();
      var matches = SP.store.DB.customers.filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0 || (c.phone || '').indexOf(q) >= 0; }).slice(0, 6);
      box.querySelector('.cust-list').innerHTML = matches.map(function (c) {
        return '<button class="result" data-pick-customer="' + c.id + '"><span>' + SP.store.esc(c.name) + '</span><b>' + SP.store.esc(c.phone || '') + '</b></button>';
      }).join('');
    });
  }
  function pickCustomer(id) {
    cart.customerId = id;
    renderCustomerBox();
  }
  function inlineCreateCustomer() {
    SP.customers.quickAdd(function (c) { cart.customerId = c.id; renderCustomerBox(); });
  }
  function applyFastCash(v) {
    var totals = calcTotals();
    cart.tendered = v === 'exact' ? String(totals.total) : String(v);
    var inp = document.getElementById('tendered');
    if (inp) inp.value = cart.tendered;
    renderCart();
  }
  function collectTemplateFields() {
    var sf = document.getElementById('special-fields');
    var vals = SP.templates.collectSpecialFields(sf);
    // auto-token: today's bill sequence
    var t = SP.templates.current();
    (t.special_fields || []).forEach(function (f) {
      if (f.type === 'auto-token' && !vals[f.key]) vals[f.key] = String(SP.store.billsOn(SP.store.todayStr()).length + SP.store.heldBills().length + 1).padStart(3, '0');
    });
    return vals;
  }
  function saveBill(printAfter) {
    if (!cart.lines.length) { SP.ui.toast('Pehle item add karein'); return; }
    var totals = calcTotals();
    var cap = SP.store.capCheck('bill');
    if (!cap.allowed) { SP.ui.upgradePrompt({ body: 'Is mahine ke 100 bill poore ho gaye. Pro lein — Rs 499/mahina, unlimited bills. / You have used all 100 free bills this month. Go Pro — Rs 499/month for unlimited bills.' }); return; }
    if (cart.method === 'cash') {
      var tendered = Math.floor(Number(cart.tendered) || 0);
      if (tendered < totals.total) {
        SP.ui.toast(SP.i18n.t('paise_kam') + ' — ' + SP.i18n.t('shortfall') + ': ' + SP.store.fmtRs(totals.total - tendered));
        return;
      }
    }
    var customerId = null, advanceUsed = 0;
    if (cart.method === 'udhaar') {
      if (!cart.customerId) { SP.ui.toast(SP.i18n.t('customer_required_udhaar')); return; }
      var kcap = SP.store.capCheck('khataCustomer');
      var partyExists = SP.store.DB.khata_parties.some(function (p) { return p.id === cart.customerId; });
      if (!partyExists && !kcap.allowed) { SP.ui.upgradePrompt({ body: 'Muft plan mein 50 khata customers ki limit poori ho gayi. Pro lein — Rs 499/mahina, unlimited khata.' }); return; }
      customerId = cart.customerId;
      var oldBal = SP.store.partyBalance(customerId);
      if (oldBal < 0) advanceUsed = Math.min(-oldBal, totals.total);
      SP.customers.ensureKhataParty(customerId);
    }
    var templateFields = collectTemplateFields();
    if (advanceUsed > 0) templateFields._advance_used = advanceUsed;
    var billNo = SP.store.consumeBillNo();
    var now = new Date();
    var bill = {
      id: SP.store.uid(), bill_no: billNo, date: SP.store.todayStr(), created_at: now.toISOString(),
      subtotal: totals.subtotal, discount: totals.discount, discount_type: cart.discountType, total: totals.total,
      payment_method: cart.method,
      tendered: cart.method === 'cash' ? Math.floor(Number(cart.tendered) || 0) : null,
      change_due: cart.method === 'cash' ? Math.max(0, Math.floor(Number(cart.tendered) || 0) - totals.total) : 0,
      customer_id: customerId, template_id: SP.store.settings().template_id,
      template_fields: templateFields, status: 'valid', returned_by_bill_no: null,
      qr_code: SP.store.newShortCode(), held: false, hold_id: null, note: ''
    };
    SP.store.DB.bills.push(bill);
    cart.lines.forEach(function (l) {
      SP.store.DB.bill_lines.push({
        id: SP.store.uid(), bill_id: bill.id, product_id: l.product_id || null,
        name: l.name + (l.variant ? ' — ' + l.variant : '') + (l.service ? ' (' + l.service + ')' : ''),
        qty: l.qty, unit: l.unit, list_price: l.list_price, charged_price: l.charged_price, line_total: l.line_total
      });
    });
    // stock decrement (only when on_hand is tracked)
    cart.lines.forEach(function (l) {
      if (!l.product_id) return;
      var p = SP.store.DB.products.find(function (x) { return x.id === l.product_id; });
      if (p && p.on_hand !== null && p.on_hand !== undefined) p.on_hand = Math.max(0, p.on_hand - l.qty);
    });
    if (cart.method === 'udhaar') {
      SP.store.DB.khata_entries.push({
        id: SP.store.uid(), party_id: customerId, kind: 'bill_udhaar', amount: totals.total, method: null,
        bill_id: bill.id, corrects_entry_id: null, note: 'Bill ' + billNo, date: SP.store.todayStr(), created_at: now.toISOString()
      });
    }
    // held bill being completed: remove the held record
    if (cart.holdId) {
      var held = SP.store.DB.bills.find(function (b) { return b.hold_id === cart.holdId; });
      if (held) {
        SP.store.DB.bill_lines = SP.store.DB.bill_lines.filter(function (l) { return l.bill_id !== held.id; });
        SP.store.DB.bills = SP.store.DB.bills.filter(function (b) { return b.id !== held.id; });
      }
    }
    SP.store.save('products'); SP.store.save('bills'); SP.store.save('bill_lines'); SP.store.save('khata_entries'); SP.store.save('shop_settings');
    var savedNo = bill.bill_no;
    cart = blankCart();
    showSuccess(savedNo, printAfter);
  }
  function showSuccess(billNo, printAfter) {
    var el = document.getElementById('view');
    el.innerHTML = '<div class="success"><div class="success-no">' + SP.store.esc(billNo) + '</div>' +
      '<p>' + SP.i18n.t('bill_saved') + '</p>' +
      '<div class="row-btns"><button class="btn primary big" id="sc-print">' + SP.i18n.t('print_karein') + '</button>' +
      '<button class="btn big" id="sc-wa">' + SP.i18n.t('whatsapp_bhejein') + '</button>' +
      '<button class="btn big" id="sc-new">' + SP.i18n.t('new_bill') + '</button></div></div>';
    document.getElementById('sc-new').onclick = function () { SP.app.go('#/billing'); };
    document.getElementById('sc-print').onclick = function () { SP.app.go('#/print/' + billNo); };
    document.getElementById('sc-wa').onclick = function () { SP.printing.shareBillWhatsApp(billNo); };
    if (printAfter) SP.app.go('#/print/' + billNo);
  }
  function holdBill() {
    if (SP.store.plan() === 'free') { SP.ui.proFeaturePrompt('Hold-bill'); return; }
    if (!cart.lines.length) { SP.ui.toast('Pehle item add karein'); return; }
    if (SP.store.heldBills().length >= 3) { SP.ui.toast(SP.i18n.t('hold_max_msg')); return; }
    var holdId = SP.store.uid().slice(0, 8);
    var now = new Date();
    var held = {
      id: SP.store.uid(), bill_no: null, date: SP.store.todayStr(), created_at: now.toISOString(),
      subtotal: calcTotals().subtotal, discount: calcTotals().discount, discount_type: cart.discountType,
      total: calcTotals().total, payment_method: cart.method, tendered: null, change_due: 0,
      customer_id: cart.customerId, template_id: SP.store.settings().template_id,
      template_fields: collectTemplateFields(), status: 'held', returned_by_bill_no: null,
      qr_code: null, held: true, hold_id: holdId, note: ''
    };
    SP.store.DB.bills.push(held);
    cart.lines.forEach(function (l) {
      SP.store.DB.bill_lines.push({ id: SP.store.uid(), bill_id: held.id, product_id: l.product_id || null, name: l.name + (l.variant ? ' — ' + l.variant : ''), qty: l.qty, unit: l.unit, list_price: l.list_price, charged_price: l.charged_price, line_total: l.line_total });
    });
    SP.store.save('bills'); SP.store.save('bill_lines');
    cart = blankCart();
    SP.ui.toast('Bill hold kar diya');
    SP.app.go('#/billing');
  }
  function resumeHold(holdId) {
    var held = SP.store.DB.bills.find(function (b) { return b.hold_id === holdId; });
    if (!held) return;
    var lines = SP.store.billLines(held.id).map(function (l) {
      return { product_id: l.product_id, name: l.name, qty: l.qty, unit: l.unit, list_price: l.list_price, charged_price: l.charged_price, line_total: l.line_total, variant: '', service: '' };
    });
    cart = { lines: lines, discount: held.discount || 0, discountType: held.discount_type || 'flat', method: held.payment_method || 'cash', tendered: '', customerId: held.customer_id, templateFields: held.template_fields || {}, holdId: holdId };
    SP.app.go('#/billing');
  }
  function handleKey(e) {
    if (!location.hash.startsWith('#/billing')) return;
    var tag = (e.target && e.target.tagName) || '';
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (e.key === 'F2') { e.preventDefault(); if (searchEl) searchEl.focus(); }
    else if (e.key === 'F8') { e.preventDefault(); saveBill(true); }
    else if (e.key === 'F9') { e.preventDefault(); cart = blankCart(); SP.app.go('#/billing'); }
    else if (e.key === 'Escape' && !typing) { if (searchEl) { searchEl.value = ''; renderResults(''); } }
    else if ((e.key === 'F3' || e.key === 'F4') && !typing && cart && cart.lines.length) {
      e.preventDefault();
      changeQty(cart.lines.length - 1, e.key === 'F3' ? 1 : -1);
    }
    else if (e.key === 'F6' && !typing) { e.preventDefault(); var d = document.getElementById('disc-amount'); if (d) d.focus(); }
  }
  document.addEventListener('keydown', handleKey);
  window.SP = window.SP || {};
  SP.billing = { render: render, calcTotals: calcTotals, getCart: function () { return cart; }, setCart: function (c) { cart = c; }, blankCart: blankCart };
})();
