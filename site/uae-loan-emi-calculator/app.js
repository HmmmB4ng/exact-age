/* UI wiring for the loan EMI calculator. All text is written with textContent. */
(function () {
  'use strict';
  var L = window.Loan;
  var form = document.getElementById('loan-form');
  var FIELDS = ['amount', 'rate', 'months', 'fee', 'salary', 'settleAfter'];
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function aed(fils) { return 'AED ' + L.formatFils(fils); }
  function pct(x) { return L.formatRate(x) + '%'; }
  function radio(name) { var c = form.querySelector('input[name="' + name + '"]:checked'); return c ? c.value : ''; }

  function clearErrors() {
    FIELDS.forEach(function (id) {
      $(id + '-error').hidden = true;
      $(id + '-error').textContent = '';
      $(id).removeAttribute('aria-invalid');
    });
  }

  function showErrors(errors) {
    var first = null;
    FIELDS.forEach(function (id) {
      if (!errors[id]) return;
      if (['fee', 'salary', 'settleAfter'].indexOf(id) !== -1) $('more').open = true;
      $(id).setAttribute('aria-invalid', 'true');
      set(id + '-error', errors[id]);
      $(id + '-error').hidden = false;
      if (!first) first = id;
    });
    if (first) $(first).focus();
  }

  function values() {
    var v = { kind: radio('kind'), type: radio('type') };
    FIELDS.forEach(function (id) { v[id] = $(id).value; });
    return v;
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

  function rowsFor(r) {
    var rows = [];
    var years = r.months / 12;
    var yearsText = (Math.round(years * 100) / 100) + ' yr';
    if (r.type === 'flat') {
      rows.push(['Flat interest', aed(r.amount) + ' \u00d7 ' + r.rate + '% \u00d7 ' + yearsText, aed(r.totalInterest)]);
      rows.push(['Monthly instalment', '(' + aed(r.amount) + ' + interest) \u00f7 ' + r.months, aed(r.emi)]);
    } else {
      rows.push(['Monthly instalment', aed(r.amount) + ' at ' + r.rate + '% reducing, ' + r.months + ' months', aed(r.emi)]);
      rows.push(['Total interest', 'Sum of each month\u2019s interest', aed(r.totalInterest)]);
    }
    rows.push(['Total you repay', 'Amount + interest', aed(r.totalPaid)]);
    if (r.fee) rows.push(['Processing fee', r.feePercent !== null ? r.feePercent + '% of the loan' : 'You entered', aed(r.fee)]);
    if (r.salaryShare !== null) rows.push(['Share of salary', aed(r.emi) + ' \u00f7 ' + aed(r.salary), pct(r.salaryShare)]);
    return rows;
  }

  function fillRows(tbody, rows) {
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      row.forEach(function (cell, k) {
        var el = document.createElement(k === 0 ? 'th' : 'td');
        if (k === 0) el.scope = 'row';
        el.textContent = cell;
        tr.appendChild(el);
      });
      tbody.appendChild(tr);
    });
  }

  function render(r) {
    set('r-emi', L.formatFils(r.emi));
    set('r-interest', aed(r.totalInterest));
    set('r-total', aed(r.totalPaid));
    if (r.type === 'flat') {
      set('r-other-label', 'Same as a reducing rate of');
      set('r-other', pct(r.reducingRate));
      set('r-status', r.rate + '% flat costs the same as ' + pct(r.reducingRate) + ' on a reducing balance. Compare offers on that figure.');
    } else {
      set('r-other-label', 'Same as a flat rate of');
      set('r-other', pct(r.flatRate));
      set('r-status', r.months + ' payments of ' + aed(r.emi) + '. You pay ' + aed(r.totalInterest) + ' in interest on ' + aed(r.amount) + '.');
    }
    set('r-apr', r.fee ? pct(r.apr) : pct(r.reducingRate) + ' (no fee entered)');

    var rows = rowsFor(r);
    fillRows($('r-rows'), rows);

    var s = r.settle;
    $('r-settle').hidden = !s;
    var settleRows = [];
    if (s) {
      set('s-after', String(s.after));
      settleRows = [
        ['Still owed', 'Balance after payment ' + s.after, aed(s.outstanding)],
        ['Settlement fee', s.capped ? '1%, capped at AED 10,000' : '1% of the balance', aed(s.fee)],
        ['VAT on the fee', '5%', aed(s.vat)],
        ['To pay off', 'Balance + fee + VAT', aed(s.pay)],
        ['Payments you skip', (r.schedule.length - s.after) + ' more instalments', aed(s.remaining)],
        [s.saving >= 0 ? 'You save' : 'Settling costs more by', 'Skipped payments \u2212 payoff', aed(Math.abs(s.saving))]
      ];
      fillRows($('s-rows'), settleRows);
    }

    var sched = r.schedule.map(function (x) { return [String(x.month), L.formatFils(x.payment), L.formatFils(x.interest), L.formatFils(x.principal), L.formatFils(x.balance)]; });
    fillRows($('sched-rows'), sched);

    var warn = [];
    if (r.notes.indexOf('over48') !== -1) warn.push('UAE personal loans may run at most 48 months (CBUAE Regulation 29/2011, Article 2(c)). Check the offer.');
    if (r.notes.indexOf('dbr') !== -1) warn.push('This instalment is more than half your salary. All your loan and card payments together may not exceed 50% of your gross salary (Article 7(a)), so a bank is unlikely to approve it.');
    if (r.notes.indexOf('20x') !== -1) warn.push('This is more than 20 times your salary, the limit for a personal loan (Article 2(b)).');
    $('r-warn').hidden = warn.length === 0;
    set('r-warn', warn.join(' '));

    last = { r: r, rows: rows, settleRows: settleRows };
    set('copy-msg', '');
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  function run(strict) {
    clearErrors();
    var r = L.calculate(values());
    if (!r.ok) {
      showEmpty();
      if (strict) showErrors(r.errors);
      return false;
    }
    render(r);
    return true;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (run(true) && window.matchMedia('(max-width: 819px)').matches) $('result').scrollIntoView({ block: 'start' });
  });
  form.addEventListener('input', function () { run(false); });
  form.addEventListener('change', function () { run(false); });
  form.addEventListener('reset', function () {
    setTimeout(function () { clearErrors(); showEmpty(); $('amount').focus(); }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var r = last.r;
    var lines = [(r.kind === 'car' ? 'Car' : 'Personal') + ' loan: ' + aed(r.amount) + ', ' + r.rate + '% ' + r.type + ', ' + r.months + ' months',
      'Monthly instalment: ' + aed(r.emi),
      r.type === 'flat' ? 'Equivalent reducing rate: ' + pct(r.reducingRate) : 'Equivalent flat rate: ' + pct(r.flatRate)];
    last.rows.forEach(function (row) { lines.push(row[0] + ': ' + row[2]); });
    if (r.fee) lines.push('Cost with fees (APR estimate): ' + pct(r.apr));
    last.settleRows.forEach(function (row) { lines.push('Early settlement, ' + row[0].toLowerCase() + ': ' + row[2]); });
    lines.push('Estimate only. The bank\u2019s Key Facts Statement is what counts.');
    var text = lines.join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  });

  if ($('amount').value.trim() && $('rate').value.trim() && $('months').value.trim()) run(false);
})();
