/*
 * Dubai public parking fee estimate (Parkin zones). Not an official Parkin or RTA tool.
 * Sources (checked 21 December 2026):
 *   - Parkin, Parking Information > Parking zones info (parkin.ae/parking-information): ticket prices per
 *     zone code, with 5% VAT included from 1 June 2026. Charging 8 AM-10 PM, peak 8-10 AM and 4-8 PM,
 *     Monday to Saturday unless a zone says otherwise. Multi-storey: AED 5 + VAT an hour, AED 40 + VAT a day.
 *   - Sundays and public holidays are free on public street parking; multi-storey car parks still charge
 *     (Gulf News, 1 Dec 2026, Eid Al Etihad). Ramadan 2026 hours: 8 AM-6 PM and 8 PM-midnight, Mon-Sat
 *     (Khaleej Times, Feb 2026). SMS to 7275 costs 30 fils a message (uaeinform.com, hivly.net).
 * Method: the stay is split into the parts that fall inside the zone's paid hours. Each part is priced
 * with the cheapest set of Parkin tickets that covers it, at the rate (peak or non-peak) in force when that
 * part starts. If a part crosses a peak boundary the result says so and gives the price at the other rate.
 * Money in whole fils (integers). Time in minutes from midnight. No dependencies, no network.
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var O = isNode ? require('../uae-overtime-calculator/overtime.js') : root.Overtime;
  var CHECKED = '21 December 2026';
  var DAY = 1440;
  var SMS_FEE = 30;                       // fils per SMS ticket
  var EVENT_HOUR = 2625;                  // zone X on event days, AED 26.25 an hour, up to 4 hours
  var MSCP_HOUR = 525, MSCP_DAY = 4200;   // AED 5 + 5% VAT, AED 40 + 5% VAT
  var STD = [[480, 1320]];                // 8 AM to 10 PM
  var RAMADAN = [[480, 1080], [1200, 1440]];
  var ALLDAY = [[0, DAY]];
  var PEAK = [[480, 600], [960, 1200]];
  var MAX_STAY = DAY;

  // Ticket tables: [minutes, non-peak fils, peak fils], exactly as Parkin publishes them.
  function flat(list) { return list.map(function (x) { return [x[0], x[1], x[1]]; }); }
  var T_AP = [[30, 210, 315], [60, 420, 630], [120, 840, 1260], [180, 1260, 1890], [240, 1680, 2520]];
  var T_A = flat([[30, 210], [60, 420], [120, 840], [180, 1260], [240, 1680]]);
  var T_JLT = flat([[60, 1050], [120, 2100], [180, 3150], [240, 4200]]);
  var T_JL = [[30, 210, 315], [60, 420, 630], [120, 840, 1260], [180, 1260, 1890], [240, 2310, 2940]];
  var T_GP = [[60, 420, 630], [120, 840, 1260], [180, 1260, 1890], [240, 1680, 2520]];

  var ZONES = [
    { code: 'A', name: 'Standard roadside', group: 'std', roadside: true, hours: STD, t: T_A },
    { code: 'B', name: 'Standard car park (plot)', group: 'std', hours: STD,
      t: [[60, 315, 420], [120, 630, 840], [180, 945, 1260], [240, 1260, 1680], [300, 1575, 2100], [840, 3150, 3150]] },
    { code: 'C', name: 'Standard roadside', group: 'std', roadside: true, hours: STD,
      t: [[60, 210, 420], [120, 525, 840], [180, 840, 1260], [240, 1155, 1680]] },
    { code: 'D', name: 'Standard car park (plot)', group: 'std', hours: STD,
      t: [[60, 210, 420], [120, 420, 840], [180, 525, 1260], [240, 735, 1680], [840, 2100, 2100]] },
    { code: 'AP', name: 'Premium roadside', group: 'prem', roadside: true, hours: STD, t: T_AP },
    { code: 'BP', name: 'Premium car park (plot)', group: 'prem', hours: STD,
      t: [[60, 315, 630], [120, 630, 1260], [180, 945, 1890], [240, 1260, 2520], [300, 1575, 3150], [840, 4200, 4200]] },
    { code: 'CP', name: 'Premium roadside', group: 'prem', roadside: true, hours: STD,
      t: [[60, 210, 630], [120, 525, 1260], [180, 840, 1890], [240, 1155, 2520]] },
    { code: 'DP', name: 'Premium car park (plot)', group: 'prem', hours: STD,
      t: [[60, 210, 630], [120, 420, 1260], [180, 525, 1890], [240, 735, 2520], [840, 3150, 3150]] },
    { code: 'E', name: 'Jumeirah Lakes Towers (JLT)', group: 'area', hours: STD, t: T_JLT },
    { code: 'F', name: 'Knowledge Park, Media City, Internet City', group: 'area', hours: STD,
      t: flat([[30, 210], [60, 420], [120, 840], [180, 1260], [240, 1680], [300, 2100], [360, 2520], [420, 2940], [840, 3360]]) },
    { code: 'G', name: 'Dubai Hills', group: 'area', hours: STD, t: flat([[60, 420], [120, 840], [180, 1260], [240, 1680]]) },
    { code: 'GP', name: 'Burj Khalifa, Dubai Healthcare City', group: 'area', hours: STD, t: T_GP },
    { code: 'GP-BB', label: 'GP', name: 'Business Bay (every day, to midnight)', group: 'area', hours: [[480, DAY]], everyDay: true, t: T_GP },
    { code: 'H', name: 'Damac Hills', group: 'area', hours: STD, t: T_A },
    { code: 'I', name: 'Jumeirah Lakes Towers (JLT)', group: 'area', hours: STD, t: T_JLT },
    { code: 'J', name: 'Jumeirah Lakes Towers (JLT)', group: 'area', hours: STD, t: T_JL },
    { code: 'K', name: 'Jumeirah Lakes Towers (JLT)', group: 'area', hours: STD,
      t: [[30, 210, 315], [60, 420, 630], [120, 840, 1260], [180, 1260, 1890], [240, 1680, 2520], [300, 2100, 3150], [360, 2520, 3780], [840, 4200, 4200]] },
    { code: 'L', name: 'Jumeirah Lakes Towers (JLT)', group: 'area', hours: STD, t: T_JL },
    { code: 'M', name: 'Mosques (24 hours, every day)', group: 'area', hours: ALLDAY, everyDay: true, t: T_A },
    { code: 'MP', name: 'Mosques, premium (24 hours, every day)', group: 'area', hours: ALLDAY, everyDay: true, t: T_AP },
    { code: 'N', name: 'Al Quoz Industrial Second (24 hours, every day)', group: 'area', hours: ALLDAY, everyDay: true,
      t: flat([[60, 420], [120, 840], [180, 1050], [240, 1260], [300, 1470], [360, 1680], [420, 1890], [480, 2100], [540, 2310], [1440, 3150]]) },
    { code: 'Q', name: 'International City (to midnight)', group: 'area', hours: [[480, DAY]],
      t: flat([[30, 210], [60, 315], [120, 630], [180, 945], [240, 1250], [300, 1575], [360, 1890], [420, 2310], [960, 2625]]) },
    { code: 'S', name: 'Dubai Sports City', group: 'area', hours: STD,
      t: flat([[60, 210], [120, 420], [180, 630], [240, 840], [300, 1050], [360, 1260], [420, 1470], [840, 2100]]) },
    { code: 'T', name: 'Studio City, Outsource City, JVT', group: 'area', hours: STD,
      t: flat([[30, 210], [60, 420], [120, 840], [180, 1260], [240, 1680], [300, 2100], [360, 2520], [420, 2940], [840, 3780]]) },
    { code: 'V', name: 'Fruit and Vegetable Market (24 hours, every day)', group: 'area', hours: ALLDAY, everyDay: true,
      t: flat([[60, 210], [120, 420], [180, 630], [240, 840], [300, 1050], [360, 1260], [420, 1470], [1440, 3150]]) },
    { code: 'W', name: 'Al Qusais 1, Al Karama, Madinat Dubai Al Melaheyah (24 hours, every day)', group: 'area', hours: ALLDAY, everyDay: true, t: T_A },
    { code: 'WP', name: 'Al Kifaf', group: 'area', hours: STD, t: T_AP },
    { code: 'X', name: 'Trade Centre 1 and 2, Za\u2019abeel 2', group: 'area', hours: STD, event: true,
      t: [[30, 210, 315], [60, 420, 630], [120, 840, 1260], [180, 1260, 1890], [240, 1660, 2520]] },
    { code: 'MSCP', label: 'Multi-storey', name: 'Public multi-storey car park (24/7)', group: 'mscp', hours: ALLDAY, everyDay: true, holidayPaid: true, mscp: true }
  ];
  var BY_CODE = {};
  ZONES.forEach(function (z) { BY_CODE[z.code] = z; });

  function label(z) { return z.label || z.code; }

  function parseTime(s) {
    var m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(s == null ? '' : s));
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  function fmtTime(t) {
    t = ((t % DAY) + DAY) % DAY;
    var h = Math.floor(t / 60), m = t % 60;
    var ap = h < 12 ? 'AM' : 'PM';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + ap;
  }

  function fmtDur(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + ' min';
    return h + ' h' + (m ? ' ' + m + ' min' : '');
  }

  function isPeak(t) {
    var x = ((t % DAY) + DAY) % DAY;
    return PEAK.some(function (p) { return x >= p[0] && x < p[1]; });
  }

  // Paid windows for one calendar day of the given type. Returns [] when parking is free all day.
  function windowsFor(z, day, ramadan) {
    if (z.mscp) return ALLDAY;
    if (day === 'holiday') return [];
    if (day === 'sunday' && !z.everyDay) return [];
    if (ramadan && day === 'weekday' && !z.everyDay) return RAMADAN;
    return z.hours;
  }

  // Parts of [start, end) that fall in paid windows (stay may run past midnight; next day assumed same type).
  function paidParts(z, day, ramadan, start, end) {
    var parts = [];
    var w = windowsFor(z, day, ramadan);
    for (var k = 0; k * DAY < end; k++) {
      w.forEach(function (win) {
        var a = Math.max(start, win[0] + k * DAY), b = Math.min(end, win[1] + k * DAY);
        if (b > a) {
          var last = parts[parts.length - 1];
          if (last && last[1] === a) last[1] = b; else parts.push([a, b]);
        }
      });
    }
    return parts;
  }

  function crossesBand(a, b) {
    for (var t = a + 1; t < b; t++) if (isPeak(t) !== isPeak(a)) return true;
    return false;
  }

  // The ticket you would buy: the cheapest single ticket that covers `need` minutes. When the stay is
  // longer than the longest ticket, the longest ticket again and again, then one ticket for the rest
  // (as if you renew when a ticket runs out).
  function single(table, col, need) {
    var best = null;
    table.forEach(function (tk) {
      if (tk[0] >= need && (!best || tk[col] < best.cost)) best = { cost: tk[col], tickets: [tk[0]] };
    });
    return best;
  }

  function cheapest(table, col, need) {
    var longest = table[table.length - 1];
    var cost = 0, tickets = [];
    while (need > longest[0]) { cost += longest[col]; tickets.push(longest[0]); need -= longest[0]; }
    var last = single(table, col, need);
    return { cost: cost + last.cost, tickets: tickets.concat(last.tickets) };
  }

  function pricePart(z, a, b, opts) {
    var len = b - a;
    if (z.mscp) {
      var hours = Math.ceil(len / 60);
      return { cost: Math.min(hours * MSCP_HOUR, MSCP_DAY), tickets: [len], band: 'flat', how: hours * MSCP_HOUR > MSCP_DAY ? 'Daily rate' : hours + ' h \u00d7 AED 5.25' };
    }
    if (z.event && opts.event) {
      var eh = Math.ceil(len / 60);
      return { cost: eh * EVENT_HOUR, tickets: [len], band: 'event', how: eh + ' h \u00d7 AED 26.25 event rate' };
    }
    var peak = isPeak(a);
    var main = cheapest(z.t, peak ? 2 : 1, len);
    var r = { cost: main.cost, tickets: main.tickets, band: peak ? 'peak' : 'nonpeak' };
    var flatZone = z.t.every(function (tk) { return tk[1] === tk[2]; });
    if (!flatZone && crossesBand(a, b)) {
      var other = cheapest(z.t, peak ? 1 : 2, len).cost;
      if (other !== r.cost) { r.mixed = true; r.alt = other; }
    }
    r.how = r.tickets.map(fmtDur).join(' + ') + (r.tickets.length > 1 ? ' tickets' : ' ticket') + (flatZone ? '' : ', ' + (peak ? 'peak' : 'non-peak') + ' rate');
    return r;
  }

  function calculate(input) {
    input = input || {};
    var errors = {};
    var z = BY_CODE[input.zone];
    if (!z) errors.zone = 'Choose the zone code on the parking sign.';
    var start = parseTime(input.start);
    if (start === null) errors.start = 'Enter the time you park, for example 08:30.';
    var dur = Number(input.duration);
    if (!isFinite(dur) || dur < 30 || dur > MAX_STAY || dur % 30) errors.duration = 'Choose how long you stay, from 30 minutes to 24 hours.';
    var day = input.day || 'weekday';
    if (['weekday', 'sunday', 'holiday'].indexOf(day) === -1) errors.day = 'Choose the day.';
    var trips = 0;
    var tripsRaw = String(input.trips == null ? '' : input.trips).trim();
    if (tripsRaw !== '') {
      if (!/^\d{1,2}$/.test(tripsRaw) || +tripsRaw > 14) errors.trips = 'Enter a whole number of times a week, from 0 to 14.';
      else trips = +tripsRaw;
    }
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var ramadan = !!input.ramadan && day === 'weekday';
    var end = start + dur;
    var parts = paidParts(z, day, ramadan, start, end);
    var paidMin = 0, total = 0, alt = 0, mixed = false, ticketCount = 0;
    var rows = parts.map(function (p) {
      var pr = pricePart(z, p[0], p[1], { event: !!input.event });
      paidMin += p[1] - p[0];
      total += pr.cost;
      alt += pr.mixed ? pr.alt : pr.cost;
      if (pr.mixed) mixed = true;
      ticketCount += pr.tickets.length;
      return { from: p[0], to: p[1], minutes: p[1] - p[0], cost: pr.cost, tickets: pr.tickets, band: pr.band, how: pr.how, mixed: !!pr.mixed, alt: pr.alt };
    });
    var sms = input.sms && !z.mscp ? ticketCount * SMS_FEE : 0;
    total += sms;
    alt += sms;

    var warnings = [];
    if (z.roadside && rows.some(function (r) { return r.minutes > 240; })) warnings.push('roadside4h');
    if (z.event && input.event && rows.some(function (r) { return r.minutes > 240; })) warnings.push('event4h');
    if (mixed) warnings.push('mixed');
    if (end > DAY) warnings.push('midnight');
    if (day === 'holiday' && z.everyDay && !z.mscp) warnings.push('holiday24h');
    if (input.ramadan && day === 'weekday' && !z.everyDay) warnings.push('ramadan');

    var perMonth = trips ? Math.round(total * trips * 52 / 12) : 0;
    return {
      ok: true, zone: z, code: label(z), day: day, ramadan: ramadan, start: start, end: end, duration: dur,
      paidMinutes: paidMin, freeMinutes: dur - paidMin, rows: rows, sms: sms, ticketCount: ticketCount,
      total: total, low: Math.min(total, alt), high: Math.max(total, alt), mixed: mixed,
      trips: trips, perMonth: perMonth, perYear: trips ? Math.round(total * trips * 52) : 0,
      warnings: warnings
    };
  }

  var api = {
    CHECKED: CHECKED, ZONES: ZONES, SMS_FEE: SMS_FEE,
    parseTime: parseTime, fmtTime: fmtTime, fmtDur: fmtDur, isPeak: isPeak, windowsFor: windowsFor,
    paidParts: paidParts, cheapest: cheapest, calculate: calculate, label: label, formatFils: O.formatFils
  };
  if (isNode) module.exports = api;
  else root.Parking = api;
})(this);
