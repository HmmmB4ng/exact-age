/*
 * UAE overtime pay estimate (mainland private sector, monthly basic salary).
 * Source: Federal Decree-Law No. 33 of 2021 Regulating Labour Relations.
 *   - Article 19(2): overtime = basic wage for normal hours + at least 25%.
 *   - Article 19(3): overtime between 10 pm and 4 am = basic wage + at least 50%
 *     (does not apply to shift workers, who get the 25% rate).
 *   - Article 19(4): work on the rest day = a substitute day off, or the day's wage
 *     + at least 50% of the basic wage for that day.
 *   - Article 28(2): work on a public holiday = a substitute day off for each day,
 *     or the day's wage + at least 50% of the basic wage for that day.
 *   - Article 19(1): overtime may not exceed 2 hours a day (exceptions in Cabinet
 *     Resolution No. 1 of 2022, Article 15(3)); total hours at most 144 every 3 weeks.
 * Rate conversion (common practice, not written in the law): daily = basic / 30,
 * hourly = daily / 8, so hourly = basic / 240.
 * Money is handled as whole fils (1 AED = 100 fils) and hours as hundredths, all in
 * integers, so there are no floating-point errors. Each line is rounded to the nearest
 * fils, halves up. These are legal minimums: a contract may pay more.
 * No dependencies, no network. Works in the browser (window.Overtime) and in Node for tests.
 */
