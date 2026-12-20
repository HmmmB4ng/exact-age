/*
 * UAE zakat al-mal estimate for one person (not a fatwa).
 * Sources (checked 20 December 2026):
 *   - General Authority of Islamic Affairs, Endowments and Zakat (Awqaf), Services Guide, April 2026,
 *     zakat calculation service: nisab of gold 85 g of pure gold; silver 595 g; the nisab of cash and
 *     trade goods is the value of 85 g of gold; zakat on cash is 2.5%; the year (hawl) counts from the
 *     day wealth reaches the nisab and restarts if it falls below the nisab during the year.
 *   - Scholars differ on: jewellery worn for personal use, which debts reduce zakat, the silver nisab
 *     for cash, and pensions or funds that cannot be withdrawn. The page lets the user choose and says so.
 * Method: zakatable wealth = cash + gold + silver + investments + trade goods + money owed to you
 *         + property held to resell - debts due now (never below 0). If it is at or above the nisab,
 *         zakat = 2.5% of it. Gold of k karat counts as grams x k / 24 of pure gold at the 24K price.
 * All money is in whole fils (integers). Grams in hundredths. No dependencies, no network.
 * Uses Overtime.roundDiv / formatFils and Mortgage.parseMoney.
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var O = isNode ? require('../uae-overtime-calculator/overtime.js') : root.Overtime;
  var M = isNode ? require('../uae-home-loan-calculator/mortgage.js') : root.Mortgage;
  var CHECKED = '20 December 2026';
  var AED = 100;
  var RATE_PER_MILLE = 25;               // 2.5%
  var NISAB_GOLD_G = 85;
  var NISAB_SILVER_G = 595;
  var KARATS = [24, 22, 21, 18];
  var SILVER_FINENESS = { '999': 1000, '925': 925 };   // per mille; 999 treated as pure
  var MAX_MONEY = 1000000000 * AED;      // AED 1 billion
  var MAX_GRAMS = 10000000;              // 100,000 g, in hundredths
  var MAX_GOLD_PRICE = 5000 * AED;       // per gram
  var MAX_SILVER_PRICE = 200 * AED;      // per gram

  var MONEY_FIELDS = [
    ['cash', 'cash and bank balances', 'Cash and bank balances'],
    ['investments', 'the value of shares, funds and other investments', 'Shares, funds and investments'],
    ['trade', 'the value of goods for sale', 'Business goods for sale'],
    ['receivables', 'money owed to you', 'Money owed to you'],
    ['resale', 'the value of property held to resell', 'Property held to resell'],
    ['debts', 'debts due now', 'Debts due now']
  ];

  function clean(text) { return String(text == null ? '' : text).trim().replace(/[\s\u00a0\u202f]/g, ''); }

  // Optional money: empty -> 0.
  function money(text, what) {
    if (clean(text) === '') return { ok: true, fils: 0 };
    return M.parseMoney(text, what, 0, MAX_MONEY, '25,000');
  }

  // "12.5" grams -> hundredths of a gram. Empty -> 0.
  function grams(text) {
    var s = clean(text).replace(/(g|grams?)$/i, '');
    if (s === '') return { ok: true, value: 0 };
    if (s.indexOf(',') !== -1) {
      if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return { ok: false, message: 'Use commas only between thousands, for example 1,250.' };
      s = s.replace(/,/g, '');
    }
    if (/^-/.test(s)) return { ok: false, message: 'Grams cannot be negative.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example 45.5.' };
    var p = s.split('.'), dec = p[1] || '';
    if (dec.length > 2) return { ok: false, message: 'Use at most 2 decimal places.' };
    var whole = (p[0] || '0').replace(/^0+(?=\d)/, '');
    if (whole.length > 6) return { ok: false, message: 'Enter 100,000 grams or less.' };
    var v = Number(whole) * 100 + Number((dec + '00').slice(0, 2));
    if (v > MAX_GRAMS) return { ok: false, message: 'Enter 100,000 grams or less.' };
    return { ok: true, value: v };
  }

  function price(text, what, max, example) {
    var r = M.parseMoney(text, what, 1, max, example);
    if (!r.ok && /or less/.test(r.message)) r.message = 'That price looks too high. Enter the price for one gram, for example ' + example + '.';
    return r;
  }

  // Value in fils of `h` hundredths of a gram of `karat` gold at `priceFils` per gram of 24K.
  function goldValue(h, karat, priceFils) { return O.roundDiv(h * karat * priceFils, 24 * 100); }
  function silverValue(h, perMille, priceFils) { return O.roundDiv(h * perMille * priceFils, 1000 * 100); }
  function zakatOn(fils) { return O.roundDiv(fils * RATE_PER_MILLE, 1000); }

  function pick(map, key, fallback) { return Object.prototype.hasOwnProperty.call(map, key) ? key : fallback; }

  function calculate(input) {
    var errors = {}, v = {};
    MONEY_FIELDS.forEach(function (f) {
      var r = money(input[f[0]], f[1]);
      if (!r.ok) errors[f[0]] = r.message; else v[f[0]] = r.fils;
    });
    var gold = {};
    KARATS.forEach(function (k) {
      var r = grams(input['g' + k]);
      if (!r.ok) errors['g' + k] = r.message; else gold[k] = r.value;
    });
    var worn = grams(input.worn);
    if (!worn.ok) errors.worn = worn.message;
    var silver = grams(input.silver);
    if (!silver.ok) errors.silver = silver.message;

    var standard = input.standard === 'silver' ? 'silver' : 'gold';
    var wornKarat = pick({ '24': 1, '22': 1, '21': 1, '18': 1 }, String(input.wornKarat), '21');
    var fineness = pick(SILVER_FINENESS, String(input.silverFineness), '999');
    var wornRule = input.wornRule === 'count' || input.wornRule === 'exempt' ? input.wornRule : '';
    var hawl = input.hawl === 'no' ? 'no' : 'yes';

    var goldGrams = KARATS.reduce(function (a, k) { return a + (gold[k] || 0); }, 0);
    var needGoldPrice = standard === 'gold' || goldGrams > 0 || (worn.ok && worn.value > 0);
    var gp = { ok: true, fils: 0 };
    if (needGoldPrice || clean(input.goldPrice) !== '') {
      gp = price(input.goldPrice, 'today\u2019s price of one gram of 24K gold', MAX_GOLD_PRICE, '480');
      if (!gp.ok) errors.goldPrice = gp.message;
    }
    var needSilverPrice = standard === 'silver' || (silver.ok && silver.value > 0);
    var sp = { ok: true, fils: 0 };
    if (needSilverPrice || clean(input.silverPrice) !== '') {
      sp = price(input.silverPrice, 'today\u2019s price of one gram of silver', MAX_SILVER_PRICE, '6');
      if (!sp.ok) errors.silverPrice = sp.message;
    }
    if (worn.ok && worn.value > 0 && !wornRule) errors.wornRule = 'Choose whether to count the jewellery you wear. Scholars differ; ask one if you are not sure.';
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    // Assets
    var goldRows = KARATS.filter(function (k) { return gold[k] > 0; }).map(function (k) {
      return { karat: k, grams: gold[k], fils: goldValue(gold[k], k, gp.fils) };
    });
    var goldFils = goldRows.reduce(function (a, r) { return a + r.fils; }, 0);
    var wornFils = worn.value > 0 ? goldValue(worn.value, Number(wornKarat), gp.fils) : 0;
    var wornCounted = wornRule === 'count' ? wornFils : 0;
    var silverFils = silver.value > 0 ? silverValue(silver.value, SILVER_FINENESS[fineness], sp.fils) : 0;

    var assets = v.cash + goldFils + wornCounted + silverFils + v.investments + v.trade + v.receivables + v.resale;
    if (assets === 0 && v.debts === 0 && wornFils === 0) {
      return { ok: false, empty: true, errors: { cash: 'Enter at least one thing you own, for example your cash and bank balances.' } };
    }
    var debtsUsed = Math.min(v.debts, assets);
    var net = assets - debtsUsed;

    var nisabGold = gp.fils ? NISAB_GOLD_G * gp.fils : null;
    var nisabSilver = sp.fils ? NISAB_SILVER_G * sp.fils : null;
    var nisab = standard === 'gold' ? nisabGold : nisabSilver;
    var above = net >= nisab && net > 0;
    var zakat = above ? zakatOn(net) : 0;

    // Pure gold content (hundredths of a gram) for display
    var pureGold = KARATS.reduce(function (a, k) { return a + O.roundDiv((gold[k] || 0) * k, 24); }, 0) +
      (wornRule === 'count' ? O.roundDiv(worn.value * Number(wornKarat), 24) : 0);

    var other = null;
    if (nisabGold !== null && nisabSilver !== null) {
      var otherNisab = standard === 'gold' ? nisabSilver : nisabGold;
      var otherAbove = net >= otherNisab && net > 0;
      other = { standard: standard === 'gold' ? 'silver' : 'gold', nisab: otherNisab, above: otherAbove, zakat: otherAbove ? zakatOn(net) : 0 };
    }

    return {
      ok: true,
      standard: standard, hawl: hawl,
      goldPrice: gp.fils, silverPrice: sp.fils,
      cash: v.cash, investments: v.investments, trade: v.trade, receivables: v.receivables, resale: v.resale,
      goldRows: goldRows, gold: goldFils,
      worn: { grams: worn.value, karat: Number(wornKarat), rule: wornRule, fils: wornFils, counted: wornCounted },
      silver: { grams: silver.value, fineness: fineness, fils: silverFils },
      pureGold: pureGold,
      assets: assets, debts: v.debts, debtsUsed: debtsUsed, net: net,
      nisab: nisab, nisabGold: nisabGold, nisabSilver: nisabSilver,
      above: above, zakat: zakat, gap: above ? 0 : nisab - net,
      wornDifference: wornRule === 'exempt' && wornFils > 0 && (net + wornFils) >= nisab ? zakatOn(net + wornFils) - zakat : 0,
      other: other
    };
  }

  // hundredths of a gram -> "85", "12.5"
  function formatGrams(h) {
    var w = Math.floor(h / 100), d = h % 100;
    var ws = String(w).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (d === 0) return ws;
    return ws + '.' + String(d).padStart(2, '0').replace(/0$/, '');
  }

  var api = {
    CHECKED: CHECKED, RATE_PER_MILLE: RATE_PER_MILLE, NISAB_GOLD_G: NISAB_GOLD_G, NISAB_SILVER_G: NISAB_SILVER_G,
    KARATS: KARATS, MONEY_FIELDS: MONEY_FIELDS,
    grams: grams, goldValue: goldValue, silverValue: silverValue, zakatOn: zakatOn,
    calculate: calculate, formatFils: O.formatFils, formatGrams: formatGrams
  };
  if (isNode) module.exports = api;
  else root.Zakat = api;
})(this);
