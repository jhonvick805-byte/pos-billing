// Generates app/templates/demo-data.json from an evergreen definition.
// Dates are stored as days_ago (relative to load day) + time, so the demo
// never goes stale. Run: node tools/generate-demo-data.js
// Bills are defined by lines; totals are computed, never hand-typed.
// The script asserts every demo khata balance equals its intended target.
const fs = require('fs');
const path = require('path');

const outPath = path.join(__dirname, '..', 'app', 'templates', 'demo-data.json');

let seq = 0;
const uid = () => 'demo-' + String(++seq).padStart(4, '0');

function dateDaysAgo(daysAgo, time) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

// ---- shop ----
const shop = {
  name: 'Demo General Store',
  phone: '0300 1234567',
  address: 'Main Bazaar, Rahim Yar Khan',
  template_id: 'kiryana',
  language: 'roman',
  demo: true
};

// ---- customers (minimal records) + khata parties (same UUIDs) ----
const customers = [
  { id: 'c-ahmed', name: 'Ahmed Raza', phone: '0301 1111111' },
  { id: 'c-bilal', name: 'Bilal Ahmed', phone: '0302 2222222' },
  { id: 'c-naveed', name: 'Chaudhry Naveed', phone: '0303 3333333' },
  { id: 'c-danish', name: 'Danish Ali', phone: '0304 4444444' },
  { id: 'c-ehsan', name: 'Ehsan Ullah', phone: '0305 5555555' },
  { id: 'c-farhan', name: 'Farhan Malik', phone: '0306 6666666' }
];
const parties = [
  { id: 'c-ahmed', kind: 'customer', name: 'Ahmed Raza', phone: '0301 1111111', opening_balance: 0, opening_date_days_ago: 40, credit_limit: 5000, note: 'Mohalla regular' },
  { id: 'c-bilal', kind: 'customer', name: 'Bilal Ahmed', phone: '0302 2222222', opening_balance: 1000, opening_date_days_ago: 35, credit_limit: 10000, note: 'Purana hisab — follow up' },
  { id: 'c-naveed', kind: 'customer', name: 'Chaudhry Naveed', phone: '0303 3333333', opening_balance: 0, opening_date_days_ago: 40, credit_limit: null, note: '' },
  { id: 'c-danish', kind: 'customer', name: 'Danish Ali', phone: '0304 4444444', opening_balance: 0, opening_date_days_ago: 40, credit_limit: null, note: '' },
  { id: 'c-ehsan', kind: 'customer', name: 'Ehsan Ullah', phone: '0305 5555555', opening_balance: 0, opening_date_days_ago: 40, credit_limit: null, note: '' },
  { id: 'c-farhan', kind: 'customer', name: 'Farhan Malik', phone: '0306 6666666', opening_balance: 500, opening_date_days_ago: 30, credit_limit: 5000, note: 'Monthly settlement' },
  { id: 's-madina', kind: 'supplier', name: 'Al-Madina Traders', phone: '0300 7777777', opening_balance: 0, opening_date_days_ago: 40, credit_limit: null, note: 'Kiryana wholesale' },
  { id: 's-shama', kind: 'supplier', name: 'Shama Wholesale', phone: '0300 8888888', opening_balance: 0, opening_date_days_ago: 40, credit_limit: null, note: '' }
];

// ---- khata entries (amounts signed by kind at load time) ----
// kind: udhaar_diya(+), bill_udhaar(+), wasooli(-), maal_aaya(+), payment_diya(-), wapsi(-), correction(+- as entered)
const E = (party_id, kind, amount, days_ago, time, note, extra = {}) =>
  Object.assign({ id: uid(), party_id, kind, amount, method: kind === 'wasooli' || kind === 'payment_diya' ? 'cash' : null, bill_id: null, corrects_entry_id: null, note, days_ago, time }, extra);

