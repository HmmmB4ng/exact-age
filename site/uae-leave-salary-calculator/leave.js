/*
 * UAE annual leave balance and unused-leave payout estimate
 * (mainland private sector, full-time, monthly basic salary).
 * Source: Federal Decree-Law No. 33 of 2021 Regulating Labour Relations, Article 29,
 * and its Executive Regulations (Cabinet Resolution No. 1 of 2022), Article 19.
 *   - Art 29(1)(a): at least 30 days' paid leave for each year of service.
 *   - Art 29(1)(b): 2 days for each month when service is more than 6 months and less than a year.
 *   - Art 29(1)(c) and 29(9): leave for fractions of the last year, in proportion to service.
 *   - Art 29(9) and Exec Reg 19(2): unused leave due at the end of service is paid on the BASIC wage.
 *   - Exec Reg 19(1): at most half of the annual leave may be carried into the next year,
 *     with the employer's approval, or the worker may agree a cash allowance instead.
 * Method choices (not spelled out in the law, stated on the page):
 *   - Daily basic wage = monthly basic / 30 (same as the gratuity calculator).
 *   - Under 1 year: 2 days per COMPLETED month (6 to 11 months).
 *   - From 1 year: 30 days per year, 2.5 days per extra completed month,
 *     and 30 x leftover days / 365, matching the gratuity calculator's service split.
 * Service length and dates reuse window.Gratuity; money parsing and formatting reuse
 * window.Overtime, so the tools on this site agree with each other.
 * Days are handled in hundredths and money in fils, as integers. Payout rounds halves up.
 */
(function (root) {
  'use strict';

  var G = (typeof module !== 'undefined' && module.exports) ? require('../uae-gratuity-calculator/gratuity.js') : root.Gratuity;
  var O = (typeof module !== 'undefined' && module.exports) ? require('../uae-overtime-calculator/overtime.js') : root.Overtime;

  var CHECKED = '20 December 2026';
  var DAYS_PER_YEAR = 30;      // Art 29(1)(a)
  var DAYS_PER_MONTH_FIRST = 2; // Art 29(1)(b)
  var CARRY_LIMIT = 15;        // Exec Reg 19(1): half of 30
  var DAYS_DIVISOR = 30;
  var MAX_TAKEN = 3000;        // sanity limit, days

  // "12", "12.5", "3.25" -> hundredths of a day. Empty = 0.
  function parseTaken(text) {
    var s = String(text == null ? '' : text).trim().replace(/\s*days?$/i, '');
    if (s === '') return { ok: true, value: 0 };
    if (/^-/.test(s)) return { ok: false, message: 'Days taken cannot be negative.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example 20 or 12.5.' };
    var p = s.split('.');
    var d = p[1] || '';
    if (d.length > 2) return { ok: false, message: 'Use at most 2 decimal places, for example 12.5.' };
    var w = Number((p[0] || '0').replace(/^0+(?=\d)/, '') || '0');
    if (w > MAX_TAKEN) return { ok: false, message: 'That number of days looks too large.' };
    return { ok: true, value: w * 100 + Number((d + '00').slice(0, 2)) };
  }

  /** Leave earned (hundredths of a day) for a service split {years, months, days}. */
  function earnedHundredths(svc) {
    var totalMonths = svc.years * 12 + svc.months;
    if (totalMonths < 6) return { band: 'under6', value: 0 };
    if (svc.years < 1) return { band: 'first-year', value: DAYS_PER_MONTH_FIRST * 100 * totalMonths };
    var v = DAYS_PER_YEAR * 100 * svc.years + 250 * svc.months + O.roundDiv(DAYS_PER_YEAR * 100 * svc.days, 365);
    return { band: 'full', value: v };
  }

  /**
   * raw: { start: 'YYYY-MM-DD', last: 'YYYY-MM-DD', basic: '6,000', taken: '75', today: {y,m,d} optional }
   * Returns { ok:false, errors:{field:message} } or the result.
   */
  function calculate(raw) {
    var errors = {};
    var start = G.parseISODate(raw.start || '');
    var last = G.parseISODate(raw.last || '');
    if (!raw.start) errors.start = 'Enter the date you started work.';
    else if (!start) errors.start = 'That start date does not exist. Check the day, month and year.';
    else if (start.y < 1950) errors.start = 'Please enter a start date from 1950 onwards.';
    if (!raw.last) errors.last = 'Enter your last working day, or today\u2019s date.';
    else if (!last) errors.last = 'That date does not exist. Check the day, month and year.';
    else if (last.y > 2100) errors.last = 'Please enter a date before 2100.';
    else if (start && !errors.start && G.dayDiff(start, last) < 0) errors.last = 'This date must be on or after your start date.';

    var basic = O.parseSalary(raw.basic);
    if (!basic.ok) errors.basic = basic.message;
    var taken = parseTaken(raw.taken);
    if (!taken.ok) errors.taken = taken.message;
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var svc = G.serviceBetween(start, G.addDays(last, 1));
    var earned = earnedHundredths(svc);
    if (taken.value > earned.value) {
      return { ok: false, errors: { taken: 'That is more than the ' + formatDays(earned.value) + ' days earned for this period. If you took leave in advance, this calculator cannot work out the deduction.' } };
    }
    var balance = earned.value - taken.value;
    var payout = O.roundDiv(balance * basic.fils, 100 * DAYS_DIVISOR);
    var notes = [];
    if (earned.band === 'under6') notes.push('under6');
    if (balance > DAYS_PER_YEAR * 100) notes.push('carry');
    if (raw.today && G.dayDiff(raw.today, last) > 0) notes.push('future');

    return {
      ok: true,
      service: svc,
      band: earned.band,
      earned: earned.value,
      taken: taken.value,
      balance: balance,
      basic: basic.fils,
      daily: O.roundDiv(basic.fils, DAYS_DIVISOR),
      payout: payout,
      notes: notes
    };
  }

  // 3123 hundredths -> "31.23", 3000 -> "30", 1250 -> "12.5"
  function formatDays(h) {
    var w = Math.floor(h / 100), d = h % 100;
    if (d === 0) return String(w);
    return w + '.' + String(d).padStart(2, '0').replace(/0$/, '');
  }

  var api = {
    CHECKED: CHECKED, CARRY_LIMIT: CARRY_LIMIT, DAYS_PER_YEAR: DAYS_PER_YEAR,
    parseTaken: parseTaken, earnedHundredths: earnedHundredths, calculate: calculate,
    formatDays: formatDays, formatFils: O.formatFils
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Leave = api;
})(this);
