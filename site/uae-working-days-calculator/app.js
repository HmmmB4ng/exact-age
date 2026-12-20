/* UI wiring for the working days calculator. All text is written with textContent. */
(function () {
  'use strict';
  var W = window.Workdays;
  var form = document.getElementById('w-form');
  var FIELDS = ['start', 'end', 'count', 'days'];
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var ORDER = [1, 2, 3, 4, 5, 6, 0];

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function fmtNum(n) { return (Math.round(n * 2) / 2).toLocaleString('en'); }
  function plural(n, one, many) { return fmtNum(n) + ' ' + (n === 1 ? one : many); }
  function mode() { return form.querySelector('input[name=mode]:checked').value; }

  function todayISO() {
    var t = new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  }

  function weekend() {
    var w = [false, false, false, false, false, false, false];
    form.querySelectorAll('input[name=off]').forEach(function (c) { if (c.checked) w[+c.value] = true; });
    return w;
  }

  function updateWeek() {
    var w = weekend();
    var off = ORDER.filter(function (i) { return w[i]; }).map(function (i) { return DAY_NAMES[i]; });
    var text = off.length === 0 ? 'none' : off.length === 1 ? off[0] + ' only' : off.slice(0, -1).join(', ') + ' and ' + off[off.length - 1];
    var half = $('fri-half');
    half.disabled = w[5];
    if (w[5]) half.checked = false;
    if (half.checked) text += ', Friday half day';
    set('week-summary', text);
  }

  function updateMode() {
    var add = mode() === 'add';
    $('end-field').hidden = add;
    $('count-field').hidden = !add;
    var hint = $('start-hint');
    hint.textContent = add ? hint.getAttribute('data-add') : hint.getAttribute('data-count');
    set('go', add ? 'Find the date' : 'Count working days');
    clearErrors();
    showEmpty();
  }

  function clearErrors() {
    FIELDS.forEach(function (f) {
      var el = $(f + '-error');
      el.hidden = true;
      el.textContent = '';
      var input = $(f);
      if (input) input.removeAttribute('aria-invalid');
    });
  }

  function showError(field, message) {
    var target = field === 'days' ? form.querySelector('input[name=off]') : $(field);
    var det = target.closest('details');
    if (det) det.open = true;
    if (field !== 'days') target.setAttribute('aria-invalid', 'true');
    $(field + '-error').textContent = message;
    $(field + '-error').hidden = false;
    target.focus();
  }

  function showEmpty() { $('empty').hidden = false; $('filled').hidden = true; }

  function holidayRows(list) {
    var body = $('r-rows');
    body.textContent = '';
    list.forEach(function (h) {
      var tr = document.createElement('tr');
      var td1 = document.createElement('td');
      td1.textContent = W.formatDate(h.date);
      var td2 = document.createElement('td');
      td2.textContent = h.name;
      if (h.status === 'expected') {
        var tag = document.createElement('span');
        tag.className = 'tag exp';
        tag.textContent = 'Expected';
        td2.appendChild(document.createTextNode(' '));
        td2.appendChild(tag);
      }
      var td3 = document.createElement('td');
      td3.textContent = h.onWeekend ? 'On weekend' : 'Day off';
      tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3);
      body.appendChild(tr);
    });
    $('r-table').hidden = list.length === 0;
  }

  function render(v, r) {
    var s = v.settings;
    if (v.mode === 'add') {
      set('r-label', fmtNum(v.count) + ' working ' + (v.count === 1 ? 'day' : 'days') + ' after ' + W.formatDate(v.start));
      set('r-big', W.formatDate(r.end));
      set('r-status', 'Counting from the next day, working day number ' + fmtNum(v.count) + ' is ' + W.formatDate(r.end) + ', ' + plural(r.calendarDays, 'calendar day', 'calendar days') + ' after your start date.');
    } else {
      set('r-label', 'Working days, ' + W.formatDate(v.start) + ' to ' + W.formatDate(v.end));
      set('r-big', fmtNum(r.workingDays));
      set('r-status', plural(r.workingDays, 'working day', 'working days') + ' out of ' + plural(r.calendarDays, 'calendar day', 'calendar days') + ', counting both dates.');
    }
    set('r-cal', fmtNum(r.calendarDays));
    set('r-weekend', fmtNum(r.weekendDays));
    set('r-hol', s.holidays === 'none' ? 'Not skipped' : fmtNum(r.holidayDays));
    set('r-half', s.fridayHalf ? fmtNum(r.halfDays) : 'None');
    holidayRows(r.holidays);

    var warn = [];
    if (r.expectedUsed) warn.push('Some holidays in this period are expected dates. They may move by a day or two once officially announced.');
    if (r.outsideData) warn.push('Public holidays are only included for 2026 and 2027. Days outside those years skip weekends only.');
    $('r-warn').hidden = warn.length === 0;
    set('r-warn', warn.join(' '));

    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors();
    var dateFields = mode() === 'add' ? ['start'] : ['start', 'end'];
    var bad = dateFields.filter(function (f) { return $(f).validity && $(f).validity.badInput; });
    if (bad.length) { showEmpty(); return showError(bad[0], 'That date is incomplete or does not exist. Check the day, month and year.'); }

    var v = W.validate({
      mode: mode(), start: $('start').value, end: $('end').value, count: $('count').value,
      weekend: weekend(), fridayHalf: $('fri-half').checked, holidays: $('holidays').value
    });
    if (!v.ok) { showEmpty(); return showError(v.field, v.message); }
    var r = v.mode === 'add' ? W.addWorkingDays(v.start, v.count, v.settings) : W.countBetween(v.start, v.end, v.settings);
    render(v, r);
    if (window.matchMedia('(max-width: 819px)').matches) $('result').scrollIntoView({ block: 'start' });
  });

  form.addEventListener('reset', function () {
    setTimeout(function () {
      $('start').value = todayISO();
      updateMode();
      updateWeek();
      $('start').focus();
    }, 0);
  });

  form.querySelectorAll('input[name=mode]').forEach(function (r) { r.addEventListener('change', updateMode); });
  form.querySelectorAll('input[name=off]').forEach(function (c) { c.addEventListener('change', updateWeek); });
  $('fri-half').addEventListener('change', updateWeek);

  if (!$('start').value) $('start').value = todayISO();
  updateMode();
  updateWeek();
})();
