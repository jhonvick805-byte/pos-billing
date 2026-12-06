/* charts.js — hand-rolled SVG charts (no library, no CDN).
   Shared by the landing page and the in-app Bills mini-chart.
   All charts take MATERIALIZED data (real YYYY-MM-DD dates); use
   materialize(rawDemo) to convert days_ago-based demo data. */
(function () {
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function materialize(raw) {
    var out = JSON.parse(JSON.stringify(raw));
    var now = new Date();
    function dFor(daysAgo, time) {
      var d = new Date(now); d.setDate(d.getDate() - daysAgo);
      var p = (time || '12:00').split(':');
      d.setHours(+p[0], +p[1], 0, 0);
      return d;
    }
    out.bills.forEach(function (b) { b.date = dateStr(dFor(b.days_ago, b.time)); b.created_at = dFor(b.days_ago, b.time).toISOString(); });
    out.khata_entries.forEach(function (e) { e.date = dateStr(dFor(e.days_ago, e.time)); });
    out.cash_entries.forEach(function (e) { e.date = dateStr(dFor(e.days_ago, e.time)); });
    return out;
  }
  function fmtK(n) { return n >= 1000 ? 'Rs ' + (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : 'Rs ' + n; }
  var DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DAYS_ROMAN = ['Itwaar', 'Peer', 'Mangal', 'Budh', 'Jumeraat', 'Jumma', 'Hafta'];

  // Chart 1: daily sales, last 7 days (valid bills only; return bills count negative).
  function dailySales(demo) {
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      days.push({ date: dateStr(d), label: DAYS_ROMAN[d.getDay()], labelEn: DAYS_SHORT[d.getDay()], total: 0 });
    }
    (demo.bills || []).forEach(function (b) {
      if (b.status !== 'valid' && b.status !== 'returned') return;
      var day = days.find(function (x) { return x.date === b.date; });
      if (day) day.total += Number(b.total) || 0;
    });
    // NOTE: returned originals count in gross sales and their linked
    // negative return bills (status valid, total < 0) subtract, so a
    // sale + its full return nets to 0 on the day's bar. Excluding the
    // original while keeping the refund understated the day by the bill
    // total — the same double-count class as the daySummary return bug.
    var max = Math.max.apply(null, days.map(function (d) { return d.total; }).concat([1]));
    var W = 560, H = 220, barW = 44, gap = (W - days.length * barW) / (days.length + 1);
    var bars = days.map(function (d, i) {
      var h = Math.max(4, Math.round((d.total / max) * 150));
      var x = gap + i * (barW + gap), y = 180 - h;
      var today = i === days.length - 1;
      return '<g class="bar" style="--i:' + i + '"><rect x="' + x + '" y="' + y + '" width="' + barW + '" height="' + h + '" rx="4" class="' + (today ? 'bar-today' : 'bar-norm') + '"/>' +
        '<text x="' + (x + barW / 2) + '" y="' + (y - 8) + '" class="chart-val">' + fmtK(d.total) + '</text>' +
        '<text x="' + (x + barW / 2) + '" y="200" class="chart-lab">' + d.label + '</text></g>';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Daily sales, last 7 days">' + bars + '</svg>';
  }
  // Chart 2: khata recovery, last 4 weeks — Udhaar Diya vs Wasooli + net line.
  function khataRecovery(demo) {
    var weeks = [];
    for (var w = 3; w >= 0; w--) {
      var end = new Date(); end.setDate(end.getDate() - w * 7);
      var start = new Date(end); start.setDate(start.getDate() - 6);
      weeks.push({ label: 'Hafta ' + (4 - w), start: dateStr(start), end: dateStr(end), out: 0, inn: 0 });
    }
    (demo.khata_entries || []).forEach(function (e) {
      var wk = weeks.find(function (x) { return e.date >= x.start && e.date <= x.end; });
      if (!wk) return;
      if (e.kind === 'udhaar_diya' || e.kind === 'bill_udhaar') wk.out += Number(e.amount) || 0;
      if (e.kind === 'wasooli') wk.inn += Number(e.amount) || 0;
    });
    var max = Math.max.apply(null, weeks.map(function (x) { return Math.max(x.out, x.inn); }).concat([1]));
    var W = 560, H = 230, bw = 26, gw = 90;
    var gap = (W - weeks.length * gw) / (weeks.length + 1);
    var bars = '', pts = [];
    weeks.forEach(function (wk, i) {
      var x0 = gap + i * gw;
      var hOut = Math.max(3, Math.round((wk.out / max) * 140));
      var hIn = Math.max(3, Math.round((wk.inn / max) * 140));
      bars += '<g class="bar" style="--i:' + i + '"><rect x="' + (x0 + 8) + '" y="' + (175 - hOut) + '" width="' + bw + '" height="' + hOut + '" rx="3" class="bar-amber"/>' +
        '<rect x="' + (x0 + 38) + '" y="' + (175 - hIn) + '" width="' + bw + '" height="' + hIn + '" rx="3" class="bar-green"/>' +
        '<text x="' + (x0 + gw / 2) + '" y="198" class="chart-lab">' + wk.label + '</text>' +
        '<text x="' + (x0 + gw / 2) + '" y="214" class="chart-lab small">Net ' + fmtK(wk.inn - wk.out) + '</text></g>';
      pts.push([x0 + gw / 2, 175 - Math.round(((wk.inn - wk.out) / max) * 70)]);
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + Math.max(20, Math.min(175, p[1])); }).join(' ');
    var dots = pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + Math.max(20, Math.min(175, p[1])) + '" r="4" class="net-dot"/>'; }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Khata recovery, last 4 weeks">' +
      '<path d="' + line + '" class="net-line"/>' + bars + dots +
      '<g class="legend"><rect x="20" y="8" width="12" height="12" class="bar-amber"/><text x="36" y="18">Udhaar Diya</text>' +
      '<rect x="150" y="8" width="12" height="12" class="bar-green"/><text x="166" y="18">Wasooli</text></g></svg>';
  }
  // Chart 3: monthly summary — stacked bar (Cash / Wallet / Udhaar) + wasooli ring.
  function monthlySummary(demo) {
    var month = dateStr(new Date()).slice(0, 7);
    var cash = 0, wallet = 0, udhaar = 0, wasooli = 0, outstanding = 0;
    (demo.bills || []).forEach(function (b) {
      if (b.status !== 'valid' || (b.date || '').slice(0, 7) !== month) return;
      if (b.total < 0) return;
      if (b.payment_method === 'cash') cash += b.total;
      else if (b.payment_method === 'udhaar') udhaar += b.total;
      else wallet += b.total;
    });
    (demo.khata_entries || []).forEach(function (e) {
      if ((e.date || '').slice(0, 7) !== month) return;
      if (e.kind === 'wasooli') wasooli += Number(e.amount) || 0;
    });
    var SIGNED = { udhaar_diya: 1, bill_udhaar: 1, wasooli: -1, maal_aaya: 1, payment_diya: -1, wapsi: -1, correction: 1 };
    var byParty = {};
    (demo.khata_parties || []).forEach(function (p) { byParty[p.id] = Number(p.opening_balance) || 0; });
    (demo.khata_entries || []).forEach(function (e) {
      if (byParty[e.party_id] === undefined) byParty[e.party_id] = 0;
      byParty[e.party_id] += (SIGNED[e.kind] || 0) * (Number(e.amount) || 0);
    });
    // "Baaki" is what CUSTOMERS still owe the shop. Supplier balances are
    // what the shop owes THEM (the "Dena hai" pot, §3.5) — folding them in
    // overstated Baaki by the suppliers' total (demo: 32.7k instead of
    // 16.8k). Parties with no customer record do not count either.
    Object.keys(byParty).forEach(function (id) {
      var p = (demo.khata_parties || []).find(function (x) { return x.id === id; });
      if (p && p.kind === 'customer' && byParty[id] > 0) outstanding += byParty[id];
    });
    var total = cash + wallet + udhaar;
    var W = 560, H = 200;
    var segs = [];
    var x = 0;
    [['cash', cash, 'seg-cash', 'Cash'], ['wallet', wallet, 'seg-wallet', 'Wallet/Bank'], ['udhaar', udhaar, 'seg-udhaar', 'Udhaar']].forEach(function (sg) {
      var w = total ? Math.round((sg[1] / total) * 520) : 0;
      if (w > 0) segs.push('<rect x="' + (20 + x) + '" y="60" width="' + w + '" height="42" class="' + sg[2] + '"><title>' + sg[3] + ': ' + fmtK(sg[1]) + '</title></rect>');
      x += w;
    });
    var ringTotal = wasooli + outstanding;
    var pct = ringTotal ? Math.round((wasooli / ringTotal) * 100) : 0;
    var C = 2 * Math.PI * 34;
    var ring = '<g transform="translate(470,110)"><circle r="34" class="ring-bg"/><circle r="34" class="ring-fg" stroke-dasharray="' + (C * pct / 100) + ' ' + C + '"/>' +
      '<text y="4" class="ring-pct">' + pct + '%</text><text y="20" class="ring-lab">wasooli</text></g>';
    var labels = '<text x="20" y="40" class="chart-title">Is mahine ki sales — ' + fmtK(total) + '</text>' +
      '<text x="20" y="130" class="chart-lab">Cash ' + fmtK(cash) + ' · Wallet ' + fmtK(wallet) + ' · Udhaar ' + fmtK(udhaar) + '</text>' +
      '<text x="20" y="152" class="chart-lab">Wasooli ' + fmtK(wasooli) + ' · Baaki ' + fmtK(outstanding) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Monthly summary">' + labels + segs.join('') + ring + '</svg>';
  }
  // Small 7-day bars for the in-app Bills screen.
  function miniWeek(bills) {
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      days.push({ date: dateStr(d), label: DAYS_SHORT[d.getDay()], total: 0 });
    }
    (bills || []).forEach(function (b) {
      if (b.status !== 'valid' && b.status !== 'returned') return;
      var day = days.find(function (x) { return x.date === b.date; });
      if (day) day.total += Number(b.total) || 0;
    });
    // NOTE: same gross-minus-refunds rule as dailySales above — a
    // returned original counts in gross sales, its negative return bill
    // subtracts, so sale + full return nets to 0 on the day's bar.
    var max = Math.max.apply(null, days.map(function (d) { return d.total; }).concat([1]));
    var W = 440, H = 120, bw = 36;
    var gap = (W - days.length * bw) / (days.length + 1);
    var bars = days.map(function (d, i) {
      var h = Math.max(3, Math.round((d.total / max) * 70));
      var x = gap + i * (bw + gap);
      return '<rect x="' + x + '" y="' + (90 - h) + '" width="' + bw + '" height="' + h + '" rx="3" class="bar-norm"/>' +
        '<text x="' + (x + bw / 2) + '" y="106" class="chart-lab">' + d.label + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg mini">' + bars + '</svg>';
  }
  window.SP = window.SP || {};
  SP.charts = { materialize: materialize, dailySales: dailySales, khataRecovery: khataRecovery, monthlySummary: monthlySummary, miniWeek: miniWeek };
})();
