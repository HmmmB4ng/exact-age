/* UI wiring for the gratuity calculator. All user text is written with textContent. */
(function () {
  'use strict';
  var G = window.Gratuity;
  var form = document.getElementById('g-form');
  var fields = { start: 'start', last: 'last', basic: 'basic', unpaid: 'unpaid' };
  var money = new Intl.NumberFormat('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var num = new Intl.NumberFormat('en', { maximumFractionDigits: 4 });

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function clearErrors() {
    Object.keys(fields).forEach(function (f) {
      $(f).removeAttribute('aria-invalid');
      $(f + '-error').hidden = true;
      $(f + '-error').textContent = '';
    });
  }

  function showError(field, message) {
    var input = $(field);
    var det = input.closest('details');
    if (det) det.open = true;
    input.setAttribute('aria-invalid', 'true');
    $(field + '-error').textContent = message;
    $(field + '-error').hidden = false;
    input.focus();
  }

  function showEmpty() { $('empty').hidden = false; $('filled').hidden = true; }

  function serviceText(s) {
    var parts = [];
    if (s.years) parts.push(plural(s.years, 'year', 'years'));
    if (s.months) parts.push(plural(s.months, 'month', 'months'));
    if (s.days || !parts.length) parts.push(plural(s.days, 'day', 'days'));
    return parts.join(', ');
  }

  function render(input, r) {
    set('r-total', money.format(r.total));
    set('r-total2', money.format(r.total));
    set('r-service', serviceText(r.service));
    set('r-daily', 'AED ' + money.format(r.dailyWage));
    set('r-unpaid', r.unpaidDays ? plural(r.unpaidDays, 'day', 'days') : 'None');
    set('r-cap', 'AED ' + money.format(r.cap));

    var status = $('r-status');
    if (!r.eligible) {
      status.className = 'status warn';
      set('r-status', 'Not eligible yet: the law requires at least one full year of continuous service. Counted so far: ' + serviceText(r.service) + '.');
      $('r-table').hidden = true;
    } else {
      status.className = 'status ok';
      set('r-status', r.capped ? 'Eligible. Your amount reached the legal maximum of two years\u2019 basic salary.' : 'Eligible: you have at least one year of service.');
      $('r-table').hidden = false;
      var daily = money.format(r.dailyWage);
      set('r-first-sum', '21 days \u00d7 AED ' + daily + ' \u00d7 ' + num.format(+r.firstYears.toFixed(4)) + ' yrs');
      set('r-first', money.format(r.firstAmount));
      $('row-later').hidden = r.laterYears <= 0;
      set('r-later-sum', '30 days \u00d7 AED ' + daily + ' \u00d7 ' + num.format(+r.laterYears.toFixed(4)) + ' yrs');
      set('r-later', money.format(r.laterAmount));
      $('row-cap').hidden = !r.capped;
      set('r-capamt', '\u2212' + money.format(r.uncapped - r.total));
    }
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors();
    var badInput = ['start', 'last'].filter(function (f) { return $(f).validity && $(f).validity.badInput; });
    if (badInput.length) {
      showEmpty();
      return showError(badInput[0], 'That date is incomplete or does not exist. Check the day, month and year.');
    }
    var res = G.validate({ start: $('start').value, lastDay: $('last').value, basic: $('basic').value, unpaid: $('unpaid').value });
    if (!res.ok) { showEmpty(); return showError(res.field, res.message); }
    render(res.input, G.calculate(res.input));
    if (window.matchMedia('(max-width: 819px)').matches) $('result').scrollIntoView({ block: 'start' });
  });

  form.addEventListener('reset', function () {
    clearErrors();
    showEmpty();
    setTimeout(function () { $('start').focus(); }, 0);
  });
})();
