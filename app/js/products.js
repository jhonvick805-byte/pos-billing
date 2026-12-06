/* products.js — product/service CRUD + inline quick-add helper. */
(function () {
  function render(el) {
    var list = SP.store.DB.products.filter(function (p) { return !p.archived; });
    var html = '<h2>' + SP.i18n.t('products_title') + '</h2>' +
      '<div class="search-wrap"><input id="prod-search" type="text" placeholder="' + SP.i18n.t('search_placeholder') + '"></div>' +
      '<button class="btn primary" id="prod-add">' + SP.i18n.t('add_product') + '</button>' +
      '<div class="list" id="prod-list"></div>' +
      '<p class="muted small">Delete sirf us item ki hoti hai jo kabhi bill nahi hua — warna archive hoti hai.</p>';
    el.innerHTML = html;
    var draw = function (q) {
      q = (q || '').trim().toLowerCase();
      var rows = list.filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) >= 0 || (p.barcode || '').toLowerCase().indexOf(q) >= 0; });
      document.getElementById('prod-list').innerHTML = rows.map(function (p) {
        var billed = SP.store.DB.bill_lines.some(function (l) { return l.product_id === p.id; });
        return '<div class="row"><div><b>' + SP.store.esc(p.name) + '</b><br><span class="muted">' + SP.store.fmtRs(p.price) + ' · ' + SP.store.esc(p.unit || 'pc') + ' · ' + SP.store.esc(p.kind || 'product') + (p.barcode ? ' · ' + SP.store.esc(p.barcode) : '') + (p.on_hand !== null && p.on_hand !== undefined ? ' · Stock: ' + p.on_hand : '') + '</span></div>' +
          '<div class="row-btns"><button class="btn small" data-edit="' + p.id + '">Edit</button>' +
          '<button class="btn small" data-del="' + p.id + '" data-billed="' + (billed ? '1' : '0') + '">' + (billed ? 'Archive' : 'Delete') + '</button></div></div>';
      }).join('') || '<p class="muted">Koi product nahi.</p>';
      document.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { editForm(b.getAttribute('data-edit')); }; });
      document.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { removeProduct(b.getAttribute('data-del'), b.getAttribute('data-billed') === '1'); }; });
    };
    draw('');
    document.getElementById('prod-search').addEventListener('input', function (e) { draw(e.target.value); });
    document.getElementById('prod-add').onclick = function () { editForm(null); };
  }
  function editForm(id) {
    var p = id ? SP.store.DB.products.find(function (x) { return x.id === id; }) : null;
    if (id && !p) return;
    SP.ui.openModal('<h3>' + (p ? 'Edit product' : SP.i18n.t('add_product')) + '</h3>' +
      SP.ui.field(SP.i18n.t('item_name'), '<input id="pf-name" type="text" value="' + SP.store.esc(p ? p.name : '') + '">') +
      SP.ui.field(SP.i18n.t('price'), '<input id="pf-price" type="number" min="0" step="1" inputmode="numeric" value="' + (p ? p.price : '') + '">') +
      SP.ui.field('Unit', '<select id="pf-unit">' + ['pc', 'kg', 'litre', 'strip', 'box', 'service', 'Rs'].map(function (u) { return '<option' + (p && p.unit === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select>') +
      SP.ui.field('Kind', '<select id="pf-kind"><option value="product"' + (!p || p.kind === 'product' ? ' selected' : '') + '>Product</option><option value="service"' + (p && p.kind === 'service' ? ' selected' : '') + '>Service</option></select>') +
      SP.ui.field(SP.i18n.t('barcode_optional'), '<input id="pf-barcode" type="text" value="' + SP.store.esc(p ? (p.barcode || '') : '') + '">') +
      SP.ui.field('Stock (khali = track nahi)', '<input id="pf-stock" type="number" min="0" step="1" inputmode="numeric" value="' + (p && p.on_hand !== null && p.on_hand !== undefined ? p.on_hand : '') + '">') +
      '<div class="row-btns"><button class="btn primary" id="pf-save">' + SP.i18n.t('save') + '</button><button class="btn" id="pf-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('pf-cancel').onclick = SP.ui.closeModal;
    document.getElementById('pf-save').onclick = function () {
      var name = document.getElementById('pf-name').value.trim();
      var price = Math.floor(Number(document.getElementById('pf-price').value) || 0);
      if (!name || price <= 0) { SP.ui.toast('Naam aur price zaroori hai'); return; }
      var stockVal = document.getElementById('pf-stock').value;
      if (!p) {
        var cap = SP.store.capCheck('product');
        if (!cap.allowed) { SP.ui.closeModal(); SP.ui.upgradePrompt({ body: 'Products ki muft limit (100) poori ho gayi. Pro lein — Rs 499/mahina, 500 products.' }); return; }
        SP.store.DB.products.push({ id: SP.store.uid(), name: name, price: price, barcode: document.getElementById('pf-barcode').value.trim(), on_hand: stockVal === '' ? null : Math.floor(Number(stockVal)), unit: document.getElementById('pf-unit').value, variant: '', kind: document.getElementById('pf-kind').value, archived: false, created_at: new Date().toISOString() });
      } else {
        p.name = name; p.price = price; p.barcode = document.getElementById('pf-barcode').value.trim();
        p.unit = document.getElementById('pf-unit').value; p.kind = document.getElementById('pf-kind').value;
        p.on_hand = stockVal === '' ? null : Math.floor(Number(stockVal));
      }
      SP.store.save('products');
      SP.ui.closeModal();
      SP.app.go('#/products');
    };
  }
  function removeProduct(id, billed) {
    var p = SP.store.DB.products.find(function (x) { return x.id === id; });
    if (!p) return;
    if (billed) { p.archived = true; SP.store.save('products'); SP.ui.toast('Product archive kar diya'); }
    else { SP.store.DB.products = SP.store.DB.products.filter(function (x) { return x.id !== id; }); SP.store.save('products'); SP.ui.toast('Product delete kar diya'); }
    SP.app.go('#/products');
  }
  window.SP = window.SP || {};
  SP.products = { render: render };
})();
