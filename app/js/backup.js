/* backup.js — one-tap export of ALL data + validated restore (design §10).
   File: simplepos-backup-YYYY-MM-DD-HHmm.json. Envelope has a magic marker,
   format_version, counts and a SHA-256 checksum over canonical `data`.
   Restore validates FIRST, warns, auto-backs-up current data, then restores. */
(function () {
  var MAGIC = 'ERP-SUITE-SIMPLEPOS-BACKUP';
  var FORMAT_VERSION = 1;
  var DATA_KEYS = ['bills', 'bill_lines', 'products', 'customers', 'khata_parties', 'khata_entries', 'cash_entries', 'day_closes', 'reminders_log', 'backup_history'];

  function countsOf(data) {
    var c = {};
    DATA_KEYS.forEach(function (k) { c[k] = Array.isArray(data[k]) ? data[k].length : 0; });
    return c;
  }
  function buildBackup() {
    var data = { shop_settings: SP.store.DB.shop_settings, templates: SP.store.DB.templates };
    DATA_KEYS.forEach(function (k) { data[k] = SP.store.DB[k] || []; });
    data.businesses = SP.store.DB.businesses || [];
    data.custom_templates = SP.store.DB.custom_templates || [];
    data.meta = SP.store.DB.meta || {};
    // Snapshot NOW: the lines above alias the live DB arrays/objects, so
    // a bill saved while the checksum is computing would silently corrupt
    // the envelope — counts/checksum would no longer match the payload and
    // the downloaded file would fail its own validation on restore. The
    // envelope must be a frozen snapshot, never a live view.
    data = JSON.parse(JSON.stringify(data));
    var counts = countsOf(data);
    counts.shop_settings = 1;
    return SP.sha256.hex(SP.store.canonical(data)).then(function (checksum) {
      var now = new Date();
      return {
        magic: MAGIC, format_version: FORMAT_VERSION, app_version: '1.0.0',
        shop_name: (SP.store.DB.shop_settings && SP.store.DB.shop_settings.shop_name) || '',
        exported_at: now.toISOString(), counts: counts, checksum: checksum, data: data
      };
    });
  }
  function fileName(prefix) {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return prefix + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
  }
  function downloadJson(obj, name) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
    return name;
  }
  function addHistory(source, name, counts, checksum) {
    var h = SP.store.DB.backup_history || [];
    h.push({ date: SP.store.todayStr(), time: new Date().toISOString(), counts: counts, file_name: name, checksum: checksum, source: source });
    // keep last 30 days in the LIST (downloaded files are the user's to keep)
    var cutoff = SP.store.addDaysStr(SP.store.todayStr(), -30);
    h = h.filter(function (x) { return x.date >= cutoff; });
    SP.store.DB.backup_history = h;
    SP.store.save('backup_history');
  }
  function exportBackup(source) {
    return buildBackup().then(function (env) {
      var name = fileName(source === 'before-restore' ? 'simplepos-backup-BEFORE-RESTORE-' : 'simplepos-backup-');
      downloadJson(env, name);
      addHistory(source || 'manual', name, env.counts, env.checksum);
      return { name: name, counts: env.counts };
    });
  }
  // Validate a parsed backup envelope WITHOUT touching live data.
  function validate(env) {
    if (!env || typeof env !== 'object') return { ok: false, error: 'Ye backup file nahi hai — sahi file chunein' };
    if (env.magic !== MAGIC) return { ok: false, error: 'Ye backup file nahi hai — sahi file chunein' };
    if (env.format_version !== FORMAT_VERSION) return { ok: false, error: 'Ye backup purani/new version ka hai — support nahi' };
    if (!env.data || typeof env.data !== 'object') return { ok: false, error: 'File kharab hai — dobara download karein' };
    var counts = countsOf(env.data);
    var mismatch = Object.keys(counts).some(function (k) { return env.counts && env.counts[k] !== undefined && env.counts[k] !== counts[k]; });
    if (mismatch) return { ok: false, error: 'File kharab hai — counts match nahi karte' };
    return SP.sha256.hex(SP.store.canonical(env.data)).then(function (checksum) {
      if (checksum !== env.checksum) return { ok: false, error: 'File kharab hai — checksum match nahi karta' };
      return { ok: true, counts: counts, shop_name: env.shop_name || '', exported_at: env.exported_at || '' };
    });
  }
  function restoreFromFile(file) {
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onload = function () {
        var env;
        try { env = JSON.parse(reader.result); } catch (e) { resolve({ ok: false, error: 'Ye backup file nahi hai — sahi file chunein' }); return; }
        var v = validate(env);
        if (v && typeof v.then === 'function') {
          v.then(function (res) { if (res.ok) confirmRestore(env, res, resolve); else resolve(res); });
        } else if (v.ok) confirmRestore(env, v, resolve);
        else resolve(v);
      };
      reader.onerror = function () { resolve({ ok: false, error: 'File parhi nahi gayi — dobara try karein' }); };
      reader.readAsText(file);
    });
  }
  function confirmRestore(env, info, resolve) {
    var c = info.counts;
    SP.ui.openModal('<h3>Wapas laayein / Restore karein</h3>' +
      '<p>Is file mein: <b>' + c.bills + ' bills, ' + c.khata_entries + ' khata entries, ' + c.customers + ' customers</b><br>' +
      'Tareekh: ' + SP.store.esc(info.exported_at || '') + '<br>Dukaan: ' + SP.store.esc(info.shop_name || '') + '</p>' +
      '<p class="warn">Purana data badal jayega — pehle aap ka maujooda data backup kar liya jayega.</p>' +
      '<div class="row-btns"><button class="btn primary" id="rs-ok">Theek hai, wapas laayein</button><button class="btn" id="rs-cancel">' + SP.i18n.t('cancel') + '</button></div>');
    document.getElementById('rs-cancel').onclick = function () { SP.ui.closeModal(); resolve({ ok: false, cancelled: true }); };
    document.getElementById('rs-ok').onclick = function () {
      // 1) auto-backup current data FIRST
      exportBackup('before-restore').then(function () {
        // The history entry exportBackup just appended: the file is the
        // user's pre-restore safety net, and the entry is the only in-app
        // record that it exists. Capture it BEFORE the restore below
        // replaces backup_history wholesale, or it would be wiped.
        var beforeEntry = null;
        var hist = SP.store.DB.backup_history || [];
        for (var i = hist.length - 1; i >= 0; i--) {
          if (hist[i].source === 'before-restore') { beforeEntry = hist[i]; break; }
        }
        // 2) replace all simplepos.* keys with the backup's data
        var d = env.data;
        SP.store.DB.bills = d.bills || [];
        SP.store.DB.bill_lines = d.bill_lines || [];
        SP.store.DB.products = d.products || [];
        SP.store.DB.customers = d.customers || [];
        SP.store.DB.khata_parties = d.khata_parties || [];
        SP.store.DB.khata_entries = d.khata_entries || [];
        SP.store.DB.cash_entries = d.cash_entries || [];
        SP.store.DB.day_closes = d.day_closes || [];
        SP.store.DB.reminders_log = d.reminders_log || [];
        SP.store.DB.shop_settings = d.shop_settings || null;
        SP.store.DB.templates = d.templates || [];
        SP.store.DB.businesses = d.businesses || [];
        SP.store.DB.custom_templates = d.custom_templates || [];
        SP.store.DB.meta = d.meta || {};
        // 3) restored history PLUS the before-restore entry (deduped by
        // file + time, pruned to the same 30-day rule as addHistory).
        var restored = d.backup_history || [];
        if (beforeEntry && !restored.some(function (h) { return h.file_name === beforeEntry.file_name && h.time === beforeEntry.time; })) {
          restored = restored.concat([beforeEntry]);
        }
        var cutoff = SP.store.addDaysStr(SP.store.todayStr(), -30);
        SP.store.DB.backup_history = restored.filter(function (x) { return x.date >= cutoff; });
        SP.store.saveAll();
        SP.ui.closeModal();
        resolve({ ok: true, counts: info.counts, shop_name: info.shop_name });
      });
    };
  }
  // Day-close backup prompt (§10): one-tap backup + "Baad mein" (snoozes to
  // the next close; the prompt returns at the next day-close if no backup
  // was taken that day).
  function dayClosePrompt() {
    var today = SP.store.todayStr();
    var backedUpToday = (SP.store.DB.backup_history || []).some(function (h) { return h.date === today; });
    if (backedUpToday) return;
    SP.ui.openModal('<h3>' + SP.i18n.t('backup_prompt_title') + '</h3>' +
      '<p class="muted">Roz backup lein — aik file mein saara data mehfooz rahega.</p>' +
      '<div class="row-btns"><button class="btn primary" id="bp-now">' + SP.i18n.t('backup_now') + '</button>' +
      '<button class="btn" id="bp-later">' + SP.i18n.t('later') + '</button></div>');
    document.getElementById('bp-later').onclick = SP.ui.closeModal;
    document.getElementById('bp-now').onclick = function () {
      exportBackup('day-close').then(function (r) {
        SP.ui.closeModal();
        SP.ui.toast(SP.i18n.t('backup_done') + ' — ' + r.counts.bills + ' bills, ' + r.counts.khata_entries + ' khata entries');
      });
    };
  }
  window.SP = window.SP || {};
  SP.backup = { buildBackup: buildBackup, exportBackup: exportBackup, validate: validate, restoreFromFile: restoreFromFile, dayClosePrompt: dayClosePrompt, MAGIC: MAGIC, FORMAT_VERSION: FORMAT_VERSION };
})();
