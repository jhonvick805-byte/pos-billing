/* ui.js — shared UI helpers: toast, single modal (no modal-on-modal),
   confirm dialogs, upgrade prompts. */
(function () {
  var modalEl = null, modalBox = null, toastEl = null;
  function init() {
    modalEl = document.getElementById('modal');
    modalBox = document.getElementById('modal-box');
    toastEl = document.getElementById('toast');
    if (modalEl) modalEl.addEventListener('click', function (e) { if (e.target === modalEl) closeModal(); });
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }
  function openModal(html) {
    if (!modalEl) return;
    modalBox.innerHTML = html;
    modalEl.classList.add('open');
    var first = modalBox.querySelector('input, select, textarea, button');
    if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 50);
  }
  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.remove('open');
    modalBox.innerHTML = '';
  }
  function isOpen() { return !!(modalEl && modalEl.classList.contains('open')); }
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      openModal(
        '<h3>' + SP.store.esc(opts.title || '') + '</h3>' +
        '<p class="muted">' + (opts.body || '') + '</p>' +
        '<div class="row-btns"><button class="btn primary" id="cf-ok">' + SP.store.esc(opts.okLabel || SP.i18n.t('save')) + '</button>' +
        '<button class="btn" id="cf-cancel">' + SP.i18n.t('cancel') + '</button></div>');
      document.getElementById('cf-ok').onclick = function () { closeModal(); resolve(true); };
      document.getElementById('cf-cancel').onclick = function () { closeModal(); resolve(false); };
    });
  }
  // Upgrade prompt (design §8): names the cap, the count, the Pro price.
  // "Pro Lein" shows the honest not-live state — never a fake checkout.
  function upgradePrompt(opts) {
    // NOTE: SP.i18n.t uses `this`, so it must stay bound — a bare
    // `var t = SP.i18n.t` crashes with "this.lang is not a function"
    // (bug found by QA 6 Dec: every cap/Pro prompt crashed instead of
    // showing the modal).
    var t = SP.i18n.t.bind(SP.i18n);
    openModal(
      '<h3>' + SP.store.esc(opts.title || t('cap_title')) + '</h3>' +
      '<p class="muted">' + (opts.body || '') + '</p>' +
      '<div class="pro-card"><b>Pro — Rs 499/mahina</b> ya <b>Rs 4,999/saal</b> (2 mahine muft)<br>' +
      '<span class="muted">Unlimited bills · 500 products · unlimited khata · hold-bill · PDF statements · CSV · credit-limit warning</span></div>' +
      '<div class="row-btns"><button class="btn primary" id="up-pro">' + t('pro_lein') + '</button>' +
      '<button class="btn" id="up-cancel">' + t('cancel') + '</button></div>' +
      '<p class="muted small" id="up-note"></p>');
    document.getElementById('up-cancel').onclick = closeModal;
    document.getElementById('up-pro').onclick = function () {
      document.getElementById('up-note').textContent = t('pro_not_live');
    };
  }
  function proFeaturePrompt(featureName) {
    upgradePrompt({ title: SP.i18n.t('pro_feature'), body: SP.store.esc(featureName || '') });
  }
  function field(label, inner, hint) {
    return '<label class="field"><span>' + label + '</span>' + inner + (hint ? '<small class="muted">' + hint + '</small>' : '') + '</label>';
  }
  window.SP = window.SP || {};
  SP.ui = { init: init, toast: toast, openModal: openModal, closeModal: closeModal, isOpen: isOpen, confirmDialog: confirmDialog, upgradePrompt: upgradePrompt, proFeaturePrompt: proFeaturePrompt, field: field };
})();
