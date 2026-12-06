/* landing.js — charts + counters + template tiles from demo data.
   Demo data comes from the same bundle the app uses (app/js/templates-data.js).
   If the demo file is missing/corrupt, each chart keeps its honest empty
   state ("Demo data nahi mila") — never a fake chart.
   Business name: if this browser already has a shop set up in the app
   (same origin localStorage), the preview shows that name; otherwise the
   demo shop name. */
(function () {
  document.documentElement.classList.add('js');
  var demo = null;
  try {
    if (window.SIMPLEPOS_DEMO_DATA) demo = SP.charts.materialize(window.SIMPLEPOS_DEMO_DATA);
  } catch (e) { demo = null; }
  function fmtRs(n) {
    n = Math.round(Number(n) || 0);
    return 'Rs ' + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function shopName() {
    try {
      var raw = localStorage.getItem('simplepos.shop_settings');
      if (raw) { var s = JSON.parse(raw); if (s && s.shop_name) return s.shop_name; }
    } catch (e) { /* file:// or private mode — fall back to demo name */ }
    return demo && demo.shop ? demo.shop.name : 'ERP Suite Simple POS';
  }
  function renderCharts() {
    if (!demo) return;
    var c1 = document.getElementById('chart-1');
    var c2 = document.getElementById('chart-2');
    var c3 = document.getElementById('chart-3');
    if (c1) c1.innerHTML = SP.charts.dailySales(demo);
    if (c2) c2.innerHTML = SP.charts.khataRecovery(demo);
    if (c3) c3.innerHTML = SP.charts.monthlySummary(demo);
  }
  function renderHero() {
    var name = shopName();
    var el = document.getElementById('pv-shop');
    if (el) el.textContent = name;
    if (!demo) return;
    var today = todayStr();
    var salesToday = 0, latest = null;
    (demo.bills || []).forEach(function (b) {
      // Same gross-minus-refunds rule as charts.dailySales: a returned
      // original counts in gross sales, its negative return bill
      // subtracts, so sale + full return nets to 0 for the day.
      if ((b.status !== 'valid' && b.status !== 'returned') || b.date !== today) return;
      salesToday += Number(b.total) || 0;
      if (!latest || (b.created_at || '') > (latest.created_at || '')) latest = b;
    });
    var SIGNED = { udhaar_diya: 1, bill_udhaar: 1, wasooli: -1, maal_aaya: 1, payment_diya: -1, wapsi: -1, correction: 1 };
    var byParty = {};
    (demo.khata_parties || []).forEach(function (p) { byParty[p.id] = Number(p.opening_balance) || 0; });
    var wasooliToday = 0;
    (demo.khata_entries || []).forEach(function (e) {
      if (byParty[e.party_id] === undefined) byParty[e.party_id] = 0;
      byParty[e.party_id] += (SIGNED[e.kind] || 0) * (Number(e.amount) || 0);
      if (e.kind === 'wasooli' && e.date === today) wasooliToday += Number(e.amount) || 0;
    });
    var milna = 0;
    Object.keys(byParty).forEach(function (id) {
      var p = (demo.khata_parties || []).find(function (x) { return x.id === id; });
      if (p && p.kind === 'customer' && byParty[id] > 0) milna += byParty[id];
    });
    var set = function (id, v) { var n = document.getElementById(id); if (n) n.textContent = v; };
    set('pv-sales', fmtRs(salesToday));
    set('pv-milna', fmtRs(milna));
    set('pv-wasooli', fmtRs(wasooliToday));
    if (latest) set('pv-bill', fmtRs(latest.total));
  }
  function renderCounters() {
    var vals = { billsToday: 0, wasooliMonth: 0, khataCustomers: 0, templates: 12 };
    if (demo) {
      var today = todayStr(), month = today.slice(0, 7);
      (demo.bills || []).forEach(function (b) { if (b.status === 'valid' && b.date === today) vals.billsToday++; });
      (demo.khata_entries || []).forEach(function (e) { if (e.kind === 'wasooli' && (e.date || '').slice(0, 7) === month) vals.wasooliMonth += Number(e.amount) || 0; });
      var SIGNED = { udhaar_diya: 1, bill_udhaar: 1, wasooli: -1, maal_aaya: 1, payment_diya: -1, wapsi: -1, correction: 1 };
      var byParty = {};
      (demo.khata_parties || []).forEach(function (p) { byParty[p.id] = Number(p.opening_balance) || 0; });
      (demo.khata_entries || []).forEach(function (e) { if (byParty[e.party_id] !== undefined) byParty[e.party_id] += (SIGNED[e.kind] || 0) * (Number(e.amount) || 0); });
      vals.khataCustomers = (demo.khata_parties || []).filter(function (p) { return p.kind === 'customer' && (byParty[p.id] || 0) > 0; }).length;
      vals.templates = Object.keys(window.SIMPLEPOS_TEMPLATES || {}).length || 12;
    }
    document.querySelectorAll('.count').forEach(function (el) {
      var target = vals[el.getAttribute('data-count-key')] || 0;
      el.setAttribute('data-target', target);
    });
  }
  function countUp(el) {
    var target = Number(el.getAttribute('data-target') || 0);
    var start = null, dur = 1200;
    function tick(ts) {
      if (!start) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased).toLocaleString('en-US');
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  function renderTiles() {
    var wrap = document.getElementById('template-tiles');
    if (!wrap) return;
    var order = ['kiryana', 'barber', 'tailor', 'dryclean', 'mobile', 'cosmetics', 'garments', 'footwear', 'bakery', 'fastfood', 'stationery', 'pharmacy'];
    var T = window.SIMPLEPOS_TEMPLATES || {};
    wrap.innerHTML = order.map(function (id) {
      var t = T[id];
      if (!t) return '';
      var initial = (t.name_roman || '?').charAt(0);
      return '<a class="tile-card reveal" href="app/index.html"><span class="icon">' + initial + '</span><h3>' + t.name_roman + '</h3><p>' + (t.one_line_use || '') + '</p><small>' + (t.billing_mode || '') + ' · Khata ' + (t.khata_importance || '') + '</small></a>';
    }).join('');
  }
  function initReveal() {
    var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('in-view');
          en.target.querySelectorAll('.count').forEach(countUp);
          if (en.target.classList.contains('counter')) en.target.querySelectorAll('.count').forEach(countUp);
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.15 }) : null;
    document.querySelectorAll('.reveal').forEach(function (el) {
      if (io) io.observe(el);
      else el.classList.add('in-view');
    });
    // counters that are not inside .reveal (they are, but be safe)
    document.querySelectorAll('.counter').forEach(function (el) { if (io) io.observe(el); });
  }
  renderCharts();
  renderHero();
  renderCounters();
  renderTiles();
  initReveal();
})();
