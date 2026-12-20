/*
 * UAE personal and car loan estimate: monthly instalment (EMI), flat vs reducing rate,
 * total interest, cost with fees, repayment schedule and early settlement.
 * Sources (checked 20 December 2026):
 *   - CBUAE Regulation No. 29/2011 regarding Bank Loans and Other Services Offered to Individual
 *     Customers (consolidated 24/06/2022): Art 2(b) personal loan max 20 x salary; Art 2(c) max 48
 *     months; Art 3(c) car loan max 60 months; Art 6(b) interest "on basis of the reducing balance
 *     of the loan on annual basis"; Art 7(a) all deductions max 50% of gross salary.
 *   - Notice No. 2901/2011, Art 6 clarification 5: a bank quoting a "flat" rate must state the
 *     equivalent effective rate side by side.
 *   - Appendix 2 (fee caps, exclusive of VAT): consumer loans early settlement and partial payment
 *     1% max AED 10,000; car loans early settlement 1% of the outstanding.
 *   - Consumer Protection Standards (2021), 2.1.3: banks must give the expected APR.
 * Method:
 *   - Flat: interest = amount x flat rate x years, spread evenly: EMI = (amount + interest) / months.
 *   - Reducing: EMI = P i / (1 - (1 + i)^-n), i = annual rate / 12.
 *   - Equivalent reducing rate of a flat loan = 12 x the monthly rate i that makes the
 *     present value of the EMIs equal the amount (an IRR, found by bisection).
 *   - Cost with fees (APR estimate) = the same IRR, on the amount minus the upfront fee.
 *   - Schedule: interest each month = balance x i, rounded to the fils; the last payment clears
 *     the balance (for a flat loan it also makes the total equal amount + flat interest).
 * No dependencies, no network. Uses Overtime.roundDiv / formatFils (../uae-overtime-calculator/overtime.js).
 */
