/*
 * UAE home loan (mortgage) estimate: how much you can borrow, the monthly instalment,
 * and the cash you need upfront to buy a ready property in Dubai.
 * Sources (checked 20 December 2026):
 *   - CBUAE Regulation No. 31/2013 regarding Mortgage Loans, consolidated 08/04/2020
 *     (amended by Board Resolutions 96/2019 and 31/2/2020), Article 3:
 *       3.1 debt burden ratio (all loan payments) at most 50% of gross salary and regular income;
 *           lenders should stress-test 2 to 4 points above the current rate.
 *       3.2 loan-to-value: nationals first home 85% (value <= AED 5m) / 75% (above);
 *           expatriates first home 80% ("less than" AED 5m) / 70% ("more than" AED 5m);
 *           second home or investment: nationals 65%, expatriates 60%; off-plan 50% for everyone.
 *           The rule does not say which band exactly AED 5,000,000 falls in for expatriates:
 *           we use 80% (the same "up to and including" wording as for nationals) and say so.
 *       3.3 maximum tenor 25 years; age at last repayment is set by each lender.
 *       3.4 maximum loan: nationals 8 x annual income, expatriates 7 x annual income.
 *   - Regulation 29/2011 Appendix 2 as amended by Notice 3986/2019: home loan early or partial
 *     settlement fee at most 1% of the outstanding balance or AED 10,000, whichever is less.
 *   - Dubai Land Department e-services pages (sale registration, mortgage registration):
 *     transfer fee 4% of the price (the DLD page splits it 2% buyer + 2% seller; in practice
 *     buyers usually pay all 4%); service partner (trustee) AED 4,000 + VAT from AED 500,000,
 *     AED 2,000 + VAT below; title deed AED 250; knowledge and innovation fees AED 10 each;
 *     mortgage registration 0.25% of the loan; mortgage service partner AED 4,000 + VAT.
 *   - Agent commission (about 2% + VAT), bank processing fee (about 0.5% to 1% + VAT) and
 *     valuation (about AED 2,500 to 3,500 + VAT) are market practice, not fixed by law:
 *     the user can change them.
 * Method:
 *   - EMI = P i / (1 - (1 + i)^-n), i = annual rate / 12, n = years x 12, rounded to the fils.
 *   - Maximum loan allowed by the 50% ratio = (50% of income - other monthly payments)
 *     x (1 - (1 + i)^-n) / i, rounded down to the whole dirham.
 *   - Maximum loan = the lowest of the loan-to-value, ratio and income-multiple limits.
 * All money is in whole fils (integers). No dependencies, no network.
 * Uses Overtime.roundDiv / formatFils (../uae-overtime-calculator/overtime.js).
 */
