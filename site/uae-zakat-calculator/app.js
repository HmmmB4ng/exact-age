/* UI wiring for the zakat calculator. All text is written with textContent. */
(function () {
  'use strict';
  var Z = window.Zakat;
  var form = document.getElementById('zakat-form');
  var FIELDS = ['goldPrice', 'silverPrice', 'cash', 'investments', 'receivables', 'g24', 'g22', 'g21', 'g18', 'worn', 'silver', 'trade', 'resale', 'debts', 'wornRule'];
  var IN_MORE = ['worn', 'wornRule', 'silver', 'trade', 'resale', 'debts'];
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function aed(fils) { return 'AED ' + Z.formatFils(fils); }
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
      if (IN_MORE.indexOf(id) !== -1) $('more').open = true;
      $(id).setAttribute('aria-invalid', 'true');
      set(id + '-error', errors[id]);
      $(id + '-error').hidden = false;
      if (!first) first = id;
    });
    if (first) {
      var el = first === 'wornRule' ? form.querySelector('input[name="wornRule"]') : $(first);
      el.focus();
    }
  }

  function values() {
    var v = { standard: radio('standard'), hawl: radio('hawl'), wornRule: radio('wornRule'), wornKarat: $('wornKarat').value, silverFineness: $('silverFineness').value };
    FIELDS.forEach(function (id) { if (id !== 'wornRule') v[id] = $(id).value; });
    return v;
  }

  function hasInput() {
    return FIELDS.some(function (id) { return id !== 'wornRule' && $(id).value.trim() !== ''; });
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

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

  function g(h) { return Z.formatGrams(h) + ' g'; }

  function render(r) {
    var rows = [];
    if (r.cash) rows.push(['Cash and bank', 'As typed', Z.formatFils(r.cash)]);
    r.goldRows.forEach(function (x) {
      rows.push(['Gold ' + x.karat + 'K', g(x.grams) + ' \u00d7 ' + x.karat + '/24 \u00d7 ' + aed(r.goldPrice), Z.formatFils(x.fils)]);
    });
    if (r.worn.grams) {
      rows.push(['Jewellery worn ' + r.worn.karat + 'K', r.worn.rule === 'count' ? g(r.worn.grams) + ' \u00d7 ' + r.worn.karat + '/24 \u00d7 ' + aed(r.goldPrice) : 'Not counted (your choice)', Z.formatFils(r.worn.counted)]);
    }
    if (r.silver.grams) rows.push(['Silver', g(r.silver.grams) + (r.silver.fineness === '925' ? ' \u00d7 0.925' : '') + ' \u00d7 ' + aed(r.silverPrice), Z.formatFils(r.silver.fils)]);
    if (r.investments) rows.push(['Investments', 'Market value', Z.formatFils(r.investments)]);
    if (r.trade) rows.push(['Goods for sale', 'Selling value', Z.formatFils(r.trade)]);
    if (r.receivables) rows.push(['Owed to you', 'Expected back', Z.formatFils(r.receivables)]);
    if (r.resale) rows.push(['Property to resell', 'Market value', Z.formatFils(r.resale)]);
    if (r.debts) rows.push(['Less debts due now', r.debtsUsed < r.debts ? 'Up to what you own' : 'As typed', '\u2212' + Z.formatFils(r.debtsUsed)]);
    rows.push(['Zakatable wealth', r.above ? 'At or above the nisab' : 'Below the nisab', Z.formatFils(r.net)]);
    fillRows($('b-rows'), rows);

    var std = r.standard === 'gold' ? '85 g gold' : '595 g silver';
    set('b-how', r.above ? '2.5% of ' + aed(r.net) : 'Not due: below nisab');
    set('b-total', Z.formatFils(r.zakat));
    set('r-total', Z.formatFils(r.zakat));
    set('r-assets', aed(r.assets));
    set('r-debts', aed(r.debtsUsed));
    set('r-net', aed(r.net));
    set('r-nisab-label', 'Nisab (' + std + ')');
    set('r-nisab', aed(r.nisab));

    var status = $('r-status');
    if (!r.above) {
      set('r-label', 'Zakat to pay');
      status.className = 'status neutral';
      set('r-status', 'Below the nisab of ' + aed(r.nisab) + ' by ' + aed(r.gap) + '. No zakat al-mal is due on this wealth.');
    } else if (r.hawl === 'no') {
      set('r-label', 'Zakat when your year is complete');
      status.className = 'status warn';
      set('r-status', 'You are above the nisab, but a full Hijri year has not passed. If you are still above it on your zakat date, this is what you would pay, using that day\u2019s values.');
    } else {
      set('r-label', 'Zakat to pay');
      status.className = 'status ok';
      set('r-status', 'Your wealth is above the nisab and a lunar year has passed: zakat of 2.5% is due.');
    }

    var cmp = $('r-compare');
    if (r.other) {
      var o = r.other;
      var oStd = o.standard === 'gold' ? '85 g gold' : '595 g silver';
      cmp.textContent = 'With the ' + o.standard + ' nisab (' + oStd + ' = ' + aed(o.nisab) + '): ' +
        (o.above ? 'zakat would be ' + aed(o.zakat) + '.' : 'no zakat would be due.');
      cmp.hidden = false;
    } else if (!r.above && r.standard === 'gold') {
      cmp.textContent = 'Some scholars use the lower silver nisab. Add the silver price to see that result.';
      cmp.hidden = false;
    } else {
      cmp.hidden = true;
    }

    var warn = [];
    if (r.debtsUsed < r.debts) warn.push('Your debts are more than what you own, so only ' + aed(r.debtsUsed) + ' is taken off.');
    if (r.wornDifference) warn.push('Counting the jewellery you wear would add ' + aed(r.wornDifference) + '.');
    if (r.debts && r.debts >= r.assets / 2 && r.debtsUsed === r.debts) warn.push('Large debt entered. Include only amounts due now, not a whole long-term loan; ask a scholar if unsure.');
    $('r-warn').hidden = warn.length === 0;
    set('r-warn', warn.join(' '));

    last = { r: r, rows: rows };
    set('copy-msg', '');
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  function run(strict) {
    clearErrors();
    var r = Z.calculate(values());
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
  form.addEventListener('input', function () { if (hasInput()) run(false); else { clearErrors(); showEmpty(); } });
  form.addEventListener('change', function () { if (hasInput()) run(false); });
  form.addEventListener('reset', function () {
    setTimeout(function () { clearErrors(); showEmpty(); $('goldPrice').focus(); }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var r = last.r;
    var lines = ['Zakat estimate (UAE, ' + (r.standard === 'gold' ? '85 g gold' : '595 g silver') + ' nisab)'];
    if (r.goldPrice) lines.push('24K gold price used: ' + aed(r.goldPrice) + ' a gram');
    last.rows.forEach(function (row) { lines.push(row[0] + ': AED ' + row[2]); });
    lines.push('Nisab: ' + aed(r.nisab));
    lines.push('Zakat: ' + aed(r.zakat) + (r.above && r.hawl === 'no' ? ' (when a full Hijri year has passed)' : ''));
    lines.push('An aid, not a fatwa. Ask a qualified scholar for your own case.');
    var text = lines.join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  });

  if (hasInput()) run(false);
})();