(function (root) {
  'use strict';

  var O = (typeof module !== 'undefined' && module.exports) ? require('../uae-overtime-calculator/overtime.js') : root.Overtime;
  var CHECKED = '20 December 2026';
  var MAX_AMOUNT_FILS = 1000000000; // AED 10,000,000
  var MIN_AMOUNT_FILS = 100000;     // AED 1,000
  var MAX_MONTHS = 60;
  var PERSONAL_MAX_MONTHS = 48;
  var MAX_RATE = 50;                // percent a year
  var VAT_PERCENT = 5;
  var SETTLE_CAP_FILS = 1000000;    // AED 10,000 before VAT (consumer loans)

  function clean(text) { return String(text == null ? '' : text).trim().replace(/[\s\u00a0\u202f]/g, ''); }

  // "120,000" / "AED 50000.50" -> whole fils, within [min, max].
  function parseMoney(text, what, min, max) {
    var s = clean(text).replace(/^(aed|dhs?|د\.إ)/i, '').replace(/(aed|dhs?)$/i, '');
    if (s === '') return { ok: false, empty: true, message: 'Enter the ' + what + ' in AED.' };
    if (s.indexOf(',') !== -1) {
      if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return { ok: false, message: 'Use a dot for decimals and commas only between thousands, for example 85,000.50.' };
      s = s.replace(/,/g, '');
    }
    if (/^-/.test(s)) return { ok: false, message: 'Enter an amount above zero.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example 50,000.' };
    var p = s.split('.'), dec = p[1] || '';
    if (dec.length > 2) return { ok: false, message: 'Use at most 2 decimal places (fils).' };
    var whole = (p[0] || '0').replace(/^0+(?=\d)/, '');
    if (whole.length > 9) return { ok: false, message: 'Enter AED ' + O.formatFils(max).replace(/\.00$/, '') + ' or less.' };
    var fils = Number(whole) * 100 + Number((dec + '00').slice(0, 2));
    if (fils < min) return { ok: false, message: 'Enter at least AED ' + O.formatFils(min).replace(/\.00$/, '') + '.' };
    if (fils > max) return { ok: false, message: 'Enter AED ' + O.formatFils(max).replace(/\.00$/, '') + ' or less.' };
    return { ok: true, fils: fils };
  }

  // "3.49", "3.49%" -> 3.49 (percent a year), 0 to 50, at most 3 decimals.
  function parseRate(text) {
    var s = clean(text).replace(/%$/, '');
    if (s === '') return { ok: false, empty: true, message: 'Enter the interest rate the bank quoted, for example 3.5.' };
    if (/^-/.test(s)) return { ok: false, message: 'The rate cannot be negative.' };
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, message: 'Use numbers only, for example 3.5 or 6.99.' };
    if ((s.split('.')[1] || '').length > 3) return { ok: false, message: 'Use at most 3 decimal places, for example 3.125.' };
    var r = Number(s);
    if (r > MAX_RATE) return { ok: false, message: 'Enter a rate of 50% a year or less.' };
    return { ok: true, value: r };
  }

  function parseMonths(text) {
    var s = clean(text).replace(/(months?|m)$/i, '');
    if (s === '') return { ok: false, empty: true, message: 'Enter the number of months, for example 48.' };
    if (!/^\d+$/.test(s)) return { ok: false, message: 'Enter whole months, for example 36 or 48.' };
    var n = Number(s);
    if (n < 1) return { ok: false, message: 'Enter at least 1 month.' };
    if (n > MAX_MONTHS) return { ok: false, message: 'Enter 60 months or fewer. UAE personal and car loans run at most 48 and 60 months; this tool is not for home loans.' };
    return { ok: true, value: n };
  }

  // Fee: empty = 0, "1%" = percent of the loan amount, "1,050" = AED.
  function parseFee(text, amountFils) {
    var s = clean(text);
    if (s === '') return { ok: true, fils: 0, percent: null };
    if (/%$/.test(s)) {
      var r = parseRate(s);
      if (!r.ok) return { ok: false, message: 'Enter the fee as a percent like 1.05% or an amount like 1,050.' };
      if (r.value > 10) return { ok: false, message: 'A fee above 10% of the loan looks wrong. Check the offer.' };
      return { ok: true, fils: Math.round(amountFils * r.value / 100), percent: r.value };
    }
    var m = parseMoney(s, 'fee', 0, MAX_AMOUNT_FILS);
    if (!m.ok) return { ok: false, message: m.message };
    if (m.fils >= amountFils) return { ok: false, message: 'The fee must be less than the loan amount.' };
    return { ok: true, fils: m.fils, percent: null };
  }

  function parseOptionalInt(text, label) {
    var s = clean(text);
    if (s === '') return { ok: true, value: null };
    if (!/^\d+$/.test(s)) return { ok: false, message: 'Enter a whole number of ' + label + '.' };
    return { ok: true, value: Number(s) };
  }

  // Present value of n equal payments at monthly rate i.
  function pv(payment, i, n) { return i === 0 ? payment * n : payment * (1 - Math.pow(1 + i, -n)) / i; }

  // Monthly rate i with pv(payment, i, n) = principal. Bisection: pv falls as i rises.
  function monthlyIrr(principal, payment, n) {
    if (payment * n <= principal) return 0;
    var lo = 0, hi = 1;
    for (var k = 0; k < 200; k++) {
      var mid = (lo + hi) / 2;
      if (pv(payment, mid, n) > principal) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  function reducingEmi(principal, annualPercent, n) {
    var i = annualPercent / 1200;
    return i === 0 ? principal / n : principal * i / (1 - Math.pow(1 + i, -n));
  }

  function flatToReducing(flatPercent, n) {
    var emi = (1 + flatPercent / 100 * n / 12) / n;
    return monthlyIrr(1, emi, n) * 1200;
  }

  function reducingToFlat(reducingPercent, n) {
    var emi = reducingEmi(1, reducingPercent, n);
    return (emi * n - 1) / (n / 12) * 100;
  }

  // Repayment schedule in fils.
  // totalFils (optional, flat loans): the last payment makes the total match amount + flat interest.
  function schedule(principal, emiFils, i, n, totalFils) {
    var rows = [], bal = principal;
    for (var m = 1; m <= n; m++) {
      var interest = Math.round(bal * i);
      if (m === n && totalFils) interest = Math.max(0, totalFils - emiFils * (n - 1) - bal);
      var pay = m === n ? bal + interest : Math.min(emiFils, bal + interest);
      var princ = pay - interest;
      bal -= princ;
      rows.push({ month: m, payment: pay, interest: interest, principal: princ, balance: bal });
      if (bal <= 0) break;
    }
    return rows;
  }

  function settlementFee(outstanding, kind) {
    var fee = O.roundDiv(outstanding, 100);           // 1%
    var capped = false;
    if (kind !== 'car' && fee > SETTLE_CAP_FILS) { fee = SETTLE_CAP_FILS; capped = true; }
    var vat = O.roundDiv(fee * VAT_PERCENT, 100);
    return { fee: fee, vat: vat, total: fee + vat, capped: capped };
  }

  // input: { amount, months, rate, type: 'flat'|'reducing', kind: 'personal'|'car', fee, salary, settleAfter }
  function calculate(input) {
    var errors = {};
    var kind = input.kind === 'car' ? 'car' : 'personal';
    var type = input.type === 'flat' ? 'flat' : 'reducing';
    var a = parseMoney(input.amount, 'loan amount', MIN_AMOUNT_FILS, MAX_AMOUNT_FILS);
    var n = parseMonths(input.months);
    var r = parseRate(input.rate);
    if (!a.ok) errors.amount = a.message;
    if (!n.ok) errors.months = n.message;
    if (!r.ok) errors.rate = r.message;
    var f = a.ok ? parseFee(input.fee, a.fils) : { ok: true, fils: 0 };
    if (!f.ok) errors.fee = f.message;
    var sal = clean(input.salary) === '' ? { ok: true, fils: null } : parseMoney(input.salary, 'salary', 100, 100000000);
    if (!sal.ok) errors.salary = sal.message;
    var st = parseOptionalInt(input.settleAfter, 'payments');
    if (!st.ok) errors.settleAfter = st.message;
    else if (st.value !== null && n.ok && (st.value < 1 || st.value >= n.value)) errors.settleAfter = 'Enter a number from 1 to ' + (n.value - 1) + ' (payments made before you settle).';
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var P = a.fils, months = n.value, rate = r.value, i, emiExact, flatRate, reducingRate;
    if (type === 'flat') {
      emiExact = (P + P * rate / 100 * months / 12) / months;
      i = monthlyIrr(P, emiExact, months);
      flatRate = rate;
      reducingRate = i * 1200;
    } else {
      i = rate / 1200;
      emiExact = reducingEmi(P, rate, months);
      reducingRate = rate;
      flatRate = reducingToFlat(rate, months);
    }
    var emi = Math.round(emiExact);
    var flatTotal = type === 'flat' ? P + Math.round(P * rate * months / 1200) : 0;
    var rows = schedule(P, emi, i, months, flatTotal);
    var totalPaid = 0, totalInterest = 0;
    rows.forEach(function (row) { totalPaid += row.payment; totalInterest += row.interest; });
    var apr = monthlyIrr(P - f.fils, emiExact, months) * 1200;

    var notes = [];
    if (kind === 'personal' && months > PERSONAL_MAX_MONTHS) notes.push('over48');
    var salaryShare = null;
    if (sal.fils) {
      salaryShare = emi / sal.fils * 100;
      if (salaryShare > 50) notes.push('dbr');
      if (kind === 'personal' && P > sal.fils * 20) notes.push('20x');
    }

    var settle = null;
    if (st.value !== null) {
      var row = rows[st.value - 1];
      var outstanding = row.balance;
      var fee = settlementFee(outstanding, kind);
      var remaining = 0;
      for (var k = st.value; k < rows.length; k++) remaining += rows[k].payment;
      settle = { after: st.value, outstanding: outstanding, fee: fee.fee, vat: fee.vat, feeTotal: fee.total, capped: fee.capped,
        pay: outstanding + fee.total, remaining: remaining, saving: remaining - outstanding - fee.total };
    }

    return {
      ok: true, kind: kind, type: type, amount: P, months: months, rate: rate,
      emi: emi, totalPaid: totalPaid, totalInterest: totalInterest,
      flatRate: flatRate, reducingRate: reducingRate, apr: apr,
      fee: f.fils, feePercent: f.percent, salary: sal.fils, salaryShare: salaryShare,
      schedule: rows, settle: settle, notes: notes
    };
  }

  function formatRate(x) { return (Math.round(x * 100) / 100).toFixed(2); }

  var api = {
    CHECKED: CHECKED, parseMoney: parseMoney, parseRate: parseRate, parseMonths: parseMonths, parseFee: parseFee,
    pv: pv, monthlyIrr: monthlyIrr, reducingEmi: reducingEmi, flatToReducing: flatToReducing, reducingToFlat: reducingToFlat,
    schedule: schedule, settlementFee: settlementFee, calculate: calculate, formatRate: formatRate, formatFils: O.formatFils
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Loan = api;
})(this);
