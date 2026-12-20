/*
 * Age calculation logic. No dependencies, no network.
 * Works in the browser (window.AgeCalc) and in Node (module.exports) for tests.
 *
 * All dates are plain calendar dates {y, m, d} (m = 1..12). Day counts use UTC
 * internally so daylight-saving changes can never shift a result by a day.
 */
(function (root) {
  'use strict';

  var MS_PER_DAY = 86400000;

  function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }

  function daysInMonth(y, m) {
    return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }

  /** Strictly parse "YYYY-MM-DD". Returns {y,m,d} or null (rejects 2023-02-30 etc). */
  function parseISODate(str) {
    if (typeof str !== 'string') return null;
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return null;
    var y = +match[1], m = +match[2], d = +match[3];
    if (y < 1 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
    return { y: y, m: m, d: d };
  }

  function toISO(date) {
    function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
    return pad(date.y, 4) + '-' + pad(date.m, 2) + '-' + pad(date.d, 2);
  }

  /** The user's own calendar date right now, in their device time zone. */
  function todayLocal(now) {
    now = now || new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  }

  function dayNumber(date) {
    var t = new Date(0);
    t.setUTCFullYear(date.y, date.m - 1, date.d); // setUTCFullYear handles years < 100 correctly
    return Math.round(t.getTime() / MS_PER_DAY);
  }

  function compare(a, b) {
    return dayNumber(a) - dayNumber(b);
  }

  /**
   * Add whole months to a date, clamping to the last day of the target month.
   * Jan 31 + 1 month = Feb 28 (or 29). Always measured from the original date.
   */
  function addMonths(date, months) {
    var total = date.y * 12 + (date.m - 1) + months;
    var y = Math.floor(total / 12);
    var m = (total % 12) + 1;
    return { y: y, m: m, d: Math.min(date.d, daysInMonth(y, m)) };
  }

  /** Weekday name for a calendar date (computed in UTC so it never shifts). */
  function weekday(date) {
    var t = new Date(0);
    t.setUTCFullYear(date.y, date.m - 1, date.d);
    return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][t.getUTCDay()];
  }

  /**
   * Exact age from birth to asOf (both inclusive calendar dates).
   * Rule: count the largest number of whole months that fit, then the leftover days.
   * A Feb 29 birthday counts as Feb 28 in non-leap years.
   */
  function ageBetween(birth, asOf) {
    if (compare(asOf, birth) < 0) throw new RangeError('asOf is before birth');
    var months = (asOf.y - birth.y) * 12 + (asOf.m - birth.m);
    if (compare(addMonths(birth, months), asOf) > 0) months -= 1;
    var anchor = addMonths(birth, months);
    return {
      years: Math.floor(months / 12),
      months: months % 12,
      days: dayNumber(asOf) - dayNumber(anchor),
      totalMonths: months,
      totalDays: dayNumber(asOf) - dayNumber(birth),
      totalWeeks: Math.floor((dayNumber(asOf) - dayNumber(birth)) / 7)
    };
  }

  /** Next birthday on or after asOf. isToday is true if asOf is a birthday. */
  function nextBirthday(birth, asOf) {
    var age = ageBetween(birth, asOf);
    var thisOne = addMonths(birth, age.years * 12);
    if (compare(thisOne, asOf) === 0 && age.years > 0) {
      return { date: thisOne, daysUntil: 0, turning: age.years, isToday: true };
    }
    var next = addMonths(birth, (age.years + 1) * 12);
    return {
      date: next,
      daysUntil: dayNumber(next) - dayNumber(asOf),
      turning: age.years + 1,
      isToday: false
    };
  }

  /** Hijri (Umm al-Qura) date parts via the browser's built-in Intl. Null if unsupported. */
  function hijriParts(date) {
    try {
      var fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC'
      });
      if (fmt.resolvedOptions().calendar !== 'islamic-umalqura') return null;
      var t = new Date(0);
      t.setUTCFullYear(date.y, date.m - 1, date.d);
      var out = {};
      fmt.formatToParts(t).forEach(function (p) {
        if (p.type === 'year' || p.type === 'month' || p.type === 'day') out[p.type] = parseInt(p.value, 10);
      });
      if (!out.year || !out.month || !out.day) return null;
      return { y: out.year, m: out.month, d: out.day };
    } catch (e) {
      return null;
    }
  }

  var HIJRI_MONTHS = ['Muharram', 'Safar', "Rabi' al-awwal", "Rabi' al-thani", 'Jumada al-awwal',
    'Jumada al-thani', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qi'dah", 'Dhu al-Hijjah'];

  /** Completed Hijri years between two Gregorian dates, plus the Hijri birth date. */
  function hijriAge(birth, asOf) {
    var hb = hijriParts(birth), ht = hijriParts(asOf);
    if (!hb || !ht) return null;
    var years = ht.y - hb.y;
    if (ht.m < hb.m || (ht.m === hb.m && ht.d < hb.d)) years -= 1;
    return {
      years: years,
      birth: hb,
      birthLabel: hb.d + ' ' + HIJRI_MONTHS[hb.m - 1] + ' ' + hb.y + ' AH'
    };
  }

  var MIN_YEAR = 1900;

  /**
   * Validate the form. Returns {ok:true, birth, asOf} or {ok:false, field, message}.
   */
  function validate(birthStr, asOfStr, today) {
    if (!birthStr) return { ok: false, field: 'birth', message: 'Enter your date of birth.' };
    var birth = parseISODate(birthStr);
    if (!birth) return { ok: false, field: 'birth', message: 'That date does not exist. Check the day and month.' };
    var asOf = asOfStr ? parseISODate(asOfStr) : today;
    if (!asOf) return { ok: false, field: 'asof', message: 'The "age on" date does not exist. Check the day and month.' };
    if (birth.y < MIN_YEAR) return { ok: false, field: 'birth', message: 'Please enter a year from ' + MIN_YEAR + ' onward.' };
    if (compare(birth, today) > 0) {
      return { ok: false, field: 'birth', message: 'Date of birth cannot be in the future.' };
    }
    if (compare(asOf, birth) < 0) {
      return { ok: false, field: 'asof', message: 'The "age on" date must be on or after the date of birth.' };
    }
    if (asOf.y > 9999) return { ok: false, field: 'asof', message: 'Please choose an earlier "age on" date.' };
    return { ok: true, birth: birth, asOf: asOf };
  }

  var api = {
    isLeapYear: isLeapYear, daysInMonth: daysInMonth, parseISODate: parseISODate, toISO: toISO,
    todayLocal: todayLocal, compare: compare, addMonths: addMonths, weekday: weekday,
    ageBetween: ageBetween, nextBirthday: nextBirthday, hijriParts: hijriParts, hijriAge: hijriAge,
    validate: validate, MIN_YEAR: MIN_YEAR
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgeCalc = api;
})(this);