const khata_entries = [];
// Ahmed Raza -> target 4,500 (12 din se)
khata_entries.push(E('c-ahmed', 'bill_udhaar', 5000, 12, '11:20', 'Bill BILL-0002 (purana)', { bill_id: 'old-ahmed-1' }));
khata_entries.push(E('c-ahmed', 'wasooli', 500, 5, '18:05', 'Cash wasooli'));
// Bilal Ahmed -> target 8,200 (35 din se). Opening 1,000 + 5,500 + 2,000 - 300.
khata_entries.push(E('c-bilal', 'bill_udhaar', 5500, 35, '12:10', 'Bill (purana)', { bill_id: 'old-bilal-1' }));
khata_entries.push(E('c-bilal', 'udhaar_diya', 2000, 24, '10:00', 'Udhaar — samaan'));
khata_entries.push(E('c-bilal', 'wasooli', 300, 20, '19:40', 'Thora thora — part payment'));
// Chaudhry Naveed -> target -1,000 (Advance / Jama)
khata_entries.push(E('c-naveed', 'udhaar_diya', 2000, 10, '13:15', 'Udhaar — samaan'));
khata_entries.push(E('c-naveed', 'wasooli', 3000, 2, '17:30', 'Advance jama — zyada de diya'));
// Danish Ali -> target 0 (Hisab Barabar), incl. a corrected wrong entry
const wrongId = uid();
khata_entries.push(E('c-danish', 'bill_udhaar', 1800, 9, '12:40', 'Bill (purana)', { bill_id: 'old-danish-1' }));
khata_entries.push(E('c-danish', 'wasooli', 1800, 8, '18:20', 'Full payment — hisab barabar'));
khata_entries.push(Object.assign(E('c-danish', 'udhaar_diya', 100, 8, '12:00', 'Ghalat entry — theek ki gayi'), { id: wrongId }));
khata_entries.push(E('c-danish', 'correction', -100, 8, '12:05', 'Ghalat entry theek ki', { corrects_entry_id: wrongId }));
// Ehsan Ullah -> target 1,360 (3 din se) — links to a live demo bill (BILL-0009)
khata_entries.push(E('c-ehsan', 'bill_udhaar', 1360, 3, '15:10', 'Bill BILL-0009', { bill_id: 'bill-0009' }));
// Farhan Malik -> target 2,750 (18 din se). Opening 500 + 3,000 - 750.
khata_entries.push(E('c-farhan', 'bill_udhaar', 3000, 18, '11:05', 'Bill (purana)', { bill_id: 'old-farhan-1' }));
khata_entries.push(E('c-farhan', 'wasooli', 750, 6, '18:50', 'Cash wasooli'));
// Suppliers
khata_entries.push(E('s-madina', 'maal_aaya', 20000, 6, '09:30', 'Maal aaya — atta, cheeni, ghee'));
khata_entries.push(E('s-madina', 'payment_diya', 7500, 2, '16:00', 'Payment — cash'));
khata_entries.push(E('s-shama', 'maal_aaya', 5000, 10, '10:15', 'Maal aaya — surf, soap'));
khata_entries.push(E('s-shama', 'payment_diya', 1600, 4, '15:20', 'Payment — JazzCash', { method: 'jazzcash' }));

