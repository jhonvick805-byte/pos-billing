/* cashbook.js — daily cash book / roznaamcha + 5-tap day-close.
   Auto cash movements are a DERIVED view over bills + khata entries —
   NEVER duplicated rows in cash_entries (manual rows only). */
(function () {
  var viewDate = null;
  var DENOMS = [5000, 1000, 500, 100, 50, 20, 10];

  function render(el, params) {
    viewDate = (params && params.date) || SP.store.todayStr();
    var s = SP.store.daySummary(viewDate);
    var expected = SP.store.expectedCash(viewDate);
    var closed = SP.store.DB.day_closes.find(function (c) { return c.date === viewDate; });
    var html = '<h2>' + SP.i18n.t('cashbook_title') + '</h2>';
    html += '<div class="date-nav"><button class="btn small" data-date="' + SP.store.todayStr() + '">' + SP.i18n.t('today') + '</button>' +
      '<button class="btn small" data-date="' + SP.store.addDaysStr(SP.store.todayStr(), -1) + '">' + SP.i18n.t('yesterday') + '</button>' +
      '<input type="date" id="cb-date" value="' + viewDate + '"></div>';
    html += '<div class="cards3">' +
      '<div class="card"><span>Cash sales</span><b>' + SP.store.fmtRs(s.cashSales) + '</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('aaj_wasooli') + '</span><b>' + SP.store.fmtRs(s.wasooliCash) + '</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('cash_in_hand') + '</span><b>' + SP.store.fmtRs(expected) + '</b><small>' + (closed ? 'Din band hai ✓' : 'Din khula hai') + '</small></div></div>';
    html += '<h3>Aaj ki movement (auto + manual)</h3><div class="list">' + renderMovements(viewDate, s) + '</div>';
    html += '<div class="row-btns"><button class="btn" id="cb-in">' + SP.i18n.t('cash_in') + '</button>' +
      '<button class="btn" id="cb-out">' + SP.i18n.t('cash_out') + '</button>' +
      '<button class="btn" id="cb-kharcha">' + SP.i18n.t('kharcha') + '</button></div>';
    html += '<button class="btn primary big full" id="cb-close">' + SP.i18n.t('day_close') + '</button>';
    var yest = SP.store.addDaysStr(SP.store.todayStr(), -1);
    if (viewDate === SP.store.todayStr() && !SP.store.DB.day_closes.find(function (c) { return c.date === yest; }) && SP.store.DB.bills.some(function (b) { return b.date === yest; })) {
      html += '<p class="warn">Kal ka din band nahi hua — abhi band karein? Billing phir bhi chalti rahegi.</p>';
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-date]').forEach(function (b) { b.onclick = function () { SP.app.go('#/cashbook/' + b.getAttribute('data-date')); }; });
    document.getElementById('cb-date').addEventListener('change', function (e) { if (e.target.value) SP.app.go('#/cashbook/' + e.target.value); });
    document.getElementById('cb-in').onclick = function () { manualEntry('in'); };
    document.getElementById('cb-out').onclick = function () { manualEntry('out'); };
    document.getElementById('cb-kharcha').onclick = function () { manualEntry('kharcha'); };
    document.getElementById('cb-close').onclick = function () { SP.app.go('#/dayclose'); };
  }
  function renderMovements(ds, s) {
    var rows = [];
    if (s.cashSales) rows.push(['Cash sales (' + s.cashBillsCount + ' bills)', s.cashSales, 'in', 'auto']);
    if (s.walletSales) rows.push(['Wallet / bank sales', s.walletSales, 'in', 'auto']);
    if (s.udhaarGiven) rows.push(['Udhaar diya (bills)', s.udhaarGiven, 'udhaar', 'auto']);
    if (s.wasooliCash) rows.push(['Wasooli — cash', s.wasooliCash, 'in', 'auto']);
    if (s.wasooliTotal - s.wasooliCash) rows.push(['Wasooli — wallet/bank', s.wasooliTotal - s.wasooliCash, 'in', 'auto']);
    if (s.cashRefunds) rows.push(['Wapsi (cash refunds)', -s.cashRefunds, 'out', 'auto']);
    if (s.supplierPaidCash) rows.push(['Supplier payment — cash', -s.supplierPaidCash, 'out', 'auto']);
    SP.store.DB.cash_entries.filter(function (e) { return e.date === ds; }).forEach(function (e) {
      rows.push([cashLabel(e) + (e.note ? ' — ' + e.note : ''), e.direction === 'in' ? e.amount : -e.amount, e.direction, 'manual']);
    });
    if (!rows.length) return '<p class="muted">Aaj koi movement nahi.</p>';
    return rows.map(function (r) {
      return '<div class="row"><div>' + SP.store.esc(r[0]) + ' <span class="chip">' + r[3] + '</span></div><b class="' + (r[2] === 'in' ? 'paid' : (r[2] === 'udhaar' ? 'owed' : 'overdue')) + '">' + (r[1] >= 0 ? '+' : '−') + SP.store.fmtRs(Math.abs(r[1])) + '</b></div>';
    }).join('');
  }
  function cashLabel(e) {
    return { kharcha_kiraya: SP.i18n.t('kharcha_kiraya'), kharcha_bijli: SP.i18n.t('kharcha_bijli'), kharcha_transport: SP.i18n.t('kharcha_transport'), kharcha_chai: SP.i18n.t('kharcha_chai'), kharcha_doosra: SP.i18n.t('kharcha_doosra'), ghar_le_gaya: SP.i18n.t('ghar_le_gaya'), bank_jama: SP.i18n.t('bank_jama'), extra_cash_in: SP.i18n.t('extra_cash_in') }[e.category] || e.category;
  }
  function manualEntry(kind) {
    var cats = kind === 'kharcha'
      ? [['kharcha_kiraya', 'kharcha_kiraya'], ['kharcha_bijli', 'kharcha_bijli'], ['kharcha_transport', 'kharcha_transport'], ['kharcha_chai', 'kharcha_chai'], ['kharcha_doosra', 'kharcha_doosra']]
      : (kind === 'in' ? [['extra_cash_in', 'extra_cash_in']] : [['ghar_le_gaya', 'ghar_le_gaya'], ['bank_jama', 'bank_jama']]);
    SP.ui.openModal('<h3>' + (kind === 'kharcha' ? SP.i18n.t('kharcha') : (kind === 'in' ? SP.i18n.t('cash_in') : SP.i18n.t('cash_out'))) + '</h3>' +
      SP.ui.field('Category', '<select id="ce-cat">' + cats.map(function (c) { return '<option value="' + c[0] + '">' + SP.i18n.t(c[1]) + '</option>'; }).join('') + '</select>') +
      SP.ui.field(SP.i18n.t('amount'), '<input id="ce-amount" type="number" min="1" step="1" inputmode="numeric">') +
      SP.ui.field(SP.i18n.t('note_optional'), '<input id="ce-note" type="text">') +
      '<div class="row-btns"><button class="btn primary" id="ce-save">' + SP.i18n.t('save') + '</button><button class="btn" id="ce-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('ce-cancel').onclick = SP.ui.closeModal;
    document.getElementById('ce-save').onclick = function () {
      var amount = Math.floor(Number(document.getElementById('ce-amount').value) || 0);
      if (amount <= 0) { SP.ui.toast('Raqam zaroori hai'); return; }
      SP.store.DB.cash_entries.push({
        id: SP.store.uid(), direction: kind === 'in' ? 'in' : 'out',
        category: document.getElementById('ce-cat').value, amount: amount, method: 'cash',
        note: document.getElementById('ce-note').value.trim(), date: viewDate || SP.store.todayStr(), created_at: new Date().toISOString()
      });
      SP.store.save('cash_entries');
      SP.ui.closeModal();
      SP.app.go('#/cashbook' + (viewDate ? '/' + viewDate : ''));
    };
  }
  // ---- day close ----
  function renderDayClose(el) {
    var ds = SP.store.todayStr();
    var s = SP.store.daySummary(ds);
    var opening = SP.store.openingFloat(ds);
    var expected = SP.store.expectedCash(ds);
    var held = SP.store.heldBills();
    var existing = SP.store.DB.day_closes.find(function (c) { return c.date === ds; });
    var html = '<h2>' + SP.i18n.t('day_close') + ' — ' + SP.store.fmtDateShort(ds) + '</h2>';
    if (existing) html += '<p class="warn">Ye din pehle se band hai (re-close se nayi record banegi, purani nahi badlegi).</p>';
    html += '<div class="card summary">' +
      '<div class="srow"><span>Bills</span><b>' + s.billsCount + '</b></div>' +
      '<div class="srow"><span>Sales total</span><b>' + SP.store.fmtRs(s.salesTotal) + '</b></div>' +
      '<div class="srow"><span>Cash sales</span><b>' + SP.store.fmtRs(s.cashSales) + '</b></div>' +
      '<div class="srow"><span>Wallet / bank sales</span><b>' + SP.store.fmtRs(s.walletSales) + '</b></div>' +
      '<div class="srow"><span>Udhaar diya</span><b>' + SP.store.fmtRs(s.udhaarGiven) + '</b></div>' +
      '<div class="srow"><span>Wasooli</span><b>' + SP.store.fmtRs(s.wasooliTotal) + '</b></div>' +
      '<div class="srow"><span>Kharcha</span><b>' + SP.store.fmtRs(s.kharchaTotal) + '</b></div>' +
      '<div class="srow"><span>Supplier paid (cash)</span><b>' + SP.store.fmtRs(s.supplierPaidCash) + '</b></div>' +
      '<div class="srow"><span>Opening float</span><b>' + SP.store.fmtRs(opening) + '</b></div>' +
      '<div class="srow total"><span>' + SP.i18n.t('expected') + '</span><b id="dc-expected">' + SP.store.fmtRs(expected) + '</b></div>' +
      '<p class="muted small">Expected = Opening + Cash sales + Cash wasooli + Extra cash in − Cash refunds − Kharcha − Supplier cash − Ghar / Bank</p></div>';
    if (held.length) {
      html += '<div class="warn">Hold kiye hue bill band karne se pehle mukammal ya khatam karein: ' + held.map(function (h) { return 'Hold #' + h.hold_id.slice(-4); }).join(', ') + '</div>';
    }
    html += '<h3>' + SP.i18n.t('count_drawer') + '</h3><div class="denoms">' +
      DENOMS.map(function (d) {
        return '<label class="denom"><span>Rs ' + d.toLocaleString('en-US') + ' ×</span><input type="number" min="0" step="1" inputmode="numeric" data-denom="' + d + '" value="0"></label>';
      }).join('') +
      '<label class="denom"><span>Coins (Rs)</span><input type="number" min="0" step="1" inputmode="numeric" data-denom="coins" value="0"></label></div>';
    html += '<div class="cards3"><div class="card"><span>' + SP.i18n.t('counted') + '</span><b id="dc-counted">Rs 0</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('expected') + '</span><b>' + SP.store.fmtRs(expected) + '</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('difference') + '</span><b id="dc-diff">Rs 0</b></div></div>';
    html += '<div id="dc-checklist"></div>';
    html += '<label class="field"><span>Note (optional)</span><input id="dc-note" type="text"></label>';
    html += '<button class="btn primary big full" id="dc-confirm"' + (held.length ? ' disabled' : '') + '>' + SP.i18n.t('confirm_close') + '</button>';
    html += '<h3>Pichle din band</h3><div class="list">' + SP.store.DB.day_closes.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 7).map(function (c) {
      return '<div class="row"><div><b>' + SP.store.fmtDateShort(c.date) + '</b><br><span class="muted">Expected ' + SP.store.fmtRs(c.expected_cash) + ' · Counted ' + SP.store.fmtRs(c.counted_cash) + '</span></div><b class="' + (c.difference === 0 ? 'paid' : 'overdue') + '">' + (c.difference === 0 ? SP.i18n.t('barabar') + ' ✓' : (c.difference < 0 ? SP.store.fmtRs(c.difference) + ' ' + SP.i18n.t('short') : '+' + SP.store.fmtRs(c.difference) + ' ' + SP.i18n.t('over'))) + '</b></div>';
    }).join('') + '</div>';
    el.innerHTML = html;
    var update = function () {
      var counted = 0, denoms = {};
      el.querySelectorAll('[data-denom]').forEach(function (inp) {
        var k = inp.getAttribute('data-denom');
        var n = Math.floor(Number(inp.value) || 0);
        denoms[k] = n;
        counted += k === 'coins' ? n : n * Number(k);
      });
      document.getElementById('dc-counted').textContent = SP.store.fmtRs(counted);
      var diff = counted - expected;
      var diffEl = document.getElementById('dc-diff');
      diffEl.textContent = (diff === 0 ? SP.i18n.t('barabar') + ' ✓' : (diff < 0 ? SP.store.fmtRs(diff) + ' ' + SP.i18n.t('short') : '+' + SP.store.fmtRs(diff) + ' ' + SP.i18n.t('over')));
      diffEl.parentElement.className = 'card ' + (diff === 0 ? 'ok' : 'warn-card');
      var cl = document.getElementById('dc-checklist');
      if (diff !== 0) {
        var items = [
          ['Wallet payment cash likh diya?', '#/cashbook'],
          ['Udhaar sale cash likh di?', '#/khata'],
          ['Koi kharcha bhool gaye?', '#/cashbook'],
          ['Ghalat change diya?', '#/bills'],
          ['Koi bill do dafa?', '#/bills'],
          ['Ghar ka paisa bina note ke?', '#/cashbook']
        ];
        cl.innerHTML = '<h3>Farq hai — pehle check karein:</h3>' + items.map(function (it) {
          return '<div class="row"><div>' + it[0] + '</div><button class="btn small" data-fix="' + it[1] + '">Dekhein</button></div>';
        }).join('');
        cl.querySelectorAll('[data-fix]').forEach(function (b) { b.onclick = function () { location.hash = b.getAttribute('data-fix'); }; });
      } else cl.innerHTML = '';
      return { counted: counted, denoms: denoms, diff: diff };
    };
    el.querySelectorAll('[data-denom]').forEach(function (inp) { inp.addEventListener('input', update); });
    update();
    document.getElementById('dc-confirm').onclick = function () {
      var r = update();
      var rec = {
        id: SP.store.uid(), date: ds, opening_float: opening, expected_cash: expected, counted_cash: r.counted,
        difference: r.diff, denominations: r.denoms, sales_total: s.salesTotal, cash_sales: s.cashSales,
        wallet_sales: s.walletSales, udhaar_given: s.udhaarGiven, wasooli_total: s.wasooliTotal,
        kharcha_total: s.kharchaTotal, supplier_paid_cash: s.supplierPaidCash,
        note: document.getElementById('dc-note').value.trim(), closed_at: new Date().toISOString(),
        supersedes_id: existing ? existing.id : null
      };
      SP.store.DB.day_closes.push(rec);
      SP.store.save('day_closes');
      SP.ui.toast(SP.i18n.t('close_done'));
      // Mandatory backup prompt (§10): returns at next close if skipped.
      SP.backup.dayClosePrompt();
      SP.app.go('#/cashbook');
    };
  }
  window.SP = window.SP || {};
  SP.cashbook = { render: render, renderDayClose: renderDayClose, cashLabel: cashLabel };
})();
