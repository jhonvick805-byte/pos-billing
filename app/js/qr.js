/* qr.js — bill-verification QR (NOT FBR, NOT payment).
   Payload is ONLY the short verification URL; no bill data is baked in.
   Canonical printed URL: https://bill.erpsuite.store/b/<code> (permanent
   design). The WORKING view in this static build is the in-app #/b/<code>
   route; the live domain wiring is a later main-site item. */
(function () {
  var BASE = 'https://bill.erpsuite.store/b/';
  function verifyUrl(code) { return BASE + code; }
  function svgFor(code, cellSize, margin) {
    if (typeof qrcode !== 'function') return '<div class="qr-missing">QR lib nahi mila</div>';
    var qr = qrcode(0, 'M');
    qr.addData(verifyUrl(code));
    qr.make();
    return qr.createSvgTag(cellSize || 4, margin || 0);
  }
  // Renders the QR into an element; returns the payload URL.
  function renderInto(el, code, cellSize) {
    if (!el) return '';
    el.innerHTML = svgFor(code, cellSize || 4, 0);
    var svg = el.querySelector('svg');
    if (svg) { svg.setAttribute('class', 'qr-svg'); svg.removeAttribute('width'); svg.removeAttribute('height'); }
    return verifyUrl(code);
  }
  window.SP = window.SP || {};
  SP.qr = { verifyUrl: verifyUrl, svgFor: svgFor, renderInto: renderInto };
})();