// ---- bills: 13 sale bills + 1 return bill = 14 records over 7 days ----
// lines: [name, qty, unit, list_price] — charged_price = list_price (no override in demo)
const B = (no, days_ago, time, method, lines, extra = {}) => {
  const ls = lines.map(([name, qty, unit, price]) => ({
    id: uid(), product_id: null, name, qty, unit, list_price: price, charged_price: price, line_total: qty * price
  }));
  const subtotal = ls.reduce((s, l) => s + l.line_total, 0);
  return Object.assign({
    id: 'bill-' + no, bill_no: 'BILL-' + no, days_ago, time,
    subtotal, discount: 0, discount_type: 'flat', total: subtotal,
    payment_method: method, tendered: method === 'cash' ? subtotal + 150 : null,
    change_due: method === 'cash' ? 150 : 0, customer_id: null, template_id: 'kiryana',
    template_fields: {}, status: 'valid', returned_by_bill_no: null, qr_code: null,
    held: false, lines: ls
  }, extra);
};
const bills = [
  // day -6
  B('0001', 6, '10:15', 'cash', [['Atta 10 kg', 2, 'pc', 1150], ['Ghee 1 kg', 2, 'kg', 620], ['Cheeni 1 kg', 4, 'kg', 175], ['Surf 1 kg', 1, 'pc', 480], ['Soap', 4, 'pc', 120]]),
  B('0002', 6, '16:40', 'jazzcash', [['Rice 1 kg', 5, 'kg', 340], ['Daal masoor 1 kg', 5, 'kg', 310], ['Biscuits (pack)', 5, 'pc', 90], ['Cold drink 1.5 L', 2, 'pc', 210], ['Patti (tea) 250 g', 1, 'pc', 320]]),
  // day -5
  B('0003', 5, '09:50', 'cash', [['Atta 10 kg', 3, 'pc', 1150], ['Cooking oil 1 L', 4, 'litre', 580], ['Eggs (dozen)', 3, 'pc', 360], ['Cheeni 1 kg', 5, 'kg', 175]]),
  B('0004', 5, '18:25', 'cash', [['Ghee 1 kg', 3, 'kg', 620], ['Rice 1 kg', 6, 'kg', 340], ['Soap', 6, 'pc', 120], ['Biscuits (pack)', 8, 'pc', 90], ['Cold drink 1.5 L', 3, 'pc', 210]]),
  // day -4
  B('0005', 4, '11:05', 'easypaisa', [['Atta 10 kg', 2, 'pc', 1150], ['Patti (tea) 250 g', 3, 'pc', 320], ['Surf 1 kg', 2, 'pc', 480], ['Daal masoor 1 kg', 4, 'kg', 310]]),
  B('0006', 4, '17:15', 'cash', [['Cooking oil 1 L', 3, 'litre', 580], ['Eggs (dozen)', 4, 'pc', 360], ['Rice 1 kg', 3, 'kg', 340], ['Cheeni 1 kg', 2, 'kg', 175]]),
  // day -3
  B('0007', 3, '10:30', 'cash', [['Atta 10 kg', 4, 'pc', 1150], ['Ghee 1 kg', 2, 'kg', 620], ['Cold drink 1.5 L', 6, 'pc', 210], ['Biscuits (pack)', 10, 'pc', 90]]),
  B('0008', 3, '13:45', 'cash', [['Rice 1 kg', 8, 'kg', 340], ['Daal masoor 1 kg', 6, 'kg', 310], ['Surf 1 kg', 3, 'pc', 480], ['Soap', 8, 'pc', 120]]),
  B('0009', 3, '15:10', 'udhaar', [['Atta 10 kg', 1, 'pc', 1150], ['Soap', 1, 'pc', 120], ['Biscuits (pack)', 1, 'pc', 90]], { customer_id: 'c-ehsan', tendered: null, change_due: 0 }),
  // day -2
  B('0010', 2, '09:40', 'cash', [['Cooking oil 1 L', 5, 'litre', 580], ['Eggs (dozen)', 5, 'pc', 360], ['Cheeni 1 kg', 6, 'kg', 175], ['Patti (tea) 250 g', 2, 'pc', 320]]),
  B('0011', 2, '18:10', 'jazzcash', [['Atta 10 kg', 2, 'pc', 1150], ['Ghee 1 kg', 3, 'kg', 620], ['Rice 1 kg', 4, 'kg', 340], ['Cold drink 1.5 L', 4, 'pc', 210]]),
  // day -1: one bill is returned (BILL-0012), its return is BILL-0014
  B('0012', 1, '11:20', 'cash', [['Soap', 2, 'pc', 120], ['Biscuits (pack)', 2, 'pc', 90], ['Cold drink 1.5 L', 1, 'pc', 210]], { status: 'returned', returned_by_bill_no: 'BILL-0014', tendered: 630, change_due: 0 }),
  B('0013', 1, '16:55', 'cash', [['Atta 10 kg', 3, 'pc', 1150], ['Cooking oil 1 L', 4, 'litre', 580], ['Rice 1 kg', 5, 'kg', 340], ['Daal masoor 1 kg', 5, 'kg', 310], ['Eggs (dozen)', 2, 'pc', 360]]),
  B('0014', 1, '17:05', 'cash', [['Wapsi — BILL-0012', 1, 'pc', -630]], { total: -630, subtotal: -630, tendered: null, change_due: 0, note: 'Full-bill return of BILL-0012' }),
  // today (day 0)
  B('0015', 0, '10:05', 'cash', [['Atta 10 kg', 2, 'pc', 1150], ['Ghee 1 kg', 1, 'kg', 620], ['Cheeni 1 kg', 3, 'kg', 175], ['Surf 1 kg', 2, 'pc', 480]])
];
// NOTE: 15 bill records = 14 sale bills over 7 days (BILL-0012 is status returned)
// + 1 linked return bill (BILL-0014, total -630) for BILL-0012.

