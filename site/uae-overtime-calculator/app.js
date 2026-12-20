/* UI wiring for the overtime calculator. All text is written with textContent. */
(function () {
  'use strict';
  var O = window.Overtime;
  var form = document.getElementById('o-form');
  var FIELDS = { basic: 'basic', dayHours: 'day-hours', nightHours: 'night-hours', restDays: 'rest-days', holidayDays: 'holiday-days' };
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function aed(fils) { return O.formatFils(fils); }

  function clearErrors() {
    Object.keys(FIELDS).forEach(function (k) {
      var id = FIELDS[k];
      $(id + '-error').hidden = true;
      $(id + '-error').textContent = '';
      $(id).removeAttribute('aria-invalid');
    });
  }

  function showErrors(errors) {
    var first = null;
    Object.keys(FIELDS).forEach(function (k) {
      if (!errors[k]) return;
      var id = FIELDS[k];
      $(id).setAttribute('aria-invalid', 'true');
      set(id + '-error', errors[k]);
      $(id + '-error').hidden = false;
      if (!first) first = id;
    });
    if (first === 'rest-days' || first === 'holiday-days') $('days-more').open = true;
    if (first) $(first).focus();
  }

  function values() {
    return {
      basic: $('basic').value, dayHours: $('day-hours').value, nightHours: $('night-hours').value,
      restDays: $('rest-days').value, holidayDays: $('holiday-days').value, shift: $('shift').checked
    };
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

  function rowsFor(r) {
    var hourly = aed(r.hourly), daily = aed(r.daily), rows = [];
    var L = r.lines;
    var plural = function (n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); };
    if (L.day.units) rows.push(['Overtime, +25%', O.formatHours(L.day.units) + ' h \u00d7 ' + hourly + ' \u00d7 125%', L.day.fils]);
    if (L.night.units) rows.push([r.shift ? 'Night overtime (shift), +25%' : 'Night overtime, +50%', O.formatHours(L.night.units) + ' h \u00d7 ' + hourly + ' \u00d7 ' + L.night.rate + '%', L.night.fils]);
    if (L.rest.units) rows.push(['Rest days worked', plural(L.rest.units, 'day') + ' \u00d7 ' + daily + ' \u00d7 150%', L.rest.fils]);
    if (L.holiday.units) rows.push(['Public holidays worked', plural(L.holiday.units, 'day') + ' \u00d7 ' + daily + ' \u00d7 150%', L.holiday.fils]);
    return rows;
  }

  function render(r) {
    set('r-total', aed(r.total));
    set('r-hourly', 'AED ' + aed(r.hourly));
    set('r-daily', 'AED ' + aed(r.daily));
    var parts = [];
    if (r.overtimeHours) parts.push(O.formatHours(r.overtimeHours) + ' overtime hour' + (r.overtimeHours === 100 ? '' : 's'));
    var days = r.lines.rest.units + r.lines.holiday.units;
    if (days) parts.push(days + ' extra day' + (days === 1 ? '' : 's'));
    set('r-status', 'At least AED ' + aed(r.total) + ' for ' + parts.join(' and ') + ', on top of your normal salary.');

    var body = $('r-rows');
    while (body.firstChild) body.removeChild(body.firstChild);
    last = { r: r, rows: rowsFor(r) };
    last.rows.forEach(function (row) {
      var tr = document.createElement('tr');
      var th = document.createElement('th'); th.scope = 'row'; th.textContent = row[0];
      var td1 = document.createElement('td'); td1.textContent = row[1];
      var td2 = document.createElement('td'); td2.textContent = aed(row[2]);
      tr.appendChild(th); tr.appendChild(td1); tr.appendChild(td2);
      body.appendChild(tr);
    });
    set('r-sum', aed(r.total));

    var warn = '';
    if (r.warnings.indexOf('limit') !== -1) {
      warn = 'More than ' + O.MONTH_LIMIT_HOURS + ' overtime hours. If this is one month, it is over the legal limit of 2 hours a day, which is allowed only to prevent a serious loss. You are still owed pay for the hours you worked.';
    }
    $('r-warn').hidden = warn === '';
    set('r-warn', warn);
    set('copy-msg', '');
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  // strict = true on submit: show errors. While typing, only update when everything is valid.
  function run(strict) {
    clearErrors();
    var r = O.calculate(values());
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
  Object.keys(FIELDS).forEach(function (k) { $(FIELDS[k]).addEventListener('input', function () { run(false); }); });
  $('shift').addEventListener('change', function () { run(false); });

  form.addEventListener('reset', function () {
    setTimeout(function () { clearErrors(); showEmpty(); $('basic').focus(); }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var lines = ['Monthly basic salary: AED ' + aed(last.r.basic), 'Hourly basic wage (basic / 30 / 8): AED ' + aed(last.r.hourly)];
    last.rows.forEach(function (row) { lines.push(row[0] + ': ' + row[1] + ' = AED ' + aed(row[2])); });
    lines.push('Minimum overtime pay: AED ' + aed(last.r.total));
    var text = lines.join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  });

  if ($('basic').value.trim() !== '') run(false);
})();
