/* UI wiring for the home loan calculator. All text is written with textContent. */
(function () {
  'use strict';
  var M = window.Mortgage;
  var form = document.getElementById('home-form');
  var FIELDS = ['price', 'income', 'debts', 'rate', 'years', 'loan', 'age', 'agent', 'bankFee', 'valuation'];
  var OPTIONAL = ['loan', 'age', 'agent', 'bankFee', 'valuation'];
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function aed(fils) { return 'AED ' + M.formatFils(fils); }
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
      if (OPTIONAL.indexOf(id) !== -1) $('more').open = true;
      $(id).setAttribute('aria-invalid', 'true');
      set(id + '-error', errors[id]);
      $(id + '-error').hidden = false;
      if (!first) first = id;
    });
    if (first) $(first).focus();
  }

  function values() {
    var v = { residency: radio('residency'), home: radio('home'), stage: radio('stage'), transfer: radio('transfer') };
    FIELDS.forEach(function (id) { v[id] = $(id).value; });
    return v;
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

  function fillRows(tbody, rows, bindingIndex) {
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    rows.forEach(function (row, idx) {
      var tr = document.createElement('tr');
      if (idx === bindingIndex) tr.className = 'binding';
      row.forEach(function (cell, k) {
        var el = document.createElement(k === 0 ? 'th' : 'td');
        if (k === 0) el.scope = 'row';
        el.textContent = cell;
        tr.appendChild(el);
      });
      tbody.appendChild(tr);
    });
  }

  var HOW = {
    down: function (r) { return M.formatPercent(r.downPercent) + ' of the price'; },
    transfer: function () { return 'Dubai Land Department'; },
    trustee: function (r) { return r.price >= 50000000 ? 'AED 4,000 + 5% VAT' : 'AED 2,000 + 5% VAT'; },
    deed: function () { return 'AED 250 + AED 20 fees'; },
    agent: function () { return 'Of the price, + 5% VAT'; },
    mreg: function () { return 'Dubai Land Department'; },
    mtrustee: function () { return 'AED 4,000 + 5% VAT'; },
    bank: function () { return 'Of the loan, + 5% VAT'; },
    valuation: function () { return 'Bank\u2019s valuer, + 5% VAT'; }
  };

  function render(r) {
    var labels = {
      ltv: ['Loan-to-value', r.ltvPercent + '% of ' + aed(r.price)],
      dbr: ['Debt burden 50%', r.dbrRoom > 0 ? aed(r.dbrRoom) + ' a month at ' + r.rate + '%, ' + r.years + ' yr' : 'Other payments already use half your income'],
      income: ['Income multiple', r.multiple + ' \u00d7 ' + aed(r.income * 12) + ' a year']
    };
    var keys = ['ltv', 'dbr', 'income'];
    var limitRows = keys.map(function (k) { return [labels[k][0], labels[k][1], aed(r.limits[k])]; });
    fillRows($('l-rows'), limitRows, keys.indexOf(r.binding));

    set('r-cash', M.formatFils(r.cashNeeded));
    set('r-loan-label', r.chosenLoan ? 'Your loan' : 'Most you can borrow');
    set('r-loan', aed(r.loan));
    set('r-emi', r.loan > 0 ? aed(r.emi) : 'None');
    set('r-down', aed(r.downPayment));
    set('r-dbr', r.loan > 0 || r.debts > 0 ? M.formatPercent(r.dbr) : '0%');

    var status = $('r-status');
    if (r.maxLoan === 0 && !r.chosenLoan) {
      status.className = 'status warn';
      set('r-status', 'Your other payments already take half your income, so a UAE bank cannot add a home loan. You would need to pay cash or clear other debts first.');
    } else if (r.loan === 0) {
      status.className = 'status ok';
      set('r-status', 'Cash purchase: no loan, so no mortgage fees. You need the full price plus fees.');
    } else {
      status.className = 'status ok';
      var limitName = { ltv: 'the ' + r.ltvPercent + '% loan-to-value limit', dbr: 'the 50% debt burden limit', income: 'the ' + r.multiple + '\u00d7 income limit' }[r.binding];
      set('r-status', (r.chosenLoan ? 'You borrow ' : 'You can borrow up to ') + aed(r.loan) + (r.chosenLoan ? '' : ', set by ' + limitName) +
        '. Pay ' + aed(r.emi) + ' a month for ' + r.years + ' years.');
    }

    var cashRows = r.costs.rows.map(function (row) { return [row[1], HOW[row[0]](r), M.formatFils(row[2])]; });
    fillRows($('c-rows'), cashRows);
    set('c-total', M.formatFils(r.cashNeeded));

    var timeRows = [];
    if (r.loan > 0) {
      timeRows.push(['Total interest', r.months + ' payments \u2212 loan', aed(r.totalInterest)]);
      timeRows.push(['Total repaid', r.months + ' \u00d7 ' + aed(r.emi), aed(r.totalPaid)]);
      timeRows.push(['If the rate rises 2 points', r.stressRate + '%: debt burden ' + M.formatPercent(r.stressDbr), aed(r.stressEmi)]);
      timeRows.push(['Early payoff fee cap', '1% of what you owe, max AED 10,000', 'up to ' + aed(r.settleFeeNow)]);
    }
    if (r.ageAtEnd !== null) timeRows.push(['Your age at the last payment', 'Age today + ' + r.years + ' years', String(r.ageAtEnd)]);
    fillRows($('t-rows'), timeRows);

    var warn = [];
    if (r.stage === 'offplan') warn.push('Off-plan: banks may lend at most 50%, and the fees above are for a ready property. Off-plan purchases pay Oqood registration and developer fees instead.');
    if (r.loan > 0 && r.stressDbr > 50) warn.push('If rates rise 2 points, your payments would be ' + M.formatPercent(r.stressDbr) + ' of income. Banks test for this, so they may lend you less.');
    if (r.ageAtEnd !== null && r.ageAtEnd > 65) warn.push('You would be ' + r.ageAtEnd + ' at the last payment. Many banks want loans repaid around retirement age, so ask about their limit or choose a shorter term.');
    $('r-warn').hidden = warn.length === 0;
    set('r-warn', warn.join(' '));

    last = { r: r, cashRows: cashRows, timeRows: timeRows };
    set('copy-msg', '');
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  function run(strict) {
    clearErrors();
    var r = M.calculate(values());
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
    setTimeout(function () { clearErrors(); showEmpty(); $('price').focus(); }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var r = last.r;
    var lines = ['Home in Dubai: ' + aed(r.price) + ' (' + (r.residency === 'national' ? 'UAE national' : 'expat') + ', ' +
      (r.home === 'first' ? 'first home' : 'second home or investment') + ', ' + (r.stage === 'offplan' ? 'off-plan' : 'ready') + ')',
      'Loan: ' + aed(r.loan) + ' at ' + r.rate + '% over ' + r.years + ' years',
      'Monthly instalment: ' + aed(r.emi),
      'Debt burden: ' + M.formatPercent(r.dbr)];
    last.cashRows.forEach(function (row) { lines.push(row[0] + ': AED ' + row[2]); });
    lines.push('Total cash needed: ' + aed(r.cashNeeded));
    last.timeRows.forEach(function (row) { lines.push(row[0] + ': ' + row[2]); });
    lines.push('Estimate only, not financial advice. The bank\u2019s Key Facts Statement is what counts.');
    var text = lines.join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  });

  if ($('price').value.trim() && $('income').value.trim() && $('rate').value.trim()) run(false);
})();