// ---- manual cash entries (7 days) ----
const cash_entries = [
  { id: uid(), direction: 'out', category: 'kharcha_chai', amount: 350, method: 'cash', note: 'Chai — staff', days_ago: 6, time: '11:00' },
  { id: uid(), direction: 'out', category: 'kharcha_transport', amount: 800, method: 'cash', note: 'Rickshaw — maal lana', days_ago: 5, time: '09:00' },
  { id: uid(), direction: 'out', category: 'kharcha_chai', amount: 300, method: 'cash', note: 'Chai', days_ago: 4, time: '16:30' },
  { id: uid(), direction: 'out', category: 'kharcha_kiraya', amount: 15000, method: 'cash', note: 'Dukaan kiraya — mahina', days_ago: 3, time: '10:00' },
  { id: uid(), direction: 'out', category: 'kharcha_bijli', amount: 3200, method: 'cash', note: 'Bijli bill', days_ago: 2, time: '12:00' },
  { id: uid(), direction: 'out', category: 'ghar_le_gaya', amount: 5000, method: 'cash', note: 'Ghar le gaya', days_ago: 1, time: '21:00' },
  { id: uid(), direction: 'out', category: 'bank_jama', amount: 10000, method: 'cash', note: 'Bank jama', days_ago: 1, time: '15:00' },
  { id: uid(), direction: 'in', category: 'extra_cash_in', amount: 2000, method: 'cash', note: 'Extra cash in — purani udhaar cash', days_ago: 0, time: '09:00' }
];