(function (root) {
  'use strict';

  var CHECKED = '20 December 2026';
  var DAYS_DIVISOR = 30;     // days in a "payroll month"
  var HOURS_PER_DAY = 8;     // Article 17(1)
  var RATE_DAY = 125;        // percent of the hourly basic wage, Article 19(2)
  var RATE_NIGHT = 150;      // Article 19(3)
  var RATE_REST = 150;       // percent of the daily basic wage, Article 19(4)
  var RATE_HOLIDAY = 150;    // Article 28(2)
  var MAX_SALARY_FILS = 100000000; // AED 1,000,000 a month
  var MAX_HOURS = 744;       // 31 days x 24 hours
  var MAX_DAYS = 31;
  var MONTH_LIMIT_HOURS = 62; // 2 hours a day x 31 days

  function cleanNumberText(text, allowCurrency) {
    var s = String(text == null ? '' : text).trim();
    if (allowCurrency) s = s.replace(/^(aed|dhs?|د\.إ)\s*/i, '').replace(/\s*(aed|dhs?)$/i, '');
    return s.replace(/[\s\u00a0\u202f]/g, '');
  }

  // "8,000" / "AED 8000.50" -> whole fils, or an explanation.
  function parseSalary(text) {
    var s = cleanNumberText(text, true);
    if (s === '') return { ok: false, message: 'Enter your monthly basic salary in AED.' };
    if (s.indexOf(',') !== -1) {
      if (!/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return { ok: false, message: 'Use a dot for decimals and commas only between thousands, for example 8,500.50.' };
      s = s.replace(/,/g, '');
    }
    if (/^-/.test(s)) return { ok: false, message: 'Enter a salary above zero.' };
    if (s.charAt(0) === '+') s = s.slice(1);
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example 8,000 or 4500.50.' };
    var parts = s.split('.');
    var dec = parts[1] || '';
    if (dec.length > 2) return { ok: false, message: 'Use at most 2 decimal places (fils), for example 4,500.75.' };
    var whole = (parts[0] || '0').replace(/^0+(?=\d)/, '');
    if (whole.length > 7) return { ok: false, message: 'Please enter a monthly salary of AED 1,000,000 or less.' };
    var fils = Number(whole) * 100 + Number((dec + '00').slice(0, 2));
    if (fils === 0) return { ok: false, message: 'Enter a salary above zero.' };
    if (fils > MAX_SALARY_FILS) return { ok: false, message: 'Please enter a monthly salary of AED 1,000,000 or less.' };
    return { ok: true, fils: fils };
  }

  // Hours: "10", "7.5", "2.25", or "7:30" (hours:minutes). Empty = 0. Returns hundredths of an hour.
  function parseHours(text) {
    var s = cleanNumberText(text, false).replace(/(hours?|hrs?|h)$/i, '');
    if (s === '') return { ok: true, value: 0 };
    if (/^-/.test(s)) return { ok: false, message: 'Hours cannot be negative.' };
    var hm = /^(\d{1,3}):([0-5]\d)$/.exec(s);
    var hundredths;
    if (hm) {
      var mins = Number(hm[2]);
      if ((mins * 100) % 60 !== 0) return { ok: false, message: 'Use minutes in steps of 3 (e.g. 7:30, 7:15, 7:45) or decimals like 7.5.' };
      hundredths = Number(hm[1]) * 100 + (mins * 100) / 60;
    } else {
      if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example 10 or 7.5.' };
      var p = s.split('.');
      var d = p[1] || '';
      if (d.length > 2) return { ok: false, message: 'Use at most 2 decimal places, for example 7.25 or 7.5.' };
      var w = (p[0] || '0').replace(/^0+(?=\d)/, '');
      if (w.length > 4) return { ok: false, message: 'That is more hours than a month has (744).' };
      hundredths = Number(w) * 100 + Number((d + '00').slice(0, 2));
    }
    if (hundredths > MAX_HOURS * 100) return { ok: false, message: 'That is more hours than a month has (744).' };
    return { ok: true, value: hundredths };
  }

  // Whole days. Empty = 0.
  function parseDays(text) {
    var s = cleanNumberText(text, false).replace(/(days?)$/i, '');
    if (s === '') return { ok: true, value: 0 };
    if (/^-/.test(s)) return { ok: false, message: 'Days cannot be negative.' };
    if (!/^\d+$/.test(s)) return { ok: false, message: 'Enter whole days, for example 1 or 2.' };
    var n = Number(s);
    if (n > MAX_DAYS) return { ok: false, message: 'Enter 31 days or fewer (one month at most).' };
    return { ok: true, value: n };
  }

  // Round a / b to the nearest whole number, halves up. a >= 0, b > 0, both integers.
  function roundDiv(a, b) { return Math.floor((2 * a + b) / (2 * b)); }

  // Pay for hours (in hundredths) at a percent of the hourly basic wage, in fils.
  // fils x hundredths x percent / (30 x 8 x 100 x 100)
  function hoursPay(basicFils, hundredths, percent) {
    return roundDiv(basicFils * hundredths * percent, DAYS_DIVISOR * HOURS_PER_DAY * 100 * 100);
  }

  // Pay for whole days at a percent of the daily basic wage, in fils.
  function daysPay(basicFils, days, percent) {
    return roundDiv(basicFils * days * percent, DAYS_DIVISOR * 100);
  }

  /**
   * input: { basic, dayHours, nightHours, restDays, holidayDays, shift }
   * All text fields as typed; shift is a boolean.
   */
  function calculate(input) {
    input = input || {};
    var errors = {};
    var b = parseSalary(input.basic);
    if (!b.ok) errors.basic = b.message;
    var dh = parseHours(input.dayHours); if (!dh.ok) errors.dayHours = dh.message;
    var nh = parseHours(input.nightHours); if (!nh.ok) errors.nightHours = nh.message;
    var rd = parseDays(input.restDays); if (!rd.ok) errors.restDays = rd.message;
    var hd = parseDays(input.holidayDays); if (!hd.ok) errors.holidayDays = hd.message;
    if (Object.keys(errors).length) return { ok: false, errors: errors };
    if (dh.value + nh.value + rd.value + hd.value === 0) {
      return { ok: false, errors: { dayHours: 'Enter your overtime hours, or the rest days or public holidays you worked.' } };
    }
    var shift = !!input.shift;
    var nightRate = shift ? RATE_DAY : RATE_NIGHT;
    var basic = b.fils;
    var lines = {
      day: { units: dh.value, rate: RATE_DAY, fils: hoursPay(basic, dh.value, RATE_DAY) },
      night: { units: nh.value, rate: nightRate, fils: hoursPay(basic, nh.value, nightRate) },
      rest: { units: rd.value, rate: RATE_REST, fils: daysPay(basic, rd.value, RATE_REST) },
      holiday: { units: hd.value, rate: RATE_HOLIDAY, fils: daysPay(basic, hd.value, RATE_HOLIDAY) }
    };
    var total = lines.day.fils + lines.night.fils + lines.rest.fils + lines.holiday.fils;
    var otHundredths = dh.value + nh.value;
    var warnings = [];
    if (otHundredths > MONTH_LIMIT_HOURS * 100) warnings.push('limit');
    return {
      ok: true,
      basic: basic,
      shift: shift,
      daily: roundDiv(basic, DAYS_DIVISOR),                    // shown only, rounded
      hourly: roundDiv(basic, DAYS_DIVISOR * HOURS_PER_DAY),   // shown only, rounded
      lines: lines,
      total: total,
      overtimeHours: otHundredths,
      warnings: warnings
    };
  }

  // 123456 fils -> "1,234.56"
  function formatFils(fils) {
    var whole = String(Math.floor(fils / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return whole + '.' + String(fils % 100).padStart(2, '0');
  }

  // 750 hundredths -> "7.5", 1000 -> "10", 725 -> "7.25"
  function formatHours(h) {
    var w = Math.floor(h / 100), d = h % 100;
    if (d === 0) return String(w);
    return w + '.' + String(d).padStart(2, '0').replace(/0$/, '');
  }

  var api = {
    CHECKED: CHECKED, DAYS_DIVISOR: DAYS_DIVISOR, HOURS_PER_DAY: HOURS_PER_DAY,
    RATE_DAY: RATE_DAY, RATE_NIGHT: RATE_NIGHT, RATE_REST: RATE_REST, RATE_HOLIDAY: RATE_HOLIDAY,
    MONTH_LIMIT_HOURS: MONTH_LIMIT_HOURS,
    parseSalary: parseSalary, parseHours: parseHours, parseDays: parseDays, roundDiv: roundDiv,
    hoursPay: hoursPay, daysPay: daysPay, calculate: calculate,
    formatFils: formatFils, formatHours: formatHours
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Overtime = api;
})(this);
