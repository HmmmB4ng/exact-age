/*
 * UAE VAT calculator logic.
 * - Add VAT: price before VAT -> VAT and total.
 * - Remove VAT: price including VAT -> price before VAT and the VAT inside it.
 * Treatments: standard rate 5% (Federal Decree-Law No. 8 of 2017, Article 3), zero-rated 0% (Article 45),
 * exempt, no VAT (Article 46).
 * All money is handled as whole fils (1 AED = 100 fils) in integers, so there are no floating-point errors.
 * VAT is rounded to the nearest fils, halves rounded up ("mathematical" rounding, FTA clarification VATP006).
 * No dependencies, no network. Works in the browser (window.Vat) and in Node for tests.
 */
(function (root) {
  'use strict';

  var RATE_PERCENT = 5;
  var MAX_FILS = 99999999999999; // AED 999,999,999,999.99
  var CHECKED = '20 December 2026';
  var TREATMENTS = {
    standard: { rate: RATE_PERCENT, label: 'Standard rate (5%)' },
    zero: { rate: 0, label: 'Zero-rated (0%)' },
    exempt: { rate: 0, label: 'Exempt (no VAT)' }
  };

  // Parse what a person types ("1,250", "AED 99.5", "1 000.00") into whole fils, or explain the problem.
  function parseAmount(text) {
    var s = String(text == null ? '' : text).trim();
    if (s === '') return { ok: false, message: 'Enter an amount in AED.' };
    s = s.replace(/^(aed|dhs?|د\.إ)\s*/i, '').replace(/\s*(aed|dhs?)$/i, '');
    s = s.replace(/[\s\u00a0\u202f]/g, '');
    if (s.indexOf(',') !== -1) {
      // Commas are only allowed as thousands separators: 1,250 or 12,500,000.50
      if (!/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return { ok: false, message: 'Use a dot for decimals and commas only between thousands, for example 1,250.50.' };
      s = s.replace(/,/g, '');
    }
    if (/^-/.test(s)) return { ok: false, message: 'Enter an amount of zero or more. For a refund, calculate the positive amount.' };
    if (s.charAt(0) === '+') s = s.slice(1);
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example 1,250 or 99.50.' };
    var parts = s.split('.');
    var whole = parts[0] || '0';
    var dec = parts[1] || '';
    if (dec.length > 2) return { ok: false, message: 'Use at most 2 decimal places (fils), for example 99.95.' };
    whole = whole.replace(/^0+(?=\d)/, '');
    if (whole.length > 12) return { ok: false, message: 'Please enter an amount below AED 1 trillion.' };
    var fils = Number(whole) * 100 + Number((dec + '00').slice(0, 2));
    if (fils > MAX_FILS) return { ok: false, message: 'Please enter an amount below AED 1 trillion.' };
    return { ok: true, fils: fils };
  }

  // Round a / b to the nearest whole number, halves up. a >= 0, b > 0, both integers.
  function roundDiv(a, b) { return Math.floor((2 * a + b) / (2 * b)); }

  // Add VAT to a price before VAT.
  function addVat(netFils, rate) {
    var vat = roundDiv(netFils * rate, 100);
    return { net: netFils, vat: vat, gross: netFils + vat, rate: rate };
  }

  // Take VAT out of a price that already includes it. VAT = total x rate / (100 + rate).
  function removeVat(grossFils, rate) {
    var vat = roundDiv(grossFils * rate, 100 + rate);
    return { net: grossFils - vat, vat: vat, gross: grossFils, rate: rate };
  }

  function calculate(mode, amountText, treatment) {
    if (mode !== 'add' && mode !== 'remove') return { ok: false, field: 'mode', message: 'Choose Add VAT or Remove VAT.' };
    var t = TREATMENTS[treatment];
    if (!t) return { ok: false, field: 'treatment', message: 'Choose how VAT applies to this item.' };
    var p = parseAmount(amountText);
    if (!p.ok) return { ok: false, field: 'amount', message: p.message };
    var r = mode === 'add' ? addVat(p.fils, t.rate) : removeVat(p.fils, t.rate);
    r.ok = true;
    r.mode = mode;
    r.treatment = treatment;
    r.input = p.fils;
    return r;
  }

  // 123456 fils -> "1,234.56"
  function formatFils(fils) {
    var neg = fils < 0;
    var f = Math.abs(fils);
    var whole = String(Math.floor(f / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + whole + '.' + String(f % 100).padStart(2, '0');
  }

  var api = {
    RATE_PERCENT: RATE_PERCENT, MAX_FILS: MAX_FILS, CHECKED: CHECKED, TREATMENTS: TREATMENTS,
    parseAmount: parseAmount, roundDiv: roundDiv, addVat: addVat, removeVat: removeVat,
    calculate: calculate, formatFils: formatFils
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Vat = api;
})(this);