// ---- day closes (6) — COMPUTED from the bills/entries/cash log, never hand-typed ----
// One close per day that has bills (days_ago 6..1; today is still open).
// opening(day) = counted(previous day); expected = opening + cash sales +
// cash wasooli + extra cash in - cash refunds - kharcha - supplier cash -
// ghar/bank — the same formula the app's daySummary/expectedCash use, with
// returned originals counted in gross sales and their linked negative
// bills in refunds. counted == expected, difference 0, denominations sum
// to counted. The assertions below verify every stored figure against a
// fresh hand-computation from the log, so an invented number fails loudly.
function dayFigures(d) {
  var cashSales = 0, walletSales = 0, udhaarGiven = 0, refunds = 0, cashRefunds = 0;
  bills.forEach(function (b) {
    if (b.days_ago !== d || (b.status !== 'valid' && b.status !== 'returned')) return;
    if (b.total < 0) { refunds += -b.total; if (b.payment_method === 'cash') cashRefunds += -b.total; return; }
    if (b.payment_method === 'cash') cashSales += b.total;
    else if (b.payment_method === 'udhaar') udhaarGiven += b.total;
    else walletSales += b.total;
  });
  var wasooliTotal = 0, wasooliCash = 0, supplierPaidCash = 0;
  khata_entries.forEach(function (e) {
    if (e.days_ago !== d) return;
    if (e.kind === 'wasooli') { wasooliTotal += e.amount; if (e.method === 'cash') wasooliCash += e.amount; }
    if (e.kind === 'payment_diya' && e.method === 'cash') supplierPaidCash += e.amount;
  });
  var kharchaTotal = 0, gharBank = 0, extraIn = 0;
  cash_entries.forEach(function (e) {
    if (e.days_ago !== d) return;
    if (e.direction === 'out' && String(e.category).indexOf('kharcha_') === 0) kharchaTotal += e.amount;
    if (e.direction === 'out' && (e.category === 'ghar_le_gaya' || e.category === 'bank_jama')) gharBank += e.amount;
    if (e.direction === 'in' && e.category === 'extra_cash_in') extraIn += e.amount;
  });
  return { cashSales, walletSales, udhaarGiven, refunds, cashRefunds, wasooliTotal, wasooliCash, supplierPaidCash, kharchaTotal, gharBank, extraIn, salesTotal: cashSales + walletSales + udhaarGiven - refunds };
}
function denominationsFor(amount) {
  var denoms = { '5000': 0, '1000': 0, '500': 0, '100': 0, '50': 0, '20': 0, '10': 0, coins: 0 };
  var rest = amount;
  [5000, 1000, 500, 100, 50, 20, 10].forEach(function (d) {
    denoms[String(d)] = Math.floor(rest / d);
    rest -= denoms[String(d)] * d;
  });
  denoms.coins = rest;
  return denoms;
}
const day_closes = [];
let opening = 0;
for (let d = 6; d >= 1; d--) {
  const f = dayFigures(d);
  const expectedCash = opening + f.cashSales + f.wasooliCash + f.extraIn - f.cashRefunds - f.kharchaTotal - f.supplierPaidCash - f.gharBank;
  day_closes.push({ id: uid(), date_days_ago: d, opening_float: opening, expected_cash: expectedCash, counted_cash: expectedCash, difference: 0, denominations: denominationsFor(expectedCash), sales_total: f.salesTotal, cash_sales: f.cashSales, wallet_sales: f.walletSales, udhaar_given: f.udhaarGiven, wasooli_total: f.wasooliTotal, kharcha_total: f.kharchaTotal, supplier_paid_cash: f.supplierPaidCash, note: '', closed_at_time: '21:30' });
  opening = expectedCash;
}

// ---- reminders log (3, sent 1-2 days ago so the 1/day cap does not block demo taps) ----
const reminders_log = [
  { id: uid(), party_id: 'c-ahmed', stage: 2, template: 'B', days_ago: 1, time: '10:00', channel: 'whatsapp' },
  { id: uid(), party_id: 'c-bilal', stage: 3, template: 'C', days_ago: 2, time: '11:30', channel: 'whatsapp' },
  { id: uid(), party_id: 'c-ehsan', stage: 1, template: 'A', days_ago: 1, time: '09:15', channel: 'whatsapp' }
];

