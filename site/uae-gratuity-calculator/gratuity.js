/*
 * UAE end-of-service gratuity estimate (mainland private sector, full-time, foreign worker).
 * Source: Federal Decree-Law No. 33 of 2021, Articles 51 and 52.
 *   - 21 days' basic wage per year for the first 5 years, 30 days' per year after that.
 *   - At least 1 year of continuous service; parts of a year count pro rata.
 *   - Unpaid days of absence are not counted as service.
 *   - Based on the last basic wage. Total cannot exceed 2 years' wage.
 * Daily basic wage = monthly basic / 30 (the method used in MOHRE-cited examples).
 * No dependencies, no network. Works in the browser (window.Gratuity) and in Node for tests.
 */
(function (root) {
  'use strict';

  var MS_PER_DAY = 86400000;
  var MAX_SALARY = 10000000;   // sanity limit, AED per month
  var MAX_UNPAID = 20000;      // sanity limit, days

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

  function toUTC(d) { var t = new Date(0); t.setUTCFullYear(d.y, d.m - 1, d.d); return t.getTime(); }
  function fromUTC(ms) { var t = new Date(ms); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; }
  function addDays(d, n) { return fromUTC(toUTC(d) + n * MS_PER_DAY); }
  function dayDiff(a, b) { return Math.round((toUTC(b) - toUTC(a)) / MS_PER_DAY); }

  /** Same day-of-month n months later; clamps to month end (31 Jan + 1 month = 28/29 Feb). */
  function addMonths(d, n) {
    var idx = d.y * 12 + (d.m - 1) + n;
    var y = Math.floor(idx / 12), m = (idx % 12) + 1;
    return { y: y, m: m, d: Math.min(d.d, daysInMonth(y, m)) };
  }

  /**
   * Service length from the first working day to the end (exclusive),
   * as whole years, months and leftover days.
   */
  function serviceBetween(start, endExclusive) {
    var months = (endExclusive.y - start.y) * 12 + (endExclusive.m - start.m);
    if (months < 0) months = 0;
    while (months > 0 && dayDiff(addMonths(start, months), endExclusive) < 0) months--;
    var days = dayDiff(addMonths(start, months), endExclusive);
    return { years: Math.floor(months / 12), months: months % 12, days: days };
  }

  /** Parse a salary typed as "12,500" or "12500.50". Returns a number or NaN. */
  function parseAmount(str) {
    if (typeof str === 'number') return str;
    if (typeof str !== 'string') return NaN;
    var s = str.replace(/[,\s]/g, '').replace(/^aed/i, '');
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    return parseFloat(s);
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  /**
   * Core calculation.
   * input: { start:{y,m,d}, lastDay:{y,m,d}, basic:number, unpaidDays:int }
   */
  function calculate(input) {
    var endExclusive = addDays(input.lastDay, 1 - (input.unpaidDays || 0));
    var counted = dayDiff(input.start, endExclusive); // calendar days counted as service
    var svc = counted > 0 ? serviceBetween(input.start, endExclusive) : { years: 0, months: 0, days: 0 };
    var serviceYears = svc.years + svc.months / 12 + svc.days / 365;
    var daily = input.basic / 30;
    var eligible = svc.years >= 1;

    var firstYears = Math.min(serviceYears, 5);
    var laterYears = Math.max(serviceYears - 5, 0);
    var firstAmount = eligible ? 21 * daily * firstYears : 0;
    var laterAmount = eligible ? 30 * daily * laterYears : 0;
    var uncapped = firstAmount + laterAmount;
    var cap = 24 * input.basic;
    var capped = uncapped > cap;
    var total = capped ? cap : uncapped;

    return {
      eligible: eligible,
      service: svc,
      serviceYears: serviceYears,
      countedDays: Math.max(counted, 0),
      unpaidDays: input.unpaidDays || 0,
      dailyWage: round2(daily),
      firstYears: firstYears,
      laterYears: laterYears,
      firstAmount: round2(firstAmount),
      laterAmount: round2(laterAmount),
      uncapped: round2(uncapped),
      cap: round2(cap),
      capped: capped,
      total: round2(total)
    };
  }

  /** Validate raw form strings. Returns {ok:true, input} or {ok:false, field, message}. */
  function validate(raw) {
    var start = parseISODate(raw.start || '');
    if (!raw.start) return { ok: false, field: 'start', message: 'Enter the date you started work.' };
    if (!start) return { ok: false, field: 'start', message: 'That start date does not exist. Check the day, month and year.' };
    if (start.y < 1950) return { ok: false, field: 'start', message: 'Please enter a start date from 1950 onwards.' };

    var last = parseISODate(raw.lastDay || '');
    if (!raw.lastDay) return { ok: false, field: 'last', message: 'Enter your last working day.' };
    if (!last) return { ok: false, field: 'last', message: 'That last working day does not exist. Check the day, month and year.' };
    if (last.y > 2100) return { ok: false, field: 'last', message: 'Please enter a last working day before 2100.' };
    if (dayDiff(start, last) < 0) return { ok: false, field: 'last', message: 'Your last working day must be on or after your start date.' };

    var rawBasic = (raw.basic || '').trim();
    if (!rawBasic) return { ok: false, field: 'basic', message: 'Enter your monthly basic salary in AED.' };
    var basic = parseAmount(rawBasic);
    if (isNaN(basic)) return { ok: false, field: 'basic', message: 'Use numbers only, for example 8000 or 8,000.50.' };
    if (basic <= 0) return { ok: false, field: 'basic', message: 'Basic salary must be more than 0.' };
    if (basic > MAX_SALARY) return { ok: false, field: 'basic', message: 'That salary looks too large. Check the amount.' };

    var rawUnpaid = (raw.unpaid || '').trim();
    var unpaid = 0;
    if (rawUnpaid) {
      if (!/^\d+$/.test(rawUnpaid)) return { ok: false, field: 'unpaid', message: 'Enter unpaid days as a whole number, for example 10.' };
      unpaid = parseInt(rawUnpaid, 10);
      if (unpaid > MAX_UNPAID) return { ok: false, field: 'unpaid', message: 'That number of days looks too large.' };
      if (unpaid > dayDiff(start, last) + 1) return { ok: false, field: 'unpaid', message: 'Unpaid days cannot be more than your whole employment period.' };
    }
    return { ok: true, input: { start: start, lastDay: last, basic: basic, unpaidDays: unpaid } };
  }

  var api = {
    parseISODate: parseISODate, parseAmount: parseAmount, addMonths: addMonths, addDays: addDays,
    dayDiff: dayDiff, serviceBetween: serviceBetween, calculate: calculate, validate: validate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gratuity = api;
})(this);
