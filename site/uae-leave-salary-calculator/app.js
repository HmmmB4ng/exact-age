/* UI wiring for the leave salary calculator. All text is written with textContent. */
(function () {
  'use strict';
  var L = window.Leave;
  var form = document.getElementById('l-form');
  var FIELDS = ['start', 'last', 'basic', 'taken'];
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function aed(fils) { return L.formatFils(fils); }
  function days(h) { return L.formatDays(h); }
  function plural(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }

  function today() {
    var t = new Date();
    return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
  }
  function iso(d) { return d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0'); }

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
      $(id).setAttribute('aria-invalid', 'true');
      set(id + '-error', errors[id]);
      $(id + '-error').hidden = false;
      if (!first) first = id;
    });
    if (first) $(first).focus();
  }

  function values() {
    return { start: $('start').value, last: $('last').value, basic: $('basic').value, taken: $('taken').value, today: today() };
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

  function serviceText(s) {
    var parts = [];
    if (s.years) parts.push(plural(s.years, 'year'));
    if (s.months) parts.push(plural(s.months, 'month'));
    if (s.days || !parts.length) parts.push(plural(s.days, 'day'));
    return parts.join(', ');
  }

  function rowsFor(r) {
    var s = r.service, rows = [];
    if (r.band === 'first-year') {
      rows.push(['Leave earned', plural(s.months, 'month') + ' \u00d7 2 days', days(r.earned) + ' days']);
    } else if (r.band === 'full') {
      var how = plural(s.years, 'year') + ' \u00d7 30';
      if (s.months) how += ' + ' + s.months + ' \u00d7 2.5';
      if (s.days) how += ' + 30 \u00d7 ' + s.days + '/365';
      rows.push(['Leave earned', how, days(r.earned) + ' days']);
    } else {
      rows.push(['Leave earned', 'Under 6 months', '0 days']);
    }
    rows.push(['Leave taken', 'You entered', (r.taken ? '\u2212' : '') + days(r.taken) + ' days']);
    rows.push(['Unused balance', '', days(r.balance) + ' days']);
    rows.push(['Daily basic wage', 'AED ' + aed(r.basic) + ' \u00f7 30', 'AED ' + aed(r.daily)]);
    return rows;
  }

  function render(r) {
    set('r-total', aed(r.payout));
    set('r-balance', days(r.balance) + ' days');
    set('r-service', serviceText(r.service));
    var status = $('r-status');
    if (r.band === 'under6') {
      status.className = 'status warn';
      set('r-status', 'No annual leave is due yet. The law gives leave once service passes 6 months.');
    } else {
      status.className = 'status ok';
      set('r-status', days(r.balance) + ' unused days \u00d7 AED ' + aed(r.daily) + ' a day = AED ' + aed(r.payout) + ' if you leave on this date.');
    }

    var body = $('r-rows');
    while (body.firstChild) body.removeChild(body.firstChild);
    last = { r: r, rows: rowsFor(r) };
    last.rows.forEach(function (row) {
      var tr = document.createElement('tr');
      var th = document.createElement('th'); th.scope = 'row'; th.textContent = row[0];
      var td1 = document.createElement('td'); td1.textContent = row[1];
      var td2 = document.createElement('td'); td2.textContent = row[2];
      tr.appendChild(th); tr.appendChild(td1); tr.appendChild(td2);
      body.appendChild(tr);
    });

    var warn = [];
    if (r.notes.indexOf('carry') !== -1) warn.push('Your balance is more than one year\u2019s leave. Carrying leave forward needs your employer\u2019s approval, and the rules allow at most half a year\u2019s leave (15 days) into the next year. If older leave was carried beyond that, ask MOHRE how it applies to you.');
    if (r.notes.indexOf('future') !== -1) warn.push('This date is in the future, so the result assumes you keep working until then and take no more leave.');
    $('r-warn').hidden = warn.length === 0;
    set('r-warn', warn.join(' '));
    set('copy-msg', '');
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  // strict = true on submit: show errors. While typing, only update when everything is valid.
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
  FIELDS.forEach(function (id) {
    $(id).addEventListener('input', function () { run(false); });
    $(id).addEventListener('change', function () { run(false); });
  });
  $('use-today').addEventListener('click', function () { $('last').value = iso(today()); run(false); });

  form.addEventListener('reset', function () {
    setTimeout(function () { clearErrors(); showEmpty(); $('start').focus(); }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var r = last.r;
    var lines = ['Service: ' + serviceText(r.service)];
    last.rows.forEach(function (row) { lines.push(row[0] + ': ' + (row[1] ? row[1] + ' = ' : '') + row[2]); });
    lines.push('Estimated pay for unused leave (basic wage): AED ' + aed(r.payout));
    var text = lines.join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  });

  if ($('start').value && $('last').value && $('basic').value.trim() !== '') run(false);
})();
