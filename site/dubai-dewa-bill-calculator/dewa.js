/*
 * Dubai DEWA bill estimate for a home (non-UAE-national residential account).
 * Sources (checked 20 December 2026):
 *   - DEWA Slab Tariff page (dewa.gov.ae/en/consumer/billing/slab-tariff): residential electricity
 *     slabs 0-2,000 kWh 23 fils, 2,001-4,000 28 fils, 4,001-6,000 32 fils, above 6,000 38 fils;
 *     electricity meter service charge type 1 AED 5, type 2 AED 6, type 3 AED 35;
 *     fuel surcharge (labelled June 2026) electricity AED 0.060/kWh; "5% VAT is applicable".
 *   - Executive Council Resolution No. (16) of 2011 (Dubai electricity and water tariff):
 *     the same electricity slabs; residential (non-national) water 1-6,000 gallons 3.5 fils,
 *     6,001-12,000 4.0 fils, above 12,000 4.6 fils per imperial gallon; Article 2: DEWA sets a
 *     monthly fuel surcharge; UAE nationals' homes have other tariffs and no fuel surcharge.
 *   - DEWA, February 2025: water is billed in cubic metres from the March 2025 billing cycle;
 *     DEWA FAQ: 1 m3 = 219.9692 imperial gallons.
 *     The cubic-metre slabs used here (0-27 m3 AED 7.70, 27-54 m3 AED 8.80, above AED 10.12)
 *     are the gallon rates x 220, as shown by several bill guides; DEWA's own m3 table could
 *     not be read. The exact conversion differs by a few fils.
 *   - Water fuel surcharge AED 1.10/m3 (0.5 fils per gallon) and water meter charge AED 5 / 7:
 *     from bill guides only, not confirmed on a DEWA page. The user can change both.
 *   - DEWA VAT page: VAT 5% on consumption bills; "VAT is not applicable in respect of Housing fee,
 *     Sewerage fee, and Irrigation fee", which DEWA collects for Dubai Municipality.
 *   - DEWA bill explanation: housing fee = 5% of the annual rent in 12 monthly instalments;
 *     sewerage = a rate per gallon of water used. u.ae: housing fee 5% of the yearly rent,
 *     added to the monthly electricity and water bill.
 *   - Dubai Municipality sewerage tariff (announced Nov 2024): 1.5 fils per gallon from 2025,
 *     2 fils from 2026, 2.8 fils from 2027.
 * Method: each slab is charged only on the units inside it (like income tax bands).
 * All money is in whole fils (integers). No dependencies, no network.
 * Uses Overtime.roundDiv / formatFils and Mortgage.parseMoney.
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var O = isNode ? require('../uae-overtime-calculator/overtime.js') : root.Overtime;
  var M = isNode ? require('../uae-home-loan-calculator/mortgage.js') : root.Mortgage;
  var CHECKED = '20 December 2026';
  var AED = 100;
  var VAT_PERCENT = 5;
  var HOUSING_PERCENT = 5;
  var IG_PER_M3_E4 = 2199692;           // 219.9692 imperial gallons per m3, x 10,000
  var MAX_KWH = 200000;
  var MAX_M3_HUNDREDTHS = 500000;       // 5,000 m3
  var MAX_RENT = 10000000 * AED;
  var MIN_RENT = 1000 * AED;

  // Rates in thousandths of a dirham (1 = 0.1 fils).
  var ELEC_SLABS = [[2000, 230], [4000, 280], [6000, 320], [Infinity, 380]];          // kWh
  var WATER_SLABS = [[2700, 7700], [5400, 8800], [Infinity, 10120]];                 // m3 x 100
  var ELEC_METER = { '1': 500, '2': 600, '3': 3500 };                                 // fils
  var WATER_METER = { '1': 500, '2': 700 };                                           // fils
  var DEFAULT_ELEC_FUEL = '0.06';
  var DEFAULT_WATER_FUEL = '1.10';
  var SEWER_TENTHS_FILS_PER_IG = { '2026': 20, '2027': 28 };

  function clean(text) { return String(text == null ? '' : text).trim().replace(/[\s\u00a0\u202f]/g, '').replace(/\u00b3/g, '3'); }

  // "1,234" or "1234.5" -> hundredths (integer), within [0, max]. decimals: allowed decimal places.
  function parseAmount(text, what, unit, maxHundredths, decimals, example) {
    var s = clean(text).replace(new RegExp(unit.replace(/[^a-z0-9]/gi, '') + '$', 'i'), '');
    if (s === '') return { ok: false, empty: true, message: 'Enter ' + what + ', for example ' + example + '.' };
    if (s.indexOf(',') !== -1) {
      if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return { ok: false, message: 'Use commas only between thousands, for example ' + example + '.' };
      s = s.replace(/,/g, '');
    }
    if (/^-/.test(s)) return { ok: false, message: 'The reading cannot be negative.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example ' + example + '.' };
    var p = s.split('.'), dec = p[1] || '';
    if (dec.length > decimals) return { ok: false, message: decimals === 0 ? 'Enter whole ' + unit + ' (no decimals).' : 'Use at most ' + decimals + ' decimal places.' };
    var whole = (p[0] || '0').replace(/^0+(?=\d)/, '');
    if (whole.length > 9) return { ok: false, message: 'Enter ' + O.formatFils(maxHundredths).replace(/\.00$/, '') + ' ' + unit + ' or less.' };
    var v = Number(whole) * 100 + Number((dec + '00').slice(0, 2));
    if (v > maxHundredths) return { ok: false, message: 'Enter ' + O.formatFils(maxHundredths).replace(/\.00$/, '') + ' ' + unit + ' or less. For a building or business, see DEWA.' };
    return { ok: true, value: v };
  }

  // "0.06" (AED per unit) -> thousandths of a dirham, 0..max, at most 3 decimals.
  function parseRate(text, max, example) {
    var s = clean(text).replace(/^(aed|dhs?)/i, '');
    if (s === '') return { ok: false, empty: true, message: 'Enter the rate in AED, for example ' + example + '.' };
    if (/^-/.test(s)) return { ok: false, message: 'The rate cannot be negative.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example ' + example + '.' };
    if ((s.split('.')[1] || '').length > 3) return { ok: false, message: 'Use at most 3 decimal places.' };
    var v = Math.round(Number(s) * 1000);
    if (v > max) return { ok: false, message: 'That looks too high. Check your bill; the usual rate is AED ' + example + '.' };
    return { ok: true, value: v };
  }

  // units: integer in the slab table's unit; scale: units per table unit step used for the rate.
  // Returns [{from, to, units, rate, fils}] for slabs that are used, and the total fils.
  // fils = units x rate(thousandths AED) / (10 x scale)
  function slabs(units, table, scale) {
    var rows = [], total = 0, prev = 0;
    for (var i = 0; i < table.length && units > prev; i++) {
      var top = table[i][0], used = Math.min(units, top) - prev;
      var fils = O.roundDiv(used * table[i][1], 10 * scale);
      rows.push({ from: prev, to: top, units: used, rate: table[i][1], fils: fils, slab: i + 1 });
      total += fils;
      prev = top;
    }
    return { rows: rows, total: total };
  }

  function sewerFils(m3Hundredths, tenthsFilsPerIg) {
    // m3/100 x 219.9692 IG x (tenths of fils)/10
    return O.roundDiv(m3Hundredths * IG_PER_M3_E4 * tenthsFilsPerIg, 100 * 10000 * 10);
  }

  function pick(map, key, fallback) { return Object.prototype.hasOwnProperty.call(map, key) ? key : fallback; }

  function calculate(input) {
    var errors = {};
    var kwh = parseAmount(input.kwh, 'the electricity used in kWh', 'kWh', MAX_KWH * 100, 0, '1,200');
    var water = parseAmount(input.water, 'the water used in cubic metres (m\u00b3)', 'm3', MAX_M3_HUNDREDTHS, 2, '20');
    if (!kwh.ok) errors.kwh = kwh.message;
    if (!water.ok) errors.water = water.message;

    var housing = pick({ tenant: 1, owner: 1, none: 1 }, input.housing, 'tenant');
    var rent = { ok: true, fils: 0 };
    if (housing !== 'none') {
      rent = M.parseMoney(input.rent, housing === 'owner' ? 'the yearly rental value' : 'your yearly rent', MIN_RENT, MAX_RENT, '80,000');
      if (!rent.ok) errors.rent = rent.message;
    }
    var efuel = clean(input.efuel) === '' ? parseRate(DEFAULT_ELEC_FUEL, 500, '0.06') : parseRate(input.efuel, 500, '0.06');
    var wfuel = clean(input.wfuel) === '' ? parseRate(DEFAULT_WATER_FUEL, 10000, '1.10') : parseRate(input.wfuel, 10000, '1.10');
    if (!efuel.ok) errors.efuel = efuel.message;
    if (!wfuel.ok) errors.wfuel = wfuel.message;
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var emeter = pick(ELEC_METER, String(input.emeter), '1');
    var wmeter = pick(WATER_METER, String(input.wmeter), '1');
    var year = pick(SEWER_TENTHS_FILS_PER_IG, String(input.year), '2026');
    var sewer = input.sewer === 'no' ? 'no' : 'yes';

    var units = kwh.value / 100;                 // whole kWh
    var m3 = water.value;                        // hundredths of m3
    var elec = slabs(units, ELEC_SLABS, 1);
    var wat = slabs(m3, WATER_SLABS, 100);
    var efuelFils = O.roundDiv(units * efuel.value, 10);
    var wfuelFils = O.roundDiv(m3 * wfuel.value, 1000);
    var emeterFils = ELEC_METER[emeter];
    var wmeterFils = WATER_METER[wmeter];
    var dewaSubtotal = elec.total + efuelFils + emeterFils + wat.total + wfuelFils + wmeterFils;
    var vat = O.roundDiv(dewaSubtotal * VAT_PERCENT, 100);
    var sewerage = sewer === 'yes' ? sewerFils(m3, SEWER_TENTHS_FILS_PER_IG[year]) : 0;
    var housingFee = housing === 'none' ? 0 : O.roundDiv(rent.fils * HOUSING_PERCENT, 1200);
    var total = dewaSubtotal + vat + sewerage + housingFee;

    var topSlab = elec.rows.length ? elec.rows[elec.rows.length - 1] : null;
    var nextStep = topSlab && topSlab.to !== Infinity ? topSlab.to - units : null;

    return {
      ok: true,
      kwh: units, m3: m3, housing: housing, rent: rent.fils, sewer: sewer, year: year,
      emeter: emeter, wmeter: wmeter, efuelRate: efuel.value, wfuelRate: wfuel.value,
      elec: elec, water: wat,
      lines: {
        electricity: elec.total, efuel: efuelFils, emeter: emeterFils,
        water: wat.total, wfuel: wfuelFils, wmeter: wmeterFils,
        vat: vat, sewerage: sewerage, housing: housingFee
      },
      electricityTotal: elec.total + efuelFils + emeterFils,
      waterTotal: wat.total + wfuelFils + wmeterFils,
      dewaSubtotal: dewaSubtotal, vat: vat, sewerage: sewerage, housingFee: housingFee,
      usageTotal: dewaSubtotal + vat + sewerage,
      total: total,
      elecSlab: topSlab ? topSlab.slab : 0,
      kwhToNextSlab: nextStep,
      sewerRateFils: SEWER_TENTHS_FILS_PER_IG[year] / 10
    };
  }

  // 2750 (hundredths) -> "27.5"
  function formatUnits(h) {
    var w = Math.floor(h / 100), d = h % 100;
    var ws = String(w).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (d === 0) return ws;
    return ws + '.' + String(d).padStart(2, '0').replace(/0$/, '');
  }
  // thousandths of AED -> "0.23", "7.70", "10.12", "0.065"
  function formatRate(t) {
    var s = (t / 1000).toFixed(3);
    return s.replace(/0$/, '');
  }

  var api = {
    CHECKED: CHECKED, VAT_PERCENT: VAT_PERCENT, HOUSING_PERCENT: HOUSING_PERCENT,
    ELEC_SLABS: ELEC_SLABS, WATER_SLABS: WATER_SLABS, ELEC_METER: ELEC_METER, WATER_METER: WATER_METER,
    DEFAULT_ELEC_FUEL: DEFAULT_ELEC_FUEL, DEFAULT_WATER_FUEL: DEFAULT_WATER_FUEL,
    SEWER_TENTHS_FILS_PER_IG: SEWER_TENTHS_FILS_PER_IG,
    parseAmount: parseAmount, parseRate: parseRate, slabs: slabs, sewerFils: sewerFils,
    calculate: calculate, formatFils: O.formatFils, formatUnits: formatUnits, formatRate: formatRate
  };
  if (isNode) module.exports = api;
  else root.Dewa = api;
})(this);
