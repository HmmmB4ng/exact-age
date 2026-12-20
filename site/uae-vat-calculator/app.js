/* UI wiring for the VAT calculator. All text is written with textContent. */
(function () {
  'use strict';
  var V = window.Vat;
  var form = document.getElementById('v-form');
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function mode() { return form.querySelector('input[name=mode]:checked').value; }
  function aed(fils) { return V.formatFils(fils); }

  function clearError() {
    $('amount-error').hidden = true;
    $('amount-error').textContent = '';
    $('amount').removeAttribute('aria-invalid');
  }

  function showError(message) {
    $('amount').setAttribute('aria-invalid', 'true');
    set('amount-error', message);
    $('amount-error').hidden = false;
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

  function updateMode() {
    var m = mode();
    var label = $('amount-label');
    var hint = $('amount-hint');
    label.textContent = label.getAttribute('data-' + m);
    hint.textContent = hint.getAttribute('data-' + m);
  }

  function render(r) {
    var t = r.treatment;
    var name = t === 'exempt' ? 'VAT (exempt)' : 'VAT ' + r.rate + '%';
    if (r.mode === 'add') {
      set('r-label', 'Total including VAT');
      set('r-big', aed(r.gross));
      set('r-net-how', 'You entered');
      set('r-vat-how', t === 'standard' ? aed(r.net) + ' \u00d7 5%' : 'No VAT to add');
      set('r-status', t === 'standard'
        ? 'Add AED ' + aed(r.vat) + ' VAT to AED ' + aed(r.net) + '.'
        : 'No VAT is added. The total stays AED ' + aed(r.gross) + '.');
    } else {
      set('r-label', 'Price before VAT');
      set('r-big', aed(r.net));
      set('r-net-how', 'Total \u2212 VAT');
      set('r-vat-how', t === 'standard' ? aed(r.gross) + ' \u00d7 5 \u00f7 105' : 'No VAT inside');
      set('r-status', t === 'standard'
        ? 'AED ' + aed(r.gross) + ' includes AED ' + aed(r.vat) + ' VAT.'
        : 'This price has no VAT in it.');
    }
    set('r-vat-name', name);
    set('r-net', aed(r.net));
    set('r-vat', aed(r.vat));
    set('r-gross', aed(r.gross));

    var note = '';
    if (t === 'zero') note = 'Zero-rated: no VAT for the customer, and the seller can still reclaim VAT on its costs. Only some supplies qualify, such as exports.';
    if (t === 'exempt') note = 'Exempt: no VAT is charged, and the seller usually cannot reclaim VAT on related costs. Only listed supplies qualify, such as residential rent.';
    $('r-note').hidden = note === '';
    set('r-note', note);
    set('copy-msg', '');

    last = r;
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  // strict = true on submit: show errors. On typing, only update when the amount is valid.
  function run(strict) {
    clearError();
    var text = $('amount').value;
    var r = V.calculate(mode(), text, $('treatment').value);
    if (!r.ok) {
      showEmpty();
      if (strict) { showError(r.message); $('amount').focus(); }
      return false;
    }
    render(r);
    return true;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (run(true) && window.matchMedia('(max-width: 819px)').matches) $('result').scrollIntoView({ block: 'start' });
  });

  $('amount').addEventListener('input', function () { run(false); });
  $('treatment').addEventListener('change', function () { if ($('amount').value.trim() !== '') run(false); });
  form.querySelectorAll('input[name=mode]').forEach(function (r) {
    r.addEventListener('change', function () { updateMode(); if ($('amount').value.trim() !== '') run(false); else clearError(); });
  });

  form.addEventListener('reset', function () {
    setTimeout(function () {
      clearError();
      showEmpty();
      updateMode();
      $('amount').focus();
    }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var lines = [
      'Price before VAT: AED ' + aed(last.net),
      (last.treatment === 'exempt' ? 'VAT (exempt)' : 'VAT ' + last.rate + '%') + ': AED ' + aed(last.vat),
      'Total including VAT: AED ' + aed(last.gross)
    ].join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lines).then(done, fail);
    else fail();
  });

  updateMode();
  if ($('amount').value.trim() !== '') run(false);
})();
