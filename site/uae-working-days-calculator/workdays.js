/*
 * UAE working days calculator logic.
 * - Count working days between two dates (both dates included).
 * - Add a number of working days to a start date (the start date itself is not counted).
 * Weekend days are whatever the user picks (default Saturday + Sunday, the UAE federal weekend since 2022).
 * Public holidays come from HOLIDAYS below: confirmed dates from official announcements, plus
 * expected dates for holidays not yet announced (Islamic dates depend on moon sighting).
 * No dependencies, no network. Works in the browser (window.Workdays) and in Node for tests.
 */
(function (root) {
  'use strict';

  var MS_PER_DAY = 86400000;
  var MAX_SPAN_DAYS = 3660;   // about 10 years
  var MAX_ADD = 2500;         // working days
  var DATA_FROM = '2026-01-01';
  var DATA_TO = '2027-12-31';
  var CHECKED = '20 December 2026';

  /*
   * Each entry: first day, number of days, name, status, and which sectors get it.
   * status 'confirmed' = announced by MOHRE (private sector) and/or FAHR (federal government).
   * status 'expected'  = not announced yet; date from the Umm al-Qura calendar and press estimates.
   * Sources are listed on the page.
   */
  var HOLIDAYS = [
    // 2026, all confirmed
    { from: '2026-01-01', days: 1, name: 'New Year\u2019s Day', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2026-03-19', days: 4, name: 'Eid Al Fitr', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2026-05-25', days: 1, name: 'Eid Al Adha break (government only)', status: 'confirmed', sectors: ['federal'] },
    { from: '2026-05-26', days: 1, name: 'Arafat Day', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2026-05-27', days: 3, name: 'Eid Al Adha', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2026-06-15', days: 1, name: 'Hijri New Year', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2026-08-28', days: 1, name: 'Prophet Muhammad\u2019s Birthday (observed)', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2026-12-02', days: 2, name: 'Eid Al Etihad (National Day)', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2026-12-04', days: 1, name: 'National Day break (government only)', status: 'confirmed', sectors: ['federal'] },
    // 2027
    { from: '2027-01-01', days: 1, name: 'New Year\u2019s Day', status: 'confirmed', sectors: ['private', 'federal'] },
    { from: '2027-03-09', days: 3, name: 'Eid Al Fitr', status: 'expected', sectors: ['private', 'federal'] },
    { from: '2027-05-15', days: 1, name: 'Arafat Day', status: 'expected', sectors: ['private', 'federal'] },
    { from: '2027-05-16', days: 3, name: 'Eid Al Adha', status: 'expected', sectors: ['private', 'federal'] },
    { from: '2027-06-06', days: 1, name: 'Hijri New Year', status: 'expected', sectors: ['private', 'federal'] },
    { from: '2027-08-14', days: 1, name: 'Prophet Muhammad\u2019s Birthday', status: 'expected', sectors: ['private', 'federal'] },
    { from: '2027-12-02', days: 2, name: 'Eid Al Etihad (National Day)', status: 'expected', sectors: ['private', 'federal'] }
  ];

  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function isLeapYear(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function daysInMonth(y, m) { return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }

  /** Strictly parse "YYYY-MM-DD". Returns {y,m,d} or null. */
  function parseISODate(str) {
    if (typeof str !== 'string') return null;
    var mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!mt) return null;
    var y = +mt[1], m = +mt[2], d = +mt[3];
    if (y < 1 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
    return { y: y, m: m, d: d };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toISO(d) { return d.y + '-' + pad(d.m) + '-' + pad(d.d); }
  function toUTC(d) { var t = new Date(0); t.setUTCFullYear(d.y, d.m - 1, d.d); return t.getTime(); }
  function fromUTC(ms) { var t = new Date(ms); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; }
  function addDays(d, n) { return fromUTC(toUTC(d) + n * MS_PER_DAY); }
  function dayDiff(a, b) { return Math.round((toUTC(b) - toUTC(a)) / MS_PER_DAY); }
  function weekday(d) { return new Date(toUTC(d)).getUTCDay(); } // 0 = Sunday
  function formatDate(d) { return WEEKDAYS[weekday(d)].slice(0, 3) + ' ' + d.d + ' ' + MONTHS[d.m - 1] + ' ' + d.y; }

  /** Map of ISO date -> holiday entry for one sector ('private' | 'federal'). */
  var cache = {};
  function holidayMap(sector) {
    if (cache[sector]) return cache[sector];
    var map = {};
    HOLIDAYS.forEach(function (h) {
      if (h.sectors.indexOf(sector) === -1) return;
      var first = parseISODate(h.from);
      for (var i = 0; i < h.days; i++) map[toISO(addDays(first, i))] = { name: h.name, status: h.status };
    });
    cache[sector] = map;
    return map;
  }

  /**
   * Settings: { weekend: [bool x7, index 0 = Sunday], fridayHalf: bool, holidays: 'private'|'federal'|'none' }
   * Returns how much one day counts: 0, 0.5 or 1, and why.
   */
  function classify(d, s) {
    var wd = weekday(d);
    if (s.weekend[wd]) return { value: 0, kind: 'weekend' };
    if (s.holidays !== 'none') {
      var h = holidayMap(s.holidays)[toISO(d)];
      if (h) return { value: 0, kind: 'holiday', holiday: h };
    }
    if (s.fridayHalf && wd === 5) return { value: 0.5, kind: 'half' };
    return { value: 1, kind: 'work' };
  }

  function outsideData(a, b) {
    return toISO(a) < DATA_FROM || toISO(b) > DATA_TO;
  }

  /** Holidays in [a, b] for the chosen sector, with whether each one fell on a weekend. */
  function holidaysBetween(a, b, s) {
    if (s.holidays === 'none') return [];
    var out = [];
    var map = holidayMap(s.holidays);
    Object.keys(map).sort().forEach(function (iso) {
      if (iso < toISO(a) || iso > toISO(b)) return;
      var d = parseISODate(iso);
      out.push({ date: d, iso: iso, name: map[iso].name, status: map[iso].status, onWeekend: !!s.weekend[weekday(d)] });
    });
    return out;
  }

  /** Count working days from start to end, both included. */
  function countBetween(start, end, s) {
    var total = dayDiff(start, end) + 1;
    var r = { calendarDays: total, workingDays: 0, weekendDays: 0, holidayDays: 0, halfDays: 0 };
    for (var i = 0; i < total; i++) {
      var c = classify(addDays(start, i), s);
      r.workingDays += c.value;
      if (c.kind === 'weekend') r.weekendDays++;
      else if (c.kind === 'holiday') r.holidayDays++;
      else if (c.kind === 'half') r.halfDays++;
    }
    r.holidays = holidaysBetween(start, end, s);
    r.expectedUsed = r.holidays.some(function (h) { return h.status === 'expected' && !h.onWeekend; });
    r.outsideData = s.holidays !== 'none' && outsideData(start, end);
    return r;
  }

  /**
   * Add n working days after start (start not counted). Returns the date on which the n-th
   * working day is completed. Half days count as 0.5.
   */
  function addWorkingDays(start, n, s) {
    var done = 0, d = start, steps = 0;
    while (done < n) {
      d = addDays(d, 1);
      done += classify(d, s).value;
      if (++steps > MAX_SPAN_DAYS * 2) return null; // only if every weekday is a weekend
    }
    var r = countBetween(addDays(start, 1), d, s);
    r.end = d;
    return r;
  }

  /** Validate form strings. Returns {ok:true, ...} or {ok:false, field, message}. */
  function validate(raw) {
    if (!raw.weekend || raw.weekend.filter(Boolean).length === 7) {
      return { ok: false, field: 'days', message: 'Leave at least one working day in the week.' };
    }
    var settings = { weekend: raw.weekend.slice(), fridayHalf: !!raw.fridayHalf && !raw.weekend[5], holidays: raw.holidays || 'private' };
    if (['private', 'federal', 'none'].indexOf(settings.holidays) === -1) settings.holidays = 'private';

    if (!raw.start) return { ok: false, field: 'start', message: 'Enter a start date.' };
    var start = parseISODate(raw.start);
    if (!start) return { ok: false, field: 'start', message: 'That start date does not exist. Check the day, month and year.' };
    if (start.y < 1970 || start.y > 2100) return { ok: false, field: 'start', message: 'Please choose a date between 1970 and 2100.' };

    if (raw.mode === 'add') {
      var txt = String(raw.count || '').trim();
      if (!txt) return { ok: false, field: 'count', message: 'Enter how many working days to add.' };
      if (!/^\d+(\.5)?$/.test(txt)) return { ok: false, field: 'count', message: 'Use a whole number such as 30 (or a half, such as 2.5).' };
      var n = parseFloat(txt);
      if (n <= 0) return { ok: false, field: 'count', message: 'Enter a number of working days above 0.' };
      if (n > MAX_ADD) return { ok: false, field: 'count', message: 'Please enter ' + MAX_ADD + ' working days or fewer.' };
      return { ok: true, mode: 'add', start: start, count: n, settings: settings };
    }

    if (!raw.end) return { ok: false, field: 'end', message: 'Enter an end date.' };
    var end = parseISODate(raw.end);
    if (!end) return { ok: false, field: 'end', message: 'That end date does not exist. Check the day, month and year.' };
    if (dayDiff(start, end) < 0) return { ok: false, field: 'end', message: 'The end date must be on or after the start date.' };
    if (dayDiff(start, end) > MAX_SPAN_DAYS) return { ok: false, field: 'end', message: 'Please choose a period of 10 years or less.' };
    return { ok: true, mode: 'count', start: start, end: end, settings: settings };
  }

  var api = {
    HOLIDAYS: HOLIDAYS, DATA_FROM: DATA_FROM, DATA_TO: DATA_TO, CHECKED: CHECKED,
    parseISODate: parseISODate, toISO: toISO, addDays: addDays, dayDiff: dayDiff, weekday: weekday,
    formatDate: formatDate, classify: classify, holidaysBetween: holidaysBetween,
    countBetween: countBetween, addWorkingDays: addWorkingDays, validate: validate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Workdays = api;
})(this);