// ---- assertions: derived balances must equal targets ----
const SIGNED = { udhaar_diya: 1, bill_udhaar: 1, wasooli: -1, maal_aaya: 1, payment_diya: -1, wapsi: -1, correction: 1 };
const expected = { 'c-ahmed': 4500, 'c-bilal': 8200, 'c-naveed': -1000, 'c-danish': 0, 'c-ehsan': 1360, 'c-farhan': 2750, 's-madina': 12500, 's-shama': 3400 };
for (const p of parties) {
  const sum = khata_entries.filter(e => e.party_id === p.id).reduce((s, e) => s + SIGNED[e.kind] * e.amount, 0);
  const bal = (p.opening_balance || 0) + sum;
  if (bal !== expected[p.id]) throw new Error(`Balance mismatch ${p.id}: got ${bal}, want ${expected[p.id]}`);
}
// Bill totals sanity: every day 0-6 has net sales in a sane range.
// Net = gross sales (valid + returned originals) + negative return bills.
for (let d = 0; d <= 6; d++) {
  const dayTotal = bills.filter(b => b.days_ago === d && (b.status === 'valid' || b.status === 'returned')).reduce((s, b) => s + b.total, 0);
  const floor = d === 0 ? 3000 : 5000; // today is a partial day so far
  if (dayTotal < floor || dayTotal > 20000) throw new Error(`Day -${d} net sales ${dayTotal} out of sane range`);
}
// Day-close assertions: every stored close figure must equal a fresh
// hand-computation from the entry log; openings must chain from the
// previous close's counted cash; denominations must sum to counted; and
// a counted drawer can never be negative (a negative expected would mean
// the demo day itself is impossible — fix the log, not the close).
for (let i = 0; i < day_closes.length; i++) {
  const c = day_closes[i];
  const f = dayFigures(c.date_days_ago);
  const wantOpening = i === 0 ? 0 : day_closes[i - 1].counted_cash;
  const wantExpected = wantOpening + f.cashSales + f.wasooliCash + f.extraIn - f.cashRefunds - f.kharchaTotal - f.supplierPaidCash - f.gharBank;
  if (c.opening_float !== wantOpening) throw new Error(`Close -${c.date_days_ago}d: opening ${c.opening_float} != chained ${wantOpening}`);
  if (c.expected_cash !== wantExpected || c.counted_cash !== wantExpected || c.difference !== 0) throw new Error(`Close -${c.date_days_ago}d: expected/counted ${c.expected_cash}/${c.counted_cash} != hand-computed ${wantExpected}`);
  const fields = { sales_total: f.salesTotal, cash_sales: f.cashSales, wallet_sales: f.walletSales, udhaar_given: f.udhaarGiven, wasooli_total: f.wasooliTotal, kharcha_total: f.kharchaTotal, supplier_paid_cash: f.supplierPaidCash };
  for (const k of Object.keys(fields)) {
    if (c[k] !== fields[k]) throw new Error(`Close -${c.date_days_ago}d: ${k} ${c[k]} != log-derived ${fields[k]}`);
  }
  const denomSum = Object.keys(c.denominations).reduce((s, k) => s + (k === 'coins' ? c.denominations[k] : Number(k) * c.denominations[k]), 0);
  if (denomSum !== c.counted_cash) throw new Error(`Close -${c.date_days_ago}d: denominations sum ${denomSum} != counted ${c.counted_cash}`);
  if (c.counted_cash < 0) throw new Error(`Close -${c.date_days_ago}d: counted cash is negative (${c.counted_cash}) — demo day impossible`);
}
const data = {
  _note: 'Demo data — all figures are EXAMPLE demo data, not real customers. Dates are days_ago (relative to load day) + time; the loader materializes real dates. "demo": true on every record.',
  demo: true,
  shop,
  customers,
  khata_parties: parties,
  khata_entries,
  bills,
  cash_entries,
  day_closes,
  reminders_log
};
fs.writeFileSync(outPath, JSON.stringify(data, null, 2) + '\n');
console.log('wrote', outPath);
console.log('bills:', bills.length, '| khata entries:', khata_entries.length, '| parties:', parties.length);
for (let d = 6; d >= 0; d--) {
  const t = bills.filter(b => b.days_ago === d && (b.status === 'valid' || b.status === 'returned')).reduce((s, b) => s + b.total, 0);
  console.log('day -' + d + ' net sales: Rs ' + t);
}
for (const c of day_closes) {
  console.log('close -' + c.date_days_ago + 'd: opening ' + c.opening_float + ' expected/counted ' + c.expected_cash + ' sales ' + c.sales_total);
}
