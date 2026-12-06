/* reminders.js — wa.me tap-through reminder queue (never an auto-blast).
   Templates A–C + thank-you, Roman Urdu default, Urdu-script toggle.
   Urdu-script A is verbatim from the khata research (§5.3); B/C Urdu-script
   are translations of the spec's Roman Urdu wording (only A had a verbatim
   Urdu-script source). Max 1 reminder per customer per day, logged. */
(function () {
  var TEMPLATES = {
    roman: {
      A: 'Assalam-o-alaikum {naam} bhai, umeed hai aap khairiyat se honge. {dukaan} par aap ka hisab Rs {raqam} hai, {tareekh} tak dena tha. Jab asani ho, dukaan par ya JazzCash/Easypaisa par bhej dein. Shukriya!',
      B: 'Assalam-o-alaikum {naam} bhai, {dukaan} se aik chhoti yaad-dihani — aap ka Rs {raqam} ka hisab 7 din se baaki hai. Agar koi masla hai to bata dein, koi baat nahi — thora thora karke bhi de sakte hain. Shukriya!',
      C: 'Assalam-o-alaikum {naam} bhai, {dukaan} par aap ka Rs {raqam} ka hisab 15 din se baaki hai. Baraye meherbani {tareekh} tak clear kar dein — us ke baad naya udhaar tab tak nahi milega jab tak purana hisab barabar na ho. Dukaan par ya JazzCash/Easypaisa par bhej sakte hain. Shukriya!',
      thanks: 'Shukriya {naam} bhai! Aap ke Rs {raqam} mil gaye. {dukaan} par aap ka baaki hisab ab Rs {balance} hai.'
    },
    urdu: {
      A: 'السلام علیکم {naam} بھائی، امید ہے آپ خیریت سے ہوں گے۔ {dukaan} پر آپ کا حساب روپے {raqam} ہے، {tareekh} تک دینا تھا۔ جب آسانی ہو، دکان پر یا جاز کیش/ایزی پیسہ پر بھیج دیں۔ شکریہ!',
      B: 'السلام علیکم {naam} بھائی، {dukaan} سے ایک چھوٹی یاد دہانی — آپ کا روپے {raqam} کا حساب 7 دن سے باقی ہے۔ اگر کوئی مسئلہ ہے تو بتا دیں، کوئی بات نہیں — تھوڑا تھوڑا کرکے بھی دے سکتے ہیں۔ شکریہ!',
      C: 'السلام علیکم {naam} بھائی، {dukaan} پر آپ کا روپے {raqam} کا حساب 15 دن سے باقی ہے۔ برائے مہربانی {tareekh} تک کلیئر کر دیں — اس کے بعد نیا ادھار تب تک نہیں ملے گا جب تک پرانا حساب برابر نہ ہو۔ دکان پر یا جاز کیش/ایزی پیسہ پر بھیج سکتے ہیں۔ شکریہ!',
      thanks: 'شکریہ {naam} بھائی! آپ کے روپے {raqam} مل گئے۔ {dukaan} پر آپ کا باقی حساب اب روپے {balance} ہے۔'
    }
  };
  var DEFAULT_TERM_DAYS = 7;
  function fill(tpl, vars) {
    return tpl.replace(/\{naam\}/g, vars.naam).replace(/\{dukaan\}/g, vars.dukaan)
      .replace(/\{raqam\}/g, vars.raqam).replace(/\{tareekh\}/g, vars.tareekh || '')
      .replace(/\{balance\}/g, vars.balance || '');
  }
  function templateFor(stage) { return stage <= 1 ? 'A' : (stage === 2 ? 'B' : 'C'); }
  // Stage from promised date: -1 day = 0, due day = 1, 1-6 overdue = 1,
  // 7-14 = 2, 15-20 = 3, 21+ = 4 (personal call).
  function stageFor(partyId) {
    var entries = SP.store.partyEntries(partyId);
    if (!entries.length) return null;
    var promised = SP.store.addDaysStr(entries[0].date, DEFAULT_TERM_DAYS);
    var overdue = SP.store.daysBetween(promised, SP.store.todayStr());
    if (overdue < -1) return null;
    if (overdue === -1) return 0;
    if (overdue <= 6) return 1;
    if (overdue <= 14) return 2;
    if (overdue <= 20) return 3;
    return 4;
  }
  function promisedDate(partyId) {
    var entries = SP.store.partyEntries(partyId);
    if (!entries.length) return '';
    return SP.store.fmtDateShort(SP.store.addDaysStr(entries[0].date, DEFAULT_TERM_DAYS));
  }
  function dueToday() {
    return SP.store.DB.khata_parties.filter(function (p) { return p.kind === 'customer'; })
      .map(function (p) { return { p: p, bal: SP.store.partyBalance(p.id), stage: stageFor(p.id) }; })
      .filter(function (r) { return r.bal > 0 && r.stage !== null; })
      .sort(function (a, b) { return b.stage - a.stage || b.bal - a.bal; });
  }
  function sentToday(partyId) {
    var today = SP.store.todayStr();
    return SP.store.DB.reminders_log.some(function (r) { return r.party_id === partyId && r.date === today; });
  }
  function buildMessage(partyId, stage) {
    var p = SP.store.DB.khata_parties.find(function (x) { return x.id === partyId; });
    if (!p) return '';
    var lang = SP.store.settings().language === 'urdu' ? 'urdu' : 'roman';
    var tpl = TEMPLATES[lang][templateFor(stage)];
    return fill(tpl, {
      naam: p.name, dukaan: SP.store.settings().shop_name,
      raqam: SP.store.fmtNum(SP.store.partyBalance(p.id)),
      tareekh: promisedDate(partyId),
      balance: SP.store.fmtNum(SP.store.partyBalance(p.id))
    });
  }
  function waLink(phone, msg) {
    var digits = (phone || '').replace(/\D/g, '');
    if (!digits) return null;
    if (digits.length === 10) digits = '92' + digits;
    else if (digits.length === 11 && digits[0] === '0') digits = '92' + digits.slice(1);
    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(msg);
  }
  function logSend(partyId, stage, template, channel) {
    SP.store.DB.reminders_log.push({
      id: SP.store.uid(), party_id: partyId, stage: stage, template: template,
      date: SP.store.todayStr(), sent_at: new Date().toISOString(), channel: channel || 'whatsapp'
    });
    SP.store.save('reminders_log');
  }
  function sendFor(partyId) {
    var p = SP.store.DB.khata_parties.find(function (x) { return x.id === partyId; });
    if (!p) return;
    var stage = stageFor(partyId);
    if (stage === null) { SP.ui.toast('Is customer ko abhi reminder nahi bhejna'); return; }
    if (stage === 4) { // personal call
      SP.ui.openModal('<h3>Call karein — ' + SP.store.esc(p.name) + '</h3><p class="muted">21+ din se baaki hai (' + SP.store.fmtRs(SP.store.partyBalance(p.id)) + '). Personal call karein aur jo tay ho, note likhein.</p>' +
        SP.ui.field('Kya tay hua? (note)', '<input id="call-note" type="text">') +
        '<div class="row-btns"><a class="btn primary" href="tel:' + SP.store.esc((p.phone || '').replace(/\D/g, '')) + '">Call karein</a><button class="btn" id="call-log">Note save karein</button><button class="btn" id="call-cancel">' + SP.i18n.t('cancel') + '</button></div>');
      document.getElementById('call-cancel').onclick = SP.ui.closeModal;
      document.getElementById('call-log').onclick = function () {
        var note = document.getElementById('call-note').value.trim();
        logSend(partyId, 4, 'call', 'call');
        if (note) {
          SP.store.DB.khata_entries.push({ id: SP.store.uid(), party_id: partyId, kind: 'correction', amount: 0, method: null, bill_id: null, corrects_entry_id: null, note: 'Call: ' + note, date: SP.store.todayStr(), created_at: new Date().toISOString() });
          SP.store.save('khata_entries');
        }
        SP.ui.closeModal();
        SP.app.go('#/reminders');
      };
      return;
    }
    if (sentToday(partyId)) { SP.ui.toast(SP.i18n.t('sent_today')); return; }
    var msg = buildMessage(partyId, stage);
    var link = waLink(p.phone, msg);
    if (!link) { SP.ui.toast('Is customer ka phone number nahi hai — call karein'); return; }
    logSend(partyId, stage, templateFor(stage), 'whatsapp');
    window.open(link, '_blank');
    SP.app.go('#/reminders');
  }
  function sendThankYou(partyId, amount, newBalance) {
    var p = SP.store.DB.khata_parties.find(function (x) { return x.id === partyId; });
    if (!p) return;
    var lang = SP.store.settings().language === 'urdu' ? 'urdu' : 'roman';
    var msg = fill(TEMPLATES[lang].thanks, {
      naam: p.name, dukaan: SP.store.settings().shop_name,
      raqam: SP.store.fmtNum(amount), tareekh: '', balance: SP.store.fmtNum(newBalance)
    });
    var link = waLink(p.phone, msg);
    if (!link) { SP.ui.toast('Is customer ka phone number nahi hai'); return; }
    logSend(partyId, null, 'thankyou', 'whatsapp');
    window.open(link, '_blank');
  }
  function render(el) {
    var list = dueToday();
    var html = '<h2>' + SP.i18n.t('reminders_title') + '</h2>';
    if (!list.length) { html += '<p class="muted">' + SP.i18n.t('no_reminders') + '</p>'; }
    html += list.map(function (r) {
      var sent = sentToday(r.p.id);
      var stageLabel = SP.i18n.t('stage_' + r.stage);
      return '<div class="row"><div><b>' + SP.store.esc(r.p.name) + '</b><br>' +
        '<span class="muted">' + SP.store.fmtRs(r.bal) + ' · due ' + promisedDate(r.p.id) + '</span> ' +
        '<span class="chip">' + stageLabel + '</span></div>' +
        '<button class="btn ' + (sent ? '' : 'primary') + '" data-remind="' + r.p.id + '"' + (sent ? ' disabled' : '') + '>' + (sent ? SP.i18n.t('sent_today') : (r.stage === 4 ? SP.i18n.t('call_karein') : SP.i18n.t('send_whatsapp'))) + '</button></div>';
    }).join('');
    html += '<p class="muted small">Max 1 reminder / customer / din. WhatsApp kholne ke liye internet chahiye — message pehle se tayyar hai.</p>';
    el.innerHTML = html;
    el.querySelectorAll('[data-remind]').forEach(function (b) { b.onclick = function () { sendFor(b.getAttribute('data-remind')); }; });
  }
  window.SP = window.SP || {};
  SP.reminders = { render: render, dueToday: dueToday, stageFor: stageFor, buildMessage: buildMessage, sendFor: sendFor, sendThankYou: sendThankYou, sentToday: sentToday, TEMPLATES: TEMPLATES };
})();
