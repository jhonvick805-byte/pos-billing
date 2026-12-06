/* khata.js — customer udhaar ledger, supplier khata, Lena Dena.
   Balances derived (SUM), entries append-only; corrections are new entries. */
(function () {
  var tab = 'customers'; // customers | suppliers | lenadena
  var sortMode = 'oldest';

  function render(el, params) {
    if (params && params.tab) tab = params.tab;
    if (!SP.store.isKhataUnlocked()) { renderPinGate(el); return; }
    var t = SP.templates.current();
    var html = '<h2>' + SP.i18n.t('khata_title') + ' <span class="muted small">· ' + SP.store.esc(SP.templates.templateName(t)) + ' — khata: ' + SP.store.esc(t.khata_importance || '') + '</span></h2>';
    html += '<div class="cards3">' +
      '<div class="card"><span>' + SP.i18n.t('milna_hai') + '</span><b>' + SP.store.fmtRs(SP.store.milnaHai()) + '</b><small>' + SP.store.milnaCount() + ' customers</small></div>' +
      '<div class="card"><span>' + SP.i18n.t('dena_hai') + '</span><b>' + SP.store.fmtRs(SP.store.denaHai()) + '</b><small>' + SP.store.denaCount() + ' suppliers</small></div>' +
      '<div class="card"><span>' + SP.i18n.t('aaj_wasooli') + '</span><b>' + SP.store.fmtRs(SP.store.daySummary(SP.store.todayStr()).wasooliTotal) + '</b><small>' + SP.i18n.t('today') + '</small></div></div>';
    html += '<div class="seg">' +
      '<button class="seg-btn' + (tab === 'customers' ? ' active' : '') + '" data-tab="customers">' + SP.i18n.t('customers_tab') + '</button>' +
      '<button class="seg-btn' + (tab === 'suppliers' ? ' active' : '') + '" data-tab="suppliers">' + SP.i18n.t('suppliers_tab') + '</button>' +
      '<button class="seg-btn' + (tab === 'lenadena' ? ' active' : '') + '" data-tab="lenadena">' + SP.i18n.t('lena_dena_tab') + '</button></div>';
    if (tab === 'lenadena') { html += renderLenaDena(); }
    else {
      html += '<div class="khata-tools"><input id="khata-search" type="text" placeholder="Naam ya phone se dhoondein…">' +
        '<button class="btn small" id="khata-sort">' + (sortMode === 'oldest' ? SP.i18n.t('sort_oldest') : SP.i18n.t('sort_biggest')) + '</button>' +
        '<button class="btn small primary" id="khata-new">+ ' + (tab === 'customers' ? 'Naya customer' : 'Naya supplier') + '</button></div>';
      html += '<div id="reminder-strip"></div><div class="list" id="khata-list"></div>';
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-tab'); SP.app.go('#/khata'); }; });
    if (tab === 'lenadena') return;
    var draw = function (q) {
      document.getElementById('khata-list').innerHTML = renderList(tab, q || '');
      bindListRows();
    };
    document.getElementById('khata-search').addEventListener('input', function (e) { draw(e.target.value); });
    document.getElementById('khata-sort').onclick = function () { sortMode = sortMode === 'oldest' ? 'biggest' : 'oldest'; SP.app.go('#/khata'); };
    document.getElementById('khata-new').onclick = function () { newParty(tab === 'suppliers' ? 'supplier' : 'customer'); };
    document.getElementById('reminder-strip').innerHTML = renderReminderStrip();
    draw('');
  }
  function renderPinGate(el) {
    el.innerHTML = '<h2>' + SP.i18n.t('khata_title') + '</h2><div class="card"><p>' + SP.i18n.t('enter_pin') + '</p>' +
      '<input id="pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••">' +
      '<p class="error" id="pin-error"></p>' +
      '<button class="btn primary" id="pin-ok">OK</button></div>';
    var inp = document.getElementById('pin-input');
    inp.focus();
    var check = function () {
      // Clear a stale "Ghalat PIN" from a previous wrong attempt first —
      // otherwise it stays visible even after the correct PIN (R2: the
      // tester read the stuck gate + stale error as "1234 rejected").
      document.getElementById('pin-error').textContent = '';
      SP.store.checkPin(inp.value).then(function (ok) {
        // Re-render THIS page, not go('#/khata'): on a detail gate
        // (#/khata/<id>) navigating to the list would drop the detail view.
        // (go() now also re-renders on same-hash, but route() is the
        // direct statement of intent here.)
        if (ok) SP.app.route();
        else document.getElementById('pin-error').textContent = SP.i18n.t('wrong_pin');
      });
    };
    document.getElementById('pin-ok').onclick = check;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') check(); });
  }
  function renderList(kind, q) {
    // Tab names are plural ('customers'/'suppliers'); party kinds are
    // singular ('customer'/'supplier'). Comparing them raw matched NOTHING,
    // so both lists were always empty and always showed the supplier
    // empty-state — even with a Rs 650 customer balance (R2 live test).
    if (kind === 'customers') kind = 'customer';
    if (kind === 'suppliers') kind = 'supplier';
    q = (q || '').trim().toLowerCase();
    var parties = SP.store.DB.khata_parties.filter(function (p) { return p.kind === kind; });
    var rows = parties.map(function (p) {
      return { p: p, bal: SP.store.partyBalance(p.id), age: SP.store.partyAgeDays(p.id) };
    }).filter(function (r) {
      if (kind === 'customer' && r.bal <= 0) return false; // zero-balance customers stay out of Udhaar baaki list
      if (!q) return true;
      return r.p.name.toLowerCase().indexOf(q) >= 0 || (r.p.phone || '').indexOf(q) >= 0;
    });
    rows.sort(function (a, b) { return sortMode === 'oldest' ? b.age - a.age : b.bal - a.bal; });
    if (!rows.length) return '<p class="muted">' + (kind === 'customer' ? SP.i18n.t('no_khata') : 'Koi supplier baaki nahi.') + '</p>';
    return rows.map(function (r) {
      var bucket = SP.store.agingBucket(r.age);
      return '<div class="row khata-row" data-party="' + r.p.id + '"><div><b>' + SP.store.esc(r.p.name) + '</b><br>' +
        '<span class="muted">' + SP.store.fmtRs(Math.abs(r.bal)) + ' · ' + r.age + ' ' + SP.i18n.t('age_days') + '</span> ' +
        '<span class="chip bucket">' + bucket + '</span></div>' +
        '<b class="bal ' + (r.bal > 0 ? 'owed' : 'advance') + '">' + SP.store.fmtRs(r.bal) + '</b></div>';
    }).join('');
  }
  function bindListRows() {
    document.querySelectorAll('[data-party]').forEach(function (row) {
      row.onclick = function () { SP.app.go('#/khata/' + row.getAttribute('data-party')); };
    });
  }
  function renderReminderStrip() {
    var due = SP.reminders.dueToday();
    if (!due.length) return '';
    return '<div class="strip" onclick="location.hash=\'#/reminders\'">' + SP.i18n.t('reminder_strip') + ': <b>' + due.length + '</b> customers — tap karein</div>';
  }
  function renderLenaDena() {
    var custs = SP.store.DB.khata_parties.filter(function (p) { return p.kind === 'customer' && SP.store.partyBalance(p.id) > 0; });
    var sups = SP.store.DB.khata_parties.filter(function (p) { return p.kind === 'supplier' && SP.store.partyBalance(p.id) > 0; });
    var milna = SP.store.milnaHai(), dena = SP.store.denaHai();
    var html = '<div class="cards3"><div class="card"><span>' + SP.i18n.t('milna') + '</span><b>' + SP.store.fmtRs(milna) + '</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('dena') + '</span><b>' + SP.store.fmtRs(dena) + '</b></div>' +
      '<div class="card"><span>' + SP.i18n.t('net') + '</span><b>' + SP.store.fmtRs(milna - dena) + '</b><small>' + SP.i18n.t('milna') + ' − ' + SP.i18n.t('dena') + ' = ' + SP.i18n.t('net') + '</small></div></div>';
    html += '<h3>' + SP.i18n.t('milna_hai') + '</h3><div class="list">' + (custs.map(function (p) {
      return '<div class="row" data-party="' + p.id + '"><div><b>' + SP.store.esc(p.name) + '</b></div><b>' + SP.store.fmtRs(SP.store.partyBalance(p.id)) + '</b></div>';
    }).join('') || '<p class="muted">Koi nahi.</p>') + '</div>';
    html += '<h3>' + SP.i18n.t('dena_hai') + '</h3><div class="list">' + (sups.map(function (p) {
      return '<div class="row" data-party="' + p.id + '"><div><b>' + SP.store.esc(p.name) + '</b></div><b>' + SP.store.fmtRs(SP.store.partyBalance(p.id)) + '</b></div>';
    }).join('') || '<p class="muted">Koi nahi.</p>') + '</div>';
    return html;
  }
  function newParty(kind) {
    if (kind === 'customer') {
      var cap = SP.store.capCheck('khataCustomer');
      if (!cap.allowed) { SP.ui.upgradePrompt({ body: 'Muft plan mein 50 khata customers ki limit poori ho gayi. Pro lein — Rs 499/mahina, unlimited khata.' }); return; }
    } else {
      var scap = SP.store.capCheck('supplier');
      if (!scap.allowed) { SP.ui.upgradePrompt({ body: 'Muft plan mein 20 suppliers ki limit poori ho gayi. Pro lein — Rs 499/mahina, unlimited khata.' }); return; }
    }
    SP.customers.quickAdd(function (c) {
      SP.customers.ensureKhataParty(c.id, kind);
      SP.app.go('#/khata/' + c.id);
    });
  }
  // ---- party detail ----
  function renderDetail(el, partyId) {
    if (!SP.store.isKhataUnlocked()) { renderPinGate(el); return; }
    var p = SP.store.DB.khata_parties.find(function (x) { return x.id === partyId; });
    if (!p) { el.innerHTML = '<p class="muted">Party nahi mili.</p>'; return; }
    var bal = SP.store.partyBalance(p.id);
    var age = SP.store.partyAgeDays(p.id);
    var isSupplier = p.kind === 'supplier';
    var state = bal === 0 ? SP.i18n.t('hisab_barabar') : (bal < 0 ? SP.i18n.t('advance_jama') : (age >= 31 ? 'Zyada din se' : SP.i18n.t('udhaar_baaki')));
    var stateCls = bal === 0 ? 'clear' : (bal < 0 ? 'advance' : (age >= 31 ? 'overdue' : 'owed'));
    var entries = SP.store.partyEntries(p.id);
    var running = Number(p.opening_balance) || 0;
    var rows = entries.map(function (e) {
      running += SP.store.signedAmount(e);
      var correctedBy = SP.store.DB.khata_entries.some(function (x) { return x.corrects_entry_id === e.id; });
      var bill = e.bill_id ? SP.store.DB.bills.find(function (b) { return b.id === e.bill_id; }) : null;
      return '<div class="row entry' + (correctedBy ? ' struck' : '') + '"><div><b>' + kindLabel(e.kind) + '</b> ' + (correctedBy ? '<span class="chip">' + SP.i18n.t('corrected') + '</span>' : '') +
        '<br><span class="muted">' + SP.store.fmtDateShort(e.date) + (e.note ? ' · ' + SP.store.esc(e.note) : '') + '</span>' +
        (bill ? '<br><a href="#/bill/' + bill.bill_no + '">' + bill.bill_no + '</a>' : '') + '</div>' +
        '<div class="entry-right"><b class="' + (SP.store.signedAmount(e) >= 0 ? 'owed' : 'paid') + '">' + (SP.store.signedAmount(e) >= 0 ? '+' : '−') + SP.store.fmtRs(Math.abs(SP.store.signedAmount(e))) + '</b><br><span class="muted">' + SP.i18n.t('running_balance') + ': ' + SP.store.fmtRs(running) + '</span>' +
        '<br><button class="btn small" data-correct="' + e.id + '">Theek karein</button></div></div>';
    }).join('');
    var html = '<button class="btn small" id="back-khata">← ' + SP.i18n.t('back') + '</button>' +
      '<h2>' + SP.store.esc(p.name) + '</h2><p class="muted">' + SP.store.esc(p.phone || '') + (p.note ? ' · ' + SP.store.esc(p.note) : '') + '</p>' +
      '<div class="balance-big ' + stateCls + '">' + SP.store.fmtRs(bal) + '<span>' + state + (bal > 0 && age > 0 ? ' · ' + age + ' ' + SP.i18n.t('age_days') : '') + '</span></div>' +
      (p.credit_limit ? '<p>Limit: ' + SP.store.fmtRs(p.credit_limit) + (bal > p.credit_limit ? ' — <b class="overdue">Limit cross ho gayi (warning — sale nahi rukti)</b>' : '') + '</p>' : '') +
      '<div class="row-btns">' +
      (isSupplier
        ? '<button class="btn primary" id="e-maal">+ ' + SP.i18n.t('maal_aaya') + '</button><button class="btn" id="e-pay">' + SP.i18n.t('payment_diya') + '</button>'
        : '<button class="btn primary" id="e-udhaar">' + SP.i18n.t('udhaar_diya') + '</button><button class="btn" id="e-wasooli">' + SP.i18n.t('wasooli') + '</button>') +
      '<button class="btn" id="e-remind">' + SP.i18n.t('reminder') + '</button>' +
      '<button class="btn" id="e-statement">' + SP.i18n.t('khata_bhejein') + '</button></div>' +
      '<div class="row-btns"><button class="btn small" id="e-monthclose">' + SP.i18n.t('mahina_band') + ' (Pro)</button>' +
      '<button class="btn small" id="e-limit">Credit limit (Pro)</button></div>' +
      '<h3>Entries</h3><div class="list">' + (rows || '<p class="muted">Koi entry nahi.</p>') + '</div>';
    el.innerHTML = html;
    document.getElementById('back-khata').onclick = function () { SP.app.go('#/khata'); };
    var openEntry = function (kind) { entryForm(p, kind); };
    var b1 = document.getElementById('e-udhaar'); if (b1) b1.onclick = function () { openEntry('udhaar_diya'); };
    var b2 = document.getElementById('e-wasooli'); if (b2) b2.onclick = function () { openEntry('wasooli'); };
    var b3 = document.getElementById('e-maal'); if (b3) b3.onclick = function () { openEntry('maal_aaya'); };
    var b4 = document.getElementById('e-pay'); if (b4) b4.onclick = function () { openEntry('payment_diya'); };
    document.getElementById('e-remind').onclick = function () { SP.reminders.sendFor(p.id); };
    document.getElementById('e-statement').onclick = function () { statement(p); };
    document.getElementById('e-monthclose').onclick = function () { SP.ui.proFeaturePrompt('Month-close marker'); };
    document.getElementById('e-limit').onclick = function () {
      if (SP.store.plan() === 'free') { SP.ui.proFeaturePrompt('Credit-limit warning'); return; }
      SP.ui.openModal('<h3>Credit limit</h3>' + SP.ui.field('Limit (Rs)', '<input id="cl-val" type="number" min="0" step="1" value="' + (p.credit_limit || '') + '">') +
        '<div class="row-btns"><button class="btn primary" id="cl-save">' + SP.i18n.t('save') + '</button><button class="btn" id="cl-cancel">' + SP.i18n.t('cancel') + '</button></div>');
      document.getElementById('cl-cancel').onclick = SP.ui.closeModal;
      document.getElementById('cl-save').onclick = function () {
        p.credit_limit = Math.floor(Number(document.getElementById('cl-val').value) || 0) || null;
        p.updated_at = new Date().toISOString();
        SP.store.save('khata_parties');
        SP.ui.closeModal(); SP.app.go('#/khata/' + p.id);
      };
    };
    el.querySelectorAll('[data-correct]').forEach(function (b) {
      b.onclick = function () { correctionForm(p, b.getAttribute('data-correct')); };
    });
  }
  function kindLabel(kind) {
    return { udhaar_diya: SP.i18n.t('udhaar_diya'), bill_udhaar: 'Bill Udhaar', wasooli: SP.i18n.t('wasooli'), maal_aaya: SP.i18n.t('maal_aaya'), payment_diya: SP.i18n.t('payment_diya'), wapsi: SP.i18n.t('wapsi'), correction: 'Correction' }[kind] || kind;
  }
  function entryForm(p, kind) {
    var isSupplier = p.kind === 'supplier';
    var title = kindLabel(kind);
    var needsMethod = kind === 'wasooli' || kind === 'payment_diya';
    SP.ui.openModal('<h3>' + title + ' — ' + SP.store.esc(p.name) + '</h3>' +
      SP.ui.field(SP.i18n.t('amount'), '<input id="ef-amount" type="number" min="1" step="1" inputmode="numeric">') +
      (needsMethod ? SP.ui.field(SP.i18n.t('method'), '<select id="ef-method"><option value="cash">Cash</option><option value="jazzcash">JazzCash</option><option value="easypaisa">EasyPaisa</option><option value="bank">Bank</option></select>') : '') +
      SP.ui.field(SP.i18n.t('date'), '<input id="ef-date" type="date" value="' + SP.store.todayStr() + '">', 'Back-date max 1 din pehle tak.') +
      SP.ui.field(SP.i18n.t('note_optional'), '<input id="ef-note" type="text">') +
      '<div class="row-btns"><button class="btn primary" id="ef-save">' + SP.i18n.t('save') + '</button><button class="btn" id="ef-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('ef-cancel').onclick = SP.ui.closeModal;
    document.getElementById('ef-save').onclick = function () {
      var amount = Math.floor(Number(document.getElementById('ef-amount').value) || 0);
      if (amount <= 0) { SP.ui.toast('Raqam zaroori hai'); return; }
      var date = document.getElementById('ef-date').value || SP.store.todayStr();
      if (SP.store.daysBetween(date, SP.store.todayStr()) > 1 || SP.store.daysBetween(date, SP.store.todayStr()) < 0) {
        SP.ui.toast('Tareekh aaj ya kal ki ho sakti hai (max 1 din pehle)'); return;
      }
      var entry = {
        id: SP.store.uid(), party_id: p.id, kind: kind, amount: amount,
        method: needsMethod ? document.getElementById('ef-method').value : null,
        bill_id: null, corrects_entry_id: null, note: document.getElementById('ef-note').value.trim(),
        date: date, created_at: new Date().toISOString()
      };
      SP.store.DB.khata_entries.push(entry);
      SP.store.save('khata_entries');
      SP.ui.closeModal();
      var bal = SP.store.partyBalance(p.id);
      if (kind === 'wasooli') {
        SP.ui.openModal('<h3>' + SP.i18n.t('wasooli') + ' save ho gayi</h3><p>Baaki: <b>' + SP.store.fmtRs(bal) + '</b></p>' +
          '<div class="row-btns"><button class="btn primary" id="th-wa">' + SP.i18n.t('thanks_after_wasooli') + '</button><button class="btn" id="th-ok">OK</button></div>');
        document.getElementById('th-ok').onclick = function () { SP.ui.closeModal(); SP.app.go('#/khata/' + p.id); };
        document.getElementById('th-wa').onclick = function () { SP.ui.closeModal(); SP.reminders.sendThankYou(p.id, amount, bal); SP.app.go('#/khata/' + p.id); };
      } else {
        SP.app.go('#/khata/' + p.id);
      }
    };
  }
  function correctionForm(p, entryId) {
    var orig = SP.store.DB.khata_entries.find(function (e) { return e.id === entryId; });
    if (!orig) return;
    SP.ui.openModal('<h3>Ghalat entry theek karein</h3><p class="muted">Asli entry khatam nahi hogi — us par "Corrected" lag jayega aur aik nayi entry banegi.</p>' +
      '<p>' + kindLabel(orig.kind) + ': <b>' + SP.store.fmtRs(orig.amount) + '</b> · ' + SP.store.fmtDateShort(orig.date) + '</p>' +
      SP.ui.field('Theek raqam (Rs)', '<input id="cf-amount" type="number" min="0" step="1" inputmode="numeric" value="' + orig.amount + '">', '0 likhne se poori entry wapas ho jayegi.') +
      '<div class="row-btns"><button class="btn primary" id="cf-save">' + SP.i18n.t('save') + '</button><button class="btn" id="cf-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('cf-cancel').onclick = SP.ui.closeModal;
    document.getElementById('cf-save').onclick = function () {
      var correct = Math.floor(Number(document.getElementById('cf-amount').value) || 0);
      // One correction entry carrying (correct - original) as a signed value.
      var signedOrig = SP.store.signedAmount(orig);
      var sign = signedOrig >= 0 ? 1 : -1;
      var signedCorrect = sign * correct;
      var corrAmount = Math.abs(signedCorrect - signedOrig);
      if (corrAmount === 0) { SP.ui.closeModal(); return; }
      SP.store.DB.khata_entries.push({
        id: SP.store.uid(), party_id: p.id, kind: 'correction',
        amount: corrAmount, method: null, bill_id: null, corrects_entry_id: orig.id,
        note: SP.i18n.t('correction_note') + ' (' + kindLabel(orig.kind) + ' ' + SP.store.fmtRs(orig.amount) + ' → ' + SP.store.fmtRs(correct) + ')',
        date: SP.store.todayStr(), created_at: new Date().toISOString()
      });
      // correction sign: signedAmount() multiplies by +1 for 'correction', so
      // store the direction in the amount by flipping via a second field is
      // not possible — instead store corrAmount with sign encoded: if the
      // correction must be negative, push amount as negative number.
      var last = SP.store.DB.khata_entries[SP.store.DB.khata_entries.length - 1];
      if ((signedCorrect - signedOrig) < 0) last.amount = -corrAmount;
      SP.store.save('khata_entries');
      SP.ui.closeModal();
      SP.app.go('#/khata/' + p.id);
    };
  }
  function statement(p) {
    var bal = SP.store.partyBalance(p.id);
    var entries = SP.store.partyEntries(p.id).slice(-10);
    var lines = entries.map(function (e) {
      return SP.store.fmtDateShort(e.date) + ' — ' + kindLabel(e.kind) + ': ' + (SP.store.signedAmount(e) >= 0 ? '+' : '−') + SP.store.fmtRs(Math.abs(SP.store.signedAmount(e)));
    }).join('\n');
    var shop = SP.store.settings().shop_name;
    var text = shop + ' — Khata\n' + p.name + '\nBaaki: ' + SP.store.fmtRs(bal) + '\n\n' + lines + '\n\nShukriya!';
    var phone = (p.phone || '').replace(/\D/g, '');
    if (!phone) { SP.ui.toast('Is customer ka phone number nahi hai'); return; }
    window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(text), '_blank');
  }
  window.SP = window.SP || {};
  SP.khata = { render: render, renderDetail: renderDetail, kindLabel: kindLabel, setTab: function (t) { tab = t; } };
})();
