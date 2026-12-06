/* print.js — receipt renderer: thermal 80mm (48 chars) / 58mm (32 chars)
   and A4 invoice. INTERNATIONAL STANDARD layout (Jhon 6 Dec ~16:29 PKT):
   fixed field order (design §5), all values from the saved bill record
   (never re-typed), header from the CURRENT business name + the BILL's
   own category (bills keep the category they were made under), khata
   balance line only on Udhaar bills, QR + both mandatory wordings.
   Urdu-script lines render as a canvas bitmap (design §13 decision 10);
   when canvas is unavailable the line falls back to text (flagged in QA).
   Print size (Thermal 80mm / A4) is a per-shop setting. */
(function () {
  var ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

  function billByNo(no) { return SP.store.DB.bills.find(function (b) { return b.bill_no === no; }); }
  function billTemplate(bill) { return SP.store.template(bill.template_id || SP.store.settings().template_id); }

  // ---- plain-text line model (single source of truth for QA + render) ----
  function wrap(text, width) {
    text = String(text || '');
    if (text.length <= width) return [text];
    var words = text.split(' '), lines = [], cur = '';
    words.forEach(function (w) {
      if ((cur + (cur ? ' ' : '') + w).length > width) {
        if (cur) lines.push(cur);
        while (w.length > width) { lines.push(w.slice(0, width)); w = w.slice(width); }
        cur = w;
      } else cur += (cur ? ' ' : '') + w;
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  function lr(left, right, width) { // left ... right, amount never truncated
    left = String(left || ''); right = String(right || '');
    if (left.length + right.length + 1 > width) {
      var lines = wrap(left, width - right.length - 1);
      var last = lines.pop();
      lines.push(last + ' ' + right);
      return lines;
    }
    return [left + ' '.repeat(width - left.length - right.length) + right];
  }
  function center(text, width) {
    text = String(text || '');
    if (text.length >= width) return wrap(text, width);
    var pad = Math.floor((width - text.length) / 2);
    return [' '.repeat(pad) + text];
  }
  function divider(width) { return ['-'.repeat(width)]; }

  // Build the thermal line model for a bill. Returns {lines, qrCode, bill}.
  // lines: [{text, cls}] cls: '' | 'center' | 'bold' | 'divider' | 'total' | 'token'
  function buildThermal(bill, width) {
    width = width || 48;
    var s = SP.store.settings();
    var t = billTemplate(bill);
    var lines = [];
    var push = function (arr, cls) { arr.forEach(function (x) { lines.push({ text: x, cls: cls || '' }); }); };
    // 1-2. Shop name (bold, centred) + category
    push(center(s.shop_name || 'Dukaan', width), 'bold center');
    push(center(SP.templates.templateName(t), width), 'center');
    // 3. Phone / address
    if (s.phone) push(center(s.phone, width), 'center');
    if (s.address) push(center(s.address, width), 'center');
    push(divider(width), 'divider');
    // 4. Bill no + date/time
    var dt = SP.store.fmtDate(bill.created_at);
    push(wrap(bill.bill_no + ' · ' + dt, width), 'center');
    // Customer line
    var cust = bill.customer_id ? SP.store.DB.customers.find(function (c) { return c.id === bill.customer_id; }) : null;
    if (cust) push(wrap('Customer: ' + cust.name + (cust.phone ? ' · ' + cust.phone : ''), width), '');
    push(divider(width), 'divider');
    // 5. Item lines
    SP.store.billLines(bill.id).forEach(function (l) {
      var name = l.name;
      push(wrap(name, width), '');
      var detail = '  ' + l.qty + ' ' + l.unit + ' x ' + SP.store.fmtRs(l.charged_price);
      push(lr(detail, SP.store.fmtRs(l.line_total), width), '');
      if (l.list_price !== l.charged_price) push(lr('  List: ' + SP.store.fmtRs(l.list_price), '', width), '');
    });
    push(divider(width), 'divider');
    // 6-7. Subtotal / discount / total
    push(lr('Subtotal', SP.store.fmtRs(bill.subtotal), width), '');
    if (bill.discount > 0) push(lr('Discount' + (bill.discount_type === 'pct' ? ' (%)' : ''), '−' + SP.store.fmtRs(bill.discount), width), '');
    lines.push({ text: 'TOTAL: ' + SP.store.fmtRs(bill.total), cls: 'total' });
    // 8. Tendered + change (cash only)
    if (bill.payment_method === 'cash' && bill.tendered !== null && bill.tendered !== undefined) {
      push(lr('Diye: ' + SP.store.fmtRs(bill.tendered), 'Baaki: ' + SP.store.fmtRs(bill.change_due || 0), width), '');
    }
    // 9. Payment method
    push(lr('Payment', paymentLabel(bill.payment_method), width), '');
    // 10. Template special lines
    var tf = bill.template_fields || {};
    if (tf.token_no) lines.push({ text: 'TOKEN ' + tf.token_no, cls: 'token' });
    if (tf.advance !== undefined && tf.advance !== '' && tf.advance !== null) {
      var adv = Number(tf.advance) || 0;
      if (adv > 0) push(lr('Advance: ' + SP.store.fmtRs(adv), 'Baaki: ' + SP.store.fmtRs(Math.max(0, bill.total - adv)), width), 'bold');
    }
    if (tf._advance_used) push(lr('Advance se kata', '−' + SP.store.fmtRs(tf._advance_used), width), '');
    if (tf.delivery_date) push(lr('Delivery', tf.delivery_date, width), '');
    if (tf.return_date) push(lr('Return date', tf.return_date, width), '');
    if (tf.est_return_date) push(lr('Est. return', tf.est_return_date, width), '');
    if (tf.device_model) push(wrap('Device: ' + tf.device_model + (tf.fault ? ' — ' + tf.fault : ''), width), '');
    if (tf.imei) push(lr('IMEI', tf.imei, width), '');
    if (tf.karigar) push(lr('Karigar', tf.karigar, width), '');
    if (tf.tip) push(lr('Tip', SP.store.fmtRs(tf.tip), width), '');
    if (tf.measurements) push(wrap('Naap slip par hai — order ' + bill.bill_no, width), '');
    if (tf.cake_order) {
      push(wrap('Cake: ' + (tf.cake_flavour || '') + ' ' + (tf.cake_weight_kg || '') + 'kg' + (tf.cake_message ? ' — "' + tf.cake_message + '"' : ''), width), '');
      if (tf.cake_date) push(lr('Cake date', tf.cake_date, width), '');
    }
    if (tf.order_type) push(lr('Order', tf.order_type + (tf.rider_name ? ' · ' + tf.rider_name : ''), width), '');
    if (tf.delivery_address) push(wrap('Address: ' + tf.delivery_address, width), '');
    if (tf.pieces) push(lr('Pieces', String(tf.pieces), width), '');
    if (tf.stain_note) push(wrap('Note: ' + tf.stain_note, width), '');
    // Generic fallback (design §5.1): every OTHER filled special field of
    // this bill's template/custom category prints as "Label: value".
    genericSpecialRows(bill, t).forEach(function (r) {
      var pair = r[0] + ': ' + r[1];
      if (pair.length + 2 <= width) push(lr(r[0], r[1], width), '');
      else push(wrap(pair, width), '');
    });
    // Udhaar: khata balance line (current derived balance, labelled "abhi")
    if (bill.payment_method === 'udhaar' && cust) {
      push(lr('Udhaar (is bill)', SP.store.fmtRs(bill.total), width), 'bold');
      push(lr('Khata baaki (abhi)', SP.store.fmtRs(SP.store.partyBalance(cust.id)), width), 'bold');
    }
    if (t.bill_footer) push(wrap(t.bill_footer, width), 'center');
    push(divider(width), 'divider');
    return { lines: lines, qrCode: bill.qr_code, bill: bill };
  }
  function paymentLabel(m) {
    return { cash: 'Cash', jazzcash: 'JazzCash', easypaisa: 'EasyPaisa', bank: 'Bank', card: 'Card', udhaar: 'Udhaar' }[m] || m;
  }

  // Keys the hardcoded special-lines block below already prints (thermal
  // + A4). Everything else a template defines is printed GENERICALLY as
  // "Label: value" (design §5.1 custom-category fallback) — so a filled
  // field is NEVER silently dropped from a receipt: cosmetics expiry_note,
  // mobile lock_noted / technician / warranty_months, pharmacy batch_note,
  // stationery class_set, tailor suit_type / fabric, and ANY custom
  // category's own fields all appear.
  var HARDCODED_TF_KEYS = ['token_no', 'advance', '_advance_used', 'delivery_date', 'return_date', 'est_return_date', 'device_model', 'fault', 'imei', 'karigar', 'tip', 'measurements', 'cake_order', 'cake_flavour', 'cake_weight_kg', 'cake_message', 'cake_date', 'order_type', 'rider_name', 'delivery_address', 'pieces', 'stain_note'];
  function genericSpecialRows(bill, t) {
    var tf = bill.template_fields || {};
    var rows = [];
    var lang = SP.store.settings().language || 'roman';
    (t.special_fields || []).forEach(function (f) {
      if (HARDCODED_TF_KEYS.indexOf(f.key) !== -1) return;
      if (f.key.charAt(0) === '_') return;
      if (f.type === 'auto-token' || f.type === 'measurements') return;
      var v = tf[f.key];
      if (v === undefined || v === null || v === '' || v === false) return;
      var lab = lang === 'urdu' ? (f.label_urdu || f.label_roman || f.key) : (f.label_roman || f.label_urdu || f.key);
      rows.push([lab, f.type === 'checkbox' ? 'Haan' : String(v)]);
    });
    return rows;
  }

  // ---- Urdu bitmap (canvas) ----
  function bitmapImg(text, pxWidth) {
    try {
      var canvas = document.createElement('canvas');
      var ctx = canvas.getContext('2d');
      if (!ctx) return null;
      var fontPx = 30;
      ctx.font = 'bold ' + fontPx + 'px sans-serif';
      var w = Math.ceil(ctx.measureText(text).width) || pxWidth;
      canvas.width = Math.min(w + 8, pxWidth * 2);
      canvas.height = 44;
      var ctx2 = canvas.getContext('2d');
      ctx2.font = 'bold ' + fontPx + 'px sans-serif';
      ctx2.textAlign = 'center';
      ctx2.textBaseline = 'middle';
      ctx2.fillStyle = '#000';
      ctx2.fillText(text, canvas.width / 2, 22);
      return canvas.toDataURL('image/png');
    } catch (e) { return null; }
  }
  function lineHtml(line, widthPx) {
    if (ARABIC_RE.test(line.text)) {
      var img = bitmapImg(line.text, widthPx);
      if (img) return '<img class="ur-bitmap" src="' + img + '" alt="">';
    }
    return '<div class="rl ' + line.cls + '">' + SP.store.esc(line.text) + '</div>';
  }

  // ---- thermal HTML ----
  function renderThermal(bill, width) {
    var m = buildThermal(bill, width);
    var px = width === 32 ? 220 : 300;
    var html = '<div class="receipt thermal w' + width + '">' +
      m.lines.map(function (l) { return lineHtml(l, px); }).join('') +
      '<div class="qr-wrap" data-qr="' + SP.store.esc(m.qrCode || '') + '"></div>' +
      '<div class="rl center">Bill verify karne ke liye scan karein</div>' +
      '<div class="rl center">Scan to verify this bill</div>' +
      '<div class="rl center bold">Ye FBR invoice nahi hai</div>' +
      '<div class="rl center">This is not an FBR invoice</div>' +
      '<div class="rl center">Shukriya / Thank you</div>' +
      (SP.store.settings().phone ? '<div class="rl center">' + SP.store.esc(SP.store.settings().phone) + '</div>' : '') +
      '</div>';
    return html;
  }
  function hydrateQr(container) {
    container.querySelectorAll('[data-qr]').forEach(function (el) {
      var code = el.getAttribute('data-qr');
      if (code) SP.qr.renderInto(el, code, 4);
    });
  }

  // ---- A4 invoice ----
  function renderA4(bill) {
    var s = SP.store.settings();
    var t = billTemplate(bill);
    var cust = bill.customer_id ? SP.store.DB.customers.find(function (c) { return c.id === bill.customer_id; }) : null;
    var lines = SP.store.billLines(bill.id);
    var tf = bill.template_fields || {};
    var specialRows = [];
    if (tf.token_no) specialRows.push(['Token No.', tf.token_no]);
    if (tf.delivery_date) specialRows.push(['Delivery date', tf.delivery_date]);
    if (tf.return_date) specialRows.push(['Return date', tf.return_date]);
    if (tf.est_return_date) specialRows.push(['Est. return date', tf.est_return_date]);
    if (tf.device_model) specialRows.push(['Device', tf.device_model + (tf.fault ? ' — ' + tf.fault : '')]);
    if (tf.imei) specialRows.push(['IMEI', tf.imei]);
    if (tf.karigar) specialRows.push(['Karigar', tf.karigar + (tf.tip ? ' · Tip ' + SP.store.fmtRs(tf.tip) : '')]);
    if (tf.measurements) specialRows.push(['Measurements', 'Naap slip par hai — full naap delivery slip par']);
    if (tf.cake_order) specialRows.push(['Cake order', (tf.cake_flavour || '') + ' ' + (tf.cake_weight_kg || '') + 'kg' + (tf.cake_message ? ' — "' + tf.cake_message + '"' : '') + (tf.cake_date ? ' · ' + tf.cake_date : '')]);
    if (tf.order_type) specialRows.push(['Order type', tf.order_type + (tf.rider_name ? ' · Rider: ' + tf.rider_name : '') + (tf.delivery_address ? ' · ' + tf.delivery_address : '')]);
    if (tf.pieces) specialRows.push(['Pieces', String(tf.pieces) + (tf.stain_note ? ' · ' + tf.stain_note : '')]);
    if (tf.advance !== undefined && tf.advance !== '' && tf.advance !== null && Number(tf.advance) > 0) specialRows.push(['Advance', SP.store.fmtRs(tf.advance) + ' · Baaki: ' + SP.store.fmtRs(Math.max(0, bill.total - Number(tf.advance)))]);
    // Generic fallback (design §5.1): every OTHER filled special field.
    genericSpecialRows(bill, t).forEach(function (r) { specialRows.push([r[0], r[1]]); });
    var html = '<div class="receipt a4">' +
      '<div class="a4-head"><div><h1>' + SP.store.esc(s.shop_name || 'Dukaan') + '</h1><p class="a4-cat">' + SP.store.esc(SP.templates.templateName(t)) + '</p>' +
      (s.address ? '<p>' + SP.store.esc(s.address) + '</p>' : '') + (s.phone ? '<p>' + SP.store.esc(s.phone) + '</p>' : '') + '</div>' +
      '<div class="a4-billno"><span>BILL / RECEIPT</span><b>' + SP.store.esc(bill.bill_no) + '</b><span>' + SP.store.fmtDate(bill.created_at) + '</span></div></div>' +
      '<div class="a4-meta">' + (cust ? '<p><b>Customer:</b> ' + SP.store.esc(cust.name) + (cust.phone ? ' · ' + SP.store.esc(cust.phone) : '') + '</p>' : '<p><b>Customer:</b> Walk-in</p>') +
      '<p><b>Payment:</b> ' + paymentLabel(bill.payment_method) + '</p></div>' +
      '<table class="a4-table"><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>' +
      lines.map(function (l) {
        return '<tr><td>' + SP.store.esc(l.name) + '</td><td>' + l.qty + ' ' + SP.store.esc(l.unit) + '</td><td>' + SP.store.fmtRs(l.charged_price) + '</td><td class="amt">' + SP.store.fmtRs(l.line_total) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="a4-totals">' +
      '<div class="srow"><span>Subtotal</span><b>' + SP.store.fmtRs(bill.subtotal) + '</b></div>' +
      (bill.discount > 0 ? '<div class="srow"><span>Discount</span><b>−' + SP.store.fmtRs(bill.discount) + '</b></div>' : '') +
      '<div class="srow total"><span>Total</span><b>' + SP.store.fmtRs(bill.total) + '</b></div>' +
      (bill.payment_method === 'cash' && bill.tendered !== null && bill.tendered !== undefined ? '<div class="srow"><span>Diye (tendered)</span><b>' + SP.store.fmtRs(bill.tendered) + '</b></div><div class="srow"><span>Baaki (change)</span><b>' + SP.store.fmtRs(bill.change_due || 0) + '</b></div>' : '') +
      (bill.payment_method === 'udhaar' && cust ? '<div class="srow"><span>Udhaar (is bill)</span><b>' + SP.store.fmtRs(bill.total) + '</b></div><div class="srow"><span>Khata baaki (abhi)</span><b>' + SP.store.fmtRs(SP.store.partyBalance(cust.id)) + '</b></div>' : '') +
      '</div>' +
      (specialRows.length ? '<div class="a4-details"><h3>Details</h3>' + specialRows.map(function (r) { return '<div class="srow"><span>' + SP.store.esc(r[0]) + '</span><b>' + SP.store.esc(String(r[1])) + '</b></div>'; }).join('') + '</div>' : '') +
      (t.bill_footer ? '<p class="a4-footer-note">' + SP.store.esc(t.bill_footer) + '</p>' : '') +
      '<div class="a4-qr"><div class="qr-wrap" data-qr="' + SP.store.esc(bill.qr_code || '') + '"></div>' +
      '<div><p>Bill verify karne ke liye scan karein — Scan to verify this bill</p>' +
      '<p><b>Ye FBR invoice nahi hai — This is not an FBR invoice</b></p>' +
      '<p class="a4-verify-url">' + SP.store.esc(SP.qr.verifyUrl(bill.qr_code || '')) + '</p></div></div>' +
      '<p class="a4-thanks">Shukriya / Thank you' + (s.phone ? ' · ' + SP.store.esc(s.phone) : '') + '</p>' +
      '</div>';
    return html;
  }

  // ---- service slips (thermal, chosen from bill detail) ----
  function renderSlip(bill, kind) {
    var s = SP.store.settings();
    var tf = bill.template_fields || {};
    var cust = bill.customer_id ? SP.store.DB.customers.find(function (c) { return c.id === bill.customer_id; }) : null;
    var head = '<div class="rl bold center">' + SP.store.esc(s.shop_name || 'Dukaan') + '</div>' +
      '<div class="rl center">' + SP.store.esc(bill.bill_no) + ' · ' + SP.store.fmtDate(bill.created_at) + '</div>' +
      '<div class="rl">------------------------------------------------</div>';
    var foot = '<div class="rl">------------------------------------------------</div><div class="rl center">Shukriya / Thank you</div>';
    var body = '';
    if (kind === 'dryclean-token') {
      body = '<div class="rl token">TOKEN ' + SP.store.esc(tf.token_no || '') + '</div>' +
        '<div class="rl">Pieces: ' + SP.store.esc(String(tf.pieces || '')) + '</div>' +
        '<div class="rl">Return: ' + SP.store.esc(tf.return_date || '') + '</div>' +
        (tf.stain_note ? '<div class="rl">Note: ' + SP.store.esc(tf.stain_note) + '</div>' : '') +
        '<div class="rl">Baaki: ' + SP.store.fmtRs(Math.max(0, bill.total - (Number(tf.advance) || 0))) + '</div>';
    } else if (kind === 'tailor-slip') {
      var m = tf.measurements || {};
      body = '<div class="rl">Order: ' + SP.store.esc(bill.bill_no) + '</div>' +
        (cust ? '<div class="rl">Customer: ' + SP.store.esc(cust.name) + '</div>' : '') +
        '<div class="rl">Suit: ' + SP.store.esc(tf.suit_type || '') + '</div>' +
        '<div class="rl">Chest ' + (m.chest || '-') + ' · Waist ' + (m.waist || '-') + ' · Length ' + (m.length || '-') + '</div>' +
        '<div class="rl">Sleeve ' + (m.sleeve || '-') + ' · Shoulder ' + (m.shoulder || '-') + '</div>' +
        '<div class="rl">Delivery: ' + SP.store.esc(tf.delivery_date || '') + '</div>' +
        '<div class="rl">Advance: ' + SP.store.fmtRs(Number(tf.advance) || 0) + ' · Baaki: ' + SP.store.fmtRs(Math.max(0, bill.total - (Number(tf.advance) || 0))) + '</div>';
    } else if (kind === 'repair-card') {
      body = '<div class="rl">Job: ' + SP.store.esc(bill.bill_no) + '</div>' +
        '<div class="rl">Device: ' + SP.store.esc(tf.device_model || '') + '</div>' +
        '<div class="rl">Fault: ' + SP.store.esc(tf.fault || '') + '</div>' +
        '<div class="rl">Est. return: ' + SP.store.esc(tf.est_return_date || '') + '</div>' +
        (tf.technician ? '<div class="rl">Technician: ' + SP.store.esc(tf.technician) + '</div>' : '') +
        '<div class="rl">Advance: ' + SP.store.fmtRs(Number(tf.advance) || 0) + ' · Baaki: ' + SP.store.fmtRs(Math.max(0, bill.total - (Number(tf.advance) || 0))) + '</div>';
    } else if (kind === 'cake-slip') {
      body = '<div class="rl">Order: ' + SP.store.esc(bill.bill_no) + '</div>' +
        '<div class="rl">Cake: ' + SP.store.esc(tf.cake_flavour || '') + ' ' + SP.store.esc(String(tf.cake_weight_kg || '')) + 'kg</div>' +
        (tf.cake_message ? '<div class="rl">Message: "' + SP.store.esc(tf.cake_message) + '"</div>' : '') +
        '<div class="rl">Date: ' + SP.store.esc(tf.cake_date || '') + '</div>' +
        '<div class="rl">Advance: ' + SP.store.fmtRs(Number(tf.advance) || 0) + ' · Baaki: ' + SP.store.fmtRs(Math.max(0, bill.total - (Number(tf.advance) || 0))) + '</div>';
    } else if (kind === 'kitchen-token') {
      body = '<div class="rl token">TOKEN ' + SP.store.esc(tf.token_no || '') + '</div>' +
        '<div class="rl">' + SP.store.esc(tf.order_type || '') + '</div>' +
        SP.store.billLines(bill.id).map(function (l) { return '<div class="rl">' + l.qty + ' x ' + SP.store.esc(l.name) + '</div>'; }).join('');
    }
    return '<div class="receipt thermal w48">' + head + body + foot + '</div>';
  }

  // ---- print preview screen ----
  function renderPreview(el, billNo) {
    var bill = billByNo(billNo);
    if (!bill) { el.innerHTML = '<p class="muted">Bill nahi mila.</p>'; return; }
    var size = SP.store.settings().print_size || 'thermal';
    var width = SP.store.settings().print_width || '80';
    var html = '<h2>Print preview — ' + SP.store.esc(bill.bill_no) + '</h2>';
    if (!SP.store.DB.meta.print_setup_seen) {
      html += '<div class="card"><b>' + SP.i18n.t('print_setup_title') + '</b><p class="muted">' + SP.i18n.t('print_setup_body') + '</p><button class="btn" id="ps-ok">' + SP.i18n.t('got_it') + '</button></div>';
    }
    html += '<div class="seg"><button class="seg-btn' + (size === 'thermal' && width === '80' ? ' active' : '') + '" data-fmt="thermal-80">Thermal 80mm</button>' +
      '<button class="seg-btn' + (size === 'thermal' && width === '58' ? ' active' : '') + '" data-fmt="thermal-58">Thermal 58mm</button>' +
      '<button class="seg-btn' + (size === 'a4' ? ' active' : '') + '" data-fmt="a4">A4</button></div>';
    html += '<div id="preview-body"></div>';
    html += '<div class="row-btns"><button class="btn primary big" id="pv-print">' + SP.i18n.t('print_karein') + '</button>' +
      '<button class="btn big" id="pv-wa">' + SP.i18n.t('whatsapp_bhejein') + '</button>' +
      '<button class="btn big" id="pv-back">' + SP.i18n.t('back') + '</button></div>';
    var t = billTemplate(bill);
    if (t.slip && t.slip !== 'none') {
      html += '<button class="btn" id="pv-slip">Slip print karein (' + slipLabel(t.slip) + ')</button>';
    }
    el.innerHTML = html;
    var draw = function () {
      var body = document.getElementById('preview-body');
      var s2 = SP.store.settings();
      var receiptHtml = s2.print_size === 'a4' ? renderA4(bill) : renderThermal(bill, s2.print_width === '58' ? 32 : 48);
      body.innerHTML = receiptHtml;
      hydrateQr(body);
      var pa = document.getElementById('print-area');
      if (pa) { pa.innerHTML = receiptHtml; hydrateQr(pa); }
    };
    var okBtn = document.getElementById('ps-ok');
    if (okBtn) okBtn.onclick = function () {
      SP.store.DB.meta.print_setup_seen = true;
      SP.store.save('meta');
      okBtn.parentElement.remove();
    };
    el.querySelectorAll('[data-fmt]').forEach(function (b) {
      b.onclick = function () {
        var f = b.getAttribute('data-fmt');
        var s2 = SP.store.settings();
        if (f === 'a4') { s2.print_size = 'a4'; }
        else { s2.print_size = 'thermal'; s2.print_width = f === 'thermal-58' ? '58' : '80'; }
        SP.store.saveSettings(s2);
        // Re-render in place: go() to the SAME hash fires no hashchange,
        // so the preview would never update (bug found by QA 6 Dec).
        renderPreview(el, billNo);
      };
    });
    document.getElementById('pv-print').onclick = function () { window.print(); };
    document.getElementById('pv-wa').onclick = function () { shareBillWhatsApp(billNo); };
    document.getElementById('pv-back').onclick = function () { SP.app.go('#/bill/' + billNo); };
    var slipBtn = document.getElementById('pv-slip');
    if (slipBtn) slipBtn.onclick = function () {
      var pa = document.getElementById('print-area');
      if (pa) pa.innerHTML = renderSlip(bill, t.slip);
      window.print();
      draw();
    };
    draw();
  }
  function slipLabel(slip) {
    return { 'dryclean-token': 'Dry-clean token', 'tailor-slip': 'Tailor delivery slip', 'repair-card': 'Repair job card', 'cake-slip': 'Cake slip', 'kitchen-token': 'Kitchen token' }[slip] || slip;
  }
  function shareBillWhatsApp(billNo) {
    var bill = billByNo(billNo);
    if (!bill) return;
    var s = SP.store.settings();
    var lines = SP.store.billLines(bill.id).map(function (l) { return l.qty + ' x ' + l.name + ' — ' + SP.store.fmtRs(l.line_total); }).join('\n');
    var text = s.shop_name + '\n' + bill.bill_no + ' · ' + SP.store.fmtDate(bill.created_at) + '\n\n' + lines +
      '\n\nTotal: ' + SP.store.fmtRs(bill.total) + '\nPayment: ' + paymentLabel(bill.payment_method) +
      '\nVerify: ' + SP.qr.verifyUrl(bill.qr_code || '') + '\nYe FBR invoice nahi hai.';
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
  window.SP = window.SP || {};
  SP.printing = {
    buildThermal: buildThermal, renderThermal: renderThermal, renderA4: renderA4,
    renderSlip: renderSlip, renderPreview: renderPreview, shareBillWhatsApp: shareBillWhatsApp,
    hydrateQr: hydrateQr, paymentLabel: paymentLabel, bitmapImg: bitmapImg, billByNo: billByNo
  };
})();
