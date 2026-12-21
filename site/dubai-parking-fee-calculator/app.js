/* UI wiring for the Dubai parking fee calculator. All text is written with textContent. */
(function () {
  'use strict';
  var P = window.Parking;
  var form = document.getElementById('parking-form');
  var FIELDS = ['zone', 'start', 'duration', 'trips'];
  var GROUPS = { std: 'Standard zones', prem: 'Premium zones (P)', area: 'Areas with their own prices', mscp: 'Multi-storey car parks' };
  var WARN = {
    roadside4h: 'Roadside spaces usually allow at most 4 hours in one go. For a longer stay, use a car park (B, D) or a multi-storey car park.',
    event4h: 'Parkin publishes the zone X event rate for up to 4 hours.',
    midnight: 'Your stay runs past midnight. The next day is treated as the same kind of day.',
    holiday24h: 'Holiday rules for 24-hour zones and Business Bay can differ. Check the RTA or Parkin announcement for the holiday.',
    ramadan: 'Ramadan timings from 2026. The RTA announces them each year; peak hours in Ramadan may differ.'
  };
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function aed(fils) { return 'AED ' + P.formatFils(fils); }
  function radio(name) { var c = form.querySelector('input[name="' + name + '"]:checked'); return c ? c.value : ''; }

  // Zone list, grouped.
  (function buildZones() {
    var sel = $('zone');
    Object.keys(GROUPS).forEach(function (g) {
      var og = document.createElement('optgroup');
      og.label = GROUPS[g];
      P.ZONES.forEach(function (z) {
        if (z.group !== g) return;
        var o = document.createElement('option');
        o.value = z.code;
        o.textContent = z.mscp ? z.name : P.label(z) + ': ' + z.name;
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
  })();

  // Durations: 30 min to 24 h.
  (function buildDurations() {
    var sel = $('duration');
    for (var m = 30; m <= 1440; m += 30) {
      if (m > 720 && m % 60) continue;
      var o = document.createElement('option');
      o.value = String(m);
      o.textContent = P.fmtDur(m);
      if (m === 60) o.selected = true;
      sel.appendChild(o);
    }
  })();

  // Defaults: now, in Dubai time.
  function dubaiNow() {
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return { day: o.weekday, h: +o.hour, m: +o.minute };
    } catch (e) {
      var d = new Date();
      return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()], h: d.getHours(), m: d.getMinutes() };
    }
  }
  function setDefaults() {
    var n = dubaiNow();
    var mins = n.h * 60 + n.m - (n.m % 30);
    $('start').value = String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
    form.querySelector('input[name="day"][value="' + (n.day === 'Sun' ? 'sunday' : 'weekday') + '"]').checked = true;
    $('duration').value = '60';
    syncEvent();
  }

  function syncEvent() {
    var isX = $('zone').value === 'X';
    $('event').disabled = !isX;
    if (!isX) $('event').checked = false;
  }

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
      if (id === 'trips') $('more').open = true;
      $(id).setAttribute('aria-invalid', 'true');
      set(id + '-error', errors[id]);
      $(id + '-error').hidden = false;
      if (!first) first = id;
    });
    if (first) $(first).focus();
  }

  function values() {
    return {
      zone: $('zone').value, start: $('start').value, duration: $('duration').value, day: radio('day'),
      ramadan: $('ramadan').checked, sms: $('sms').checked, event: $('event').checked, trips: $('trips').value
    };
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

  function span(text, cls) { var s = document.createElement('span'); s.className = cls; s.textContent = text; return s; }

  function timeRange(a, b) { return P.fmtTime(a) + '\u2013' + P.fmtTime(b) + (b > 1440 ? ' (next day)' : ''); }

  function render(r) {
    var tbody = $('b-rows');
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    var lines = [];
    r.rows.forEach(function (row) {
      var tr = document.createElement('tr');
      var th = document.createElement('th');
      th.scope = 'row';
      th.textContent = timeRange(row.from, row.to);
      if (row.band === 'peak' || row.band === 'nonpeak') th.appendChild(span(row.band === 'peak' ? 'peak' : 'non-peak', 'band ' + row.band));
      var td1 = document.createElement('td');
      td1.textContent = row.how + (row.mixed ? '. At the other rate: ' + aed(row.alt) : '');
      var td2 = document.createElement('td');
      td2.textContent = P.formatFils(row.cost);
      tr.appendChild(th); tr.appendChild(td1); tr.appendChild(td2);
      tbody.appendChild(tr);
      lines.push(timeRange(row.from, row.to) + ': ' + row.how + ', ' + aed(row.cost));
    });
    if (r.sms) {
      var tr = document.createElement('tr');
      var th = document.createElement('th'); th.scope = 'row'; th.textContent = 'SMS fee';
      var td1 = document.createElement('td'); td1.textContent = r.ticketCount + ' \u00d7 30 fils';
      var td2 = document.createElement('td'); td2.textContent = P.formatFils(r.sms);
      tr.appendChild(th); tr.appendChild(td1); tr.appendChild(td2);
      tbody.appendChild(tr);
      lines.push('SMS fee: ' + aed(r.sms));
    }
    $('b-table').hidden = r.rows.length === 0;
    set('b-how', r.ticketCount ? r.ticketCount + (r.ticketCount > 1 ? ' tickets' : ' ticket') : '');
    set('b-total', P.formatFils(r.total));

    set('r-total', P.formatFils(r.total));
    set('r-zone', r.zone.mscp ? 'Multi-storey' : r.code);
    set('r-stay', timeRange(r.start, r.end));
    set('r-paid', P.fmtDur(r.paidMinutes).replace(/^0 min$/, 'None'));
    set('r-free', r.freeMinutes ? P.fmtDur(r.freeMinutes) : 'None');

    var status = $('r-status');
    if (r.total === 0) {
      set('r-label', 'Parking fee');
      status.className = 'status ok';
      set('r-status', r.day === 'weekday' ? 'Free: your whole stay is outside the paid hours of this zone.' : 'Free: this zone does not charge on ' + (r.day === 'sunday' ? 'Sundays.' : 'public holidays.'));
    } else if (r.mixed) {
      set('r-label', 'Parking fee (estimate)');
      status.className = 'status warn';
      set('r-status', 'Between ' + aed(r.low) + ' and ' + aed(r.high) + ': your ticket runs across a peak-hour change (8 AM, 10 AM, 4 PM or 8 PM). This uses the rate when it starts; the Parkin app shows the exact price.');
    } else {
      set('r-label', 'Parking fee');
      status.className = 'status ok';
      set('r-status', r.freeMinutes ? 'You pay for ' + P.fmtDur(r.paidMinutes) + '; the other ' + P.fmtDur(r.freeMinutes) + ' are free.' : 'Price includes 5% VAT.');
    }

    var month = $('r-month');
    if (r.trips) {
      month.textContent = r.trips + (r.trips === 1 ? ' time' : ' times') + ' a week: about ' + aed(r.perMonth) + ' a month, ' + aed(r.perYear) + ' a year.';
      month.hidden = false;
    } else month.hidden = true;

    var warn = r.warnings.map(function (w) { return WARN[w]; }).filter(Boolean);
    $('r-warn').hidden = warn.length === 0;
    set('r-warn', warn.join(' '));

    last = { r: r, lines: lines };
    set('copy-msg', '');
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  function run(strict) {
    clearErrors();
    var r = P.calculate(values());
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
  form.addEventListener('input', function () { syncEvent(); if ($('zone').value) run(false); else { clearErrors(); showEmpty(); } });
  form.addEventListener('change', function () { syncEvent(); if ($('zone').value) run(false); });
  form.addEventListener('reset', function () {
    setTimeout(function () { clearErrors(); setDefaults(); showEmpty(); $('zone').focus(); }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var r = last.r;
    var head = 'Dubai parking, zone ' + (r.zone.mscp ? 'multi-storey' : r.code) + ', ' + timeRange(r.start, r.end) + ' (' + P.fmtDur(r.duration) + ')';
    var text = [head].concat(last.lines, ['Total: ' + aed(r.total) + (r.mixed ? ' (' + aed(r.low) + ' to ' + aed(r.high) + ')' : '') + ' incl. 5% VAT',
      'Estimate from Parkin\u2019s published tariffs. The sign and the Parkin app show the actual price.']).join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  });

  setDefaults();
  if ($('zone').value) run(false);
})();
