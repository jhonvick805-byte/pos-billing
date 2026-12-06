/* customers.js — minimal customer records + khata party link.
   A cash customer and their later khata party row share ONE UUID
   (design §13 decision 5), so the link is the id itself. */
(function () {
  function findById(id) { return SP.store.DB.customers.find(function (c) { return c.id === id; }); }
  function findByPhone(phone) {
    phone = (phone || '').replace(/\D/g, '');
    if (!phone) return null;
    return SP.store.DB.customers.find(function (c) { return (c.phone || '').replace(/\D/g, '') === phone; }) || null;
  }
  function createCustomer(name, phone) {
    var c = { id: SP.store.uid(), name: name, phone: phone || '', created_at: new Date().toISOString() };
    SP.store.DB.customers.push(c);
    SP.store.save('customers');
    return c;
  }
  // Create the khata party row for a customer (same id) if it does not exist.
  function ensureKhataParty(customerId, kind) {
    kind = kind || 'customer';
    var p = SP.store.DB.khata_parties.find(function (x) { return x.id === customerId; });
    if (p) return p;
    var c = findById(customerId);
    p = { id: customerId, kind: kind, name: c ? c.name : 'Customer', phone: c ? (c.phone || '') : '', opening_balance: 0, credit_limit: null, note: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    SP.store.DB.khata_parties.push(p);
    SP.store.save('khata_parties');
    return p;
  }
  // Inline quick-add modal used from billing (returns via callback, 1 tap back).
  function quickAdd(cb) {
    SP.ui.openModal('<h3>' + SP.i18n.t('new_customer') + '</h3>' +
      SP.ui.field('Naam', '<input id="qc-name" type="text">') +
      SP.ui.field(SP.i18n.t('phone') + ' (optional)', '<input id="qc-phone" type="tel" inputmode="tel">', 'Bill WhatsApp par bhejne ke liye number use hoga.') +
      '<div class="row-btns"><button class="btn primary" id="qc-save">' + SP.i18n.t('save') + '</button><button class="btn" id="qc-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('qc-cancel').onclick = SP.ui.closeModal;
    document.getElementById('qc-save').onclick = function () {
      var name = document.getElementById('qc-name').value.trim();
      var phone = document.getElementById('qc-phone').value.trim();
      if (!name) { SP.ui.toast('Naam zaroori hai'); return; }
      var existing = phone ? findByPhone(phone) : null;
      var c = existing || createCustomer(name, phone);
      SP.ui.closeModal();
      if (cb) cb(c);
    };
  }
  window.SP = window.SP || {};
  SP.customers = { findById: findById, findByPhone: findByPhone, createCustomer: createCustomer, ensureKhataParty: ensureKhataParty, quickAdd: quickAdd };
})();