(function (root) {
  'use strict';

  var O = (typeof module !== 'undefined' && module.exports) ? require('../uae-overtime-calculator/overtime.js') : root.Overtime;
  var CHECKED = '20 December 2026';
  var AED = 100;                        // fils in a dirham
  var MIN_PRICE = 100000 * AED;
  var MAX_PRICE = 100000000 * AED;
  var MIN_INCOME = 1000 * AED;
  var MAX_INCOME = 10000000 * AED;
  var BAND = 5000000 * AED;             // AED 5 million loan-to-value band
  var MAX_YEARS = 25;
  var MAX_RATE = 20;
  var DBR_PERCENT = 50;
  var STRESS_POINTS = 2;
  var VAT_PERCENT = 5;
  var DLD_DEED = 270 * AED;             // title deed 250 + knowledge 10 + innovation 10
  var TRUSTEE_HIGH = 4000 * AED;        // + VAT, price from AED 500,000
  var TRUSTEE_LOW = 2000 * AED;         // + VAT, price below AED 500,000
  var TRUSTEE_BAND = 500000 * AED;
  var MORTGAGE_TRUSTEE = 4000 * AED;    // + VAT
  var SETTLE_CAP = 10000 * AED;

  function clean(text) { return String(text == null ? '' : text).trim().replace(/[\s\u00a0\u202f]/g, ''); }
  function aedText(fils) { return 'AED ' + O.formatFils(fils).replace(/\.00$/, ''); }

  // "1,500,000" / "AED 25000.50" -> whole fils within [min, max]. allowZero lets "0" through.
  function parseMoney(text, what, min, max, example) {
    var s = clean(text).replace(/^(aed|dhs?)/i, '').replace(/(aed|dhs?)$/i, '');
    if (s === '') return { ok: false, empty: true, message: 'Enter ' + what + ' in AED, for example ' + example + '.' };
    if (s.indexOf(',') !== -1) {
      if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return { ok: false, message: 'Use commas only between thousands, for example ' + example + '.' };
      s = s.replace(/,/g, '');
    }
    if (/^-/.test(s)) return { ok: false, message: 'The amount cannot be negative.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example ' + example + '.' };
    var p = s.split('.'), dec = p[1] || '';
    if (dec.length > 2) return { ok: false, message: 'Use at most 2 decimal places (fils).' };
    var whole = (p[0] || '0').replace(/^0+(?=\d)/, '');
    if (whole.length > 10) return { ok: false, message: 'Enter ' + aedText(max) + ' or less.' };
    var fils = Number(whole) * AED + Number((dec + '00').slice(0, 2));
    if (fils < min) return { ok: false, message: 'Enter at least ' + aedText(min) + '.' };
    if (fils > max) return { ok: false, message: 'Enter ' + aedText(max) + ' or less.' };
    return { ok: true, fils: fils };
  }

  // "4.25" or "4.25%" -> number of percent, 0..max, at most 3 decimals.
  function parsePercent(text, max, example) {
    var s = clean(text).replace(/%$/, '');
    if (s === '') return { ok: false, empty: true, message: 'Enter a percentage, for example ' + example + '.' };
    if (/^-/.test(s)) return { ok: false, message: 'The percentage cannot be negative.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example ' + example + '.' };
    if ((s.split('.')[1] || '').length > 3) return { ok: false, message: 'Use at most 3 decimal places.' };
    var v = Number(s);
    if (v > max) return { ok: false, message: 'Enter ' + max + '% or less.' };
    return { ok: true, value: v, thousandths: Math.round(v * 1000) };
  }

  function parseWhole(text, min, max, empty, tooHigh) {
    var s = clean(text).replace(/(years?|yrs?)$/i, '');
    if (s === '') return { ok: false, empty: true, message: empty };
    if (!/^\d+$/.test(s)) return { ok: false, message: 'Enter a whole number.' };
    var n = Number(s);
    if (n < min) return { ok: false, message: 'Enter at least ' + min + '.' };
    if (n > max) return { ok: false, message: tooHigh };
    return { ok: true, value: n };
  }

  // percent given in thousandths of a percent (2% = 2000): fils x t / 100,000
  function pctOf(fils, thousandths) { return O.roundDiv(fils * thousandths, 100000); }
  function vatOn(fils) { return O.roundDiv(fils * VAT_PERCENT, 100); }

  function ltvPercent(residency, home, stage, priceFils) {
    if (stage === 'offplan') return 50;
    if (residency === 'national') return home === 'first' ? (priceFils <= BAND ? 85 : 75) : 65;
    return home === 'first' ? (priceFils <= BAND ? 80 : 70) : 60;
  }

  // Annuity factor (1 - (1+i)^-n) / i for an annual percent and n months.
  function annuityFactor(annualPercent, n) {
    var i = annualPercent / 1200;
    return i === 0 ? n : (1 - Math.pow(1 + i, -n)) / i;
  }
  function emiFor(principalFils, annualPercent, n) {
    if (principalFils <= 0) return 0;
    return Math.round(principalFils / annuityFactor(annualPercent, n));
  }
  function floorToDirham(fils) { return Math.max(0, Math.floor(fils / AED) * AED); }

  // Upfront costs for a ready property in Dubai. Returns rows [key, label, fils] and totals.
  function upfrontCosts(o) {
    var rows = [];
    var transferPct = o.transfer === 'split' ? 2000 : 4000; // thousandths of a percent
    var transfer = pctOf(o.price, transferPct);
    var trusteeBase = o.price >= TRUSTEE_BAND ? TRUSTEE_HIGH : TRUSTEE_LOW;
    var agent = pctOf(o.price, o.agentT);
    rows.push(['down', 'Down payment', o.price - o.loan]);
    rows.push(['transfer', 'DLD transfer fee (' + (transferPct / 1000) + '% of the price)', transfer]);
    rows.push(['trustee', 'Trustee office fee + VAT', trusteeBase + vatOn(trusteeBase)]);
    rows.push(['deed', 'Title deed and DLD admin', DLD_DEED]);
    if (agent > 0) rows.push(['agent', 'Agent commission (' + o.agentPct + '%) + VAT', agent + vatOn(agent)]);
    if (o.loan > 0) {
      var reg = pctOf(o.loan, 250) + DLD_DEED;
      var bank = pctOf(o.loan, o.bankT);
      rows.push(['mreg', 'Mortgage registration (0.25% of the loan + AED 270)', reg]);
      rows.push(['mtrustee', 'Mortgage trustee fee + VAT', MORTGAGE_TRUSTEE + vatOn(MORTGAGE_TRUSTEE)]);
      if (bank > 0) rows.push(['bank', 'Bank processing fee (' + o.bankPct + '%) + VAT', bank + vatOn(bank)]);
      if (o.valuation > 0) rows.push(['valuation', 'Property valuation + VAT', o.valuation + vatOn(o.valuation)]);
    }
    var total = 0;
    rows.forEach(function (r) { total += r[2]; });
    return { rows: rows, total: total, fees: total - (o.price - o.loan) };
  }

  function calculate(input) {
    var errors = {};
    var residency = input.residency === 'national' ? 'national' : 'expat';
    var home = input.home === 'second' ? 'second' : 'first';
    var stage = input.stage === 'offplan' ? 'offplan' : 'ready';
    var transfer = input.transfer === 'split' ? 'split' : 'buyer';

    var price = parseMoney(input.price, 'the property price', MIN_PRICE, MAX_PRICE, '1,500,000');
    var income = parseMoney(input.income, 'your monthly income', MIN_INCOME, MAX_INCOME, '30,000');
    var rate = parsePercent(input.rate, MAX_RATE, '4.25');
    var years = parseWhole(input.years, 1, 100, 'Enter the loan term in years, for example 25.',
      'UAE home loans run at most 25 years (Central Bank Regulation 31/2013, Article 3.3).');
    if (years.ok && years.value > MAX_YEARS) years = { ok: false, message: 'UAE home loans run at most 25 years (Central Bank Regulation 31/2013, Article 3.3).' };
    var debts = clean(input.debts) === '' ? { ok: true, fils: 0 } : parseMoney(input.debts, 'your other monthly payments', 0, MAX_INCOME, '2,500');
    var loanIn = clean(input.loan) === '' ? { ok: true, fils: null } : parseMoney(input.loan, 'the loan you want', 0, MAX_PRICE, '1,000,000');
    var age = clean(input.age) === '' ? { ok: true, value: null } : parseWhole(input.age, 18, 80, '', 'Enter an age of 80 or less.');
    var agent = clean(input.agent) === '' ? { ok: true, value: 0, thousandths: 0 } : parsePercent(input.agent, 5, '2');
    var bankFee = clean(input.bankFee) === '' ? { ok: true, value: 0, thousandths: 0 } : parsePercent(input.bankFee, 3, '1');
    var valuation = clean(input.valuation) === '' ? { ok: true, fils: 0 } : parseMoney(input.valuation, 'the valuation fee', 0, 50000 * AED, '3,000');

    [['price', price], ['income', income], ['rate', rate], ['years', years], ['debts', debts], ['loan', loanIn],
      ['age', age], ['agent', agent], ['bankFee', bankFee], ['valuation', valuation]].forEach(function (p) {
      if (!p[1].ok) errors[p[0]] = p[1].message;
    });
    if (price.ok && loanIn.ok && loanIn.fils !== null && loanIn.fils > price.fils) errors.loan = 'The loan cannot be more than the price.';
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var n = years.value * 12;
    var ltv = ltvPercent(residency, home, stage, price.fils);
    var multiple = residency === 'national' ? 8 : 7;
    var dbrRoom = O.roundDiv(income.fils * DBR_PERCENT, 100) - debts.fils;

    var limits = {
      ltv: floorToDirham(O.roundDiv(price.fils * ltv, 100)) ,
      dbr: dbrRoom > 0 ? floorToDirham(Math.floor(dbrRoom * annuityFactor(rate.value, n))) : 0,
      income: income.fils * 12 * multiple
    };
    var maxLoan = Math.min(limits.ltv, limits.dbr, limits.income);
    var binding = maxLoan === limits.ltv ? 'ltv' : (maxLoan === limits.dbr ? 'dbr' : 'income');

    if (loanIn.fils !== null && loanIn.fils > maxLoan) {
      var why = { ltv: 'the ' + ltv + '% loan-to-value limit', dbr: 'the 50% debt burden limit', income: 'the ' + multiple + ' x annual income limit' }[binding];
      errors.loan = 'The most you can borrow here is ' + aedText(maxLoan) + ', because of ' + why + '. Leave this empty to use the maximum.';
      return { ok: false, errors: errors };
    }
    var loan = loanIn.fils === null ? maxLoan : loanIn.fils;

    var emi = emiFor(loan, rate.value, n);
    var totalPaid = emi * n;
    var stressRate = rate.value + STRESS_POINTS;
    var stressEmi = emiFor(loan, stressRate, n);
    var dbr = (emi + debts.fils) / income.fils * 100;
    var stressDbr = (stressEmi + debts.fils) / income.fils * 100;
    var costs = upfrontCosts({ price: price.fils, loan: loan, transfer: transfer, agentT: agent.thousandths, agentPct: agent.value,
      bankT: bankFee.thousandths, bankPct: bankFee.value, valuation: valuation.fils });

    var settleFee = Math.min(pctOf(loan, 1000), SETTLE_CAP);
    return {
      ok: true,
      checked: CHECKED,
      residency: residency, home: home, stage: stage, transfer: transfer,
      price: price.fils, income: income.fils, debts: debts.fils, rate: rate.value, years: years.value, months: n,
      ltvPercent: ltv, multiple: multiple, limits: limits, maxLoan: maxLoan, binding: binding,
      loan: loan, chosenLoan: loanIn.fils !== null, downPayment: price.fils - loan,
      downPercent: (price.fils - loan) / price.fils * 100,
      emi: emi, totalPaid: totalPaid, totalInterest: Math.max(0, totalPaid - loan),
      dbr: dbr, stressRate: stressRate, stressEmi: stressEmi, stressDbr: stressDbr,
      dbrRoom: dbrRoom,
      ageAtEnd: age.value === null ? null : age.value + years.value,
      costs: costs, cashNeeded: costs.total,
      settleFeeNow: settleFee
    };
  }

  function formatPercent(x) {
    var r = Math.round(x * 10) / 10;
    return (r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)) + '%';
  }

  var api = {
    calculate: calculate, ltvPercent: ltvPercent, emiFor: emiFor, annuityFactor: annuityFactor, upfrontCosts: upfrontCosts,
    parseMoney: parseMoney, parsePercent: parsePercent, formatFils: O.formatFils, formatPercent: formatPercent, aedText: aedText,
    CHECKED: CHECKED
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Mortgage = api;
})(this);
