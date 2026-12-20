// Unit tests for the UAE loan EMI calculator (node --test).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../site/uae-loan-emi-calculator/loan.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// Independent IRR (Newton's method) to check the bisection in loan.js.
function newtonIrr(P, pay, n) {
  let i = 0.01;
  for (let k = 0; k < 100; k++) {
    const f = pay * (1 - Math.pow(1 + i, -n)) / i - P;
    const d = pay * (n * Math.pow(1 + i, -n - 1) / i - (1 - Math.pow(1 + i, -n)) / (i * i));
    i -= f / d;
  }
  return i;
}

const base = { amount: '100,000', months: '48', rate: '5.99', type: 'reducing', kind: 'personal' };

test('bank KFS example: AED 100,000, 48 months, 5.99% reducing', () => {
  const r = L.calculate(base);
  assert.ok(r.ok);
  assert.equal(r.emi, 234804);                        // AED 2,348.04; KFS shows 2,348
  near(r.totalInterest, 1270600, 100, 'total interest about AED 12,706');
  near(r.flatRate, 3.177, 0.001, 'KFS "equivalent flat rate" 3.177%');
  assert.equal(r.schedule.length, 48);
  assert.equal(r.schedule[47].balance, 0);
  assert.equal(r.totalPaid, r.amount + r.totalInterest);
});

test('flat 3.177% converts back to about 5.99% reducing', () => {
  near(L.flatToReducing(3.177, 48), 5.99, 0.002, 'round trip');
  const r = L.calculate({ ...base, type: 'flat', rate: '3.177' });
  near(r.reducingRate, 5.99, 0.002, 'calculate()');
  assert.equal(r.totalInterest, 1270800);             // 100,000 x 3.177% x 4 = 12,708 exactly
});

test('flat to reducing matches an independent IRR for many cases', () => {
  for (const flat of [1.5, 2.49, 3, 4.75, 7, 12]) {
    for (const n of [6, 12, 24, 36, 48, 60]) {
      const pay = (1 + flat / 100 * n / 12) / n;
      near(L.flatToReducing(flat, n), newtonIrr(1, pay, n) * 1200, 1e-7, `flat ${flat}% ${n}m`);
      near(L.reducingToFlat(L.flatToReducing(flat, n), n), flat, 1e-7, `round trip ${flat}% ${n}m`);
    }
  }
});

test('reducing rate is always higher than the flat rate (and about 1.8x over 4-5 years)', () => {
  const x = L.flatToReducing(3, 48);
  near(x, 5.668, 0.001, '3% flat over 48 months (FAQ says roughly 5.6%)');
  assert.ok(L.flatToReducing(2.5, 60) > 4.5);
});

test('EMI formula matches the textbook annuity', () => {
  // 50,000 at 12% reducing over 12 months: EMI = 4,442.44
  const r = L.calculate({ ...base, amount: '50000', rate: '12', months: '12' });
  assert.equal(r.emi, 444244);
  // schedule month 1: interest = 500.00, principal = 3,942.44
  assert.equal(r.schedule[0].interest, 50000);
  assert.equal(r.schedule[0].principal, 394244);
});

test('flat schedule: equal payments, totals exact, balance ends at zero', () => {
  const r = L.calculate({ ...base, type: 'flat', rate: '2.5', months: '60', amount: '80000', kind: 'car' });
  assert.equal(r.emi, 150000);                        // (80,000 + 10,000) / 60
  assert.equal(r.totalInterest, 1000000);
  assert.ok(r.schedule.every((m) => m.payment === 150000));
  assert.equal(r.schedule[59].balance, 0);
  near(r.reducingRate, 4.7349, 0.0001, 'equivalent reducing');
  const odd = L.calculate({ ...base, type: 'flat', rate: '4.999', months: '7', amount: '33333' });
  assert.equal(odd.totalPaid, 3333300 + Math.round(3333300 * 4.999 * 7 / 1200));
  assert.equal(odd.schedule[6].balance, 0);
});

test('zero interest', () => {
  const r = L.calculate({ ...base, rate: '0', months: '10', amount: '10000' });
  assert.equal(r.emi, 100000);
  assert.equal(r.totalInterest, 0);
  assert.equal(r.flatRate, 0);
  const f = L.calculate({ ...base, rate: '0', months: '10', amount: '10000', type: 'flat' });
  assert.equal(f.reducingRate, 0);
});

test('APR with a processing fee is above the rate; no fee = same as the rate', () => {
  const none = L.calculate(base);
  near(none.apr, 5.99, 1e-6, 'no fee');
  const pctFee = L.calculate({ ...base, fee: '1.05%' });
  assert.equal(pctFee.fee, 105000);
  near(pctFee.apr, newtonIrr(100000 - 1050, 100000 * 0.0599 / 12 / (1 - Math.pow(1 + 0.0599 / 12, -48)), 48) * 1200, 1e-6, 'IRR on amount minus fee');
  near(pctFee.apr, 6.53, 0.005, 'about 6.53% (bank KFS shows 6.48% with its own method)');
  const aedFee = L.calculate({ ...base, fee: '1,050' });
  assert.equal(aedFee.fee, 105000);
  near(aedFee.apr, pctFee.apr, 1e-9, 'percent and AED give the same');
});

test('early settlement: 1% fee + VAT, personal cap AED 10,000, car no cap', () => {
  const r = L.calculate({ ...base, settleAfter: '24' });
  const s = r.settle;
  assert.equal(s.outstanding, r.schedule[23].balance);
  assert.equal(s.fee, Math.round(s.outstanding / 100));
  assert.equal(s.vat, Math.round(s.fee * 0.05));
  assert.equal(s.pay, s.outstanding + s.fee + s.vat);
  const rest = r.schedule.slice(24).reduce((a, m) => a + m.payment, 0);
  assert.equal(s.remaining, rest);
  assert.equal(s.saving, rest - s.pay);
  assert.ok(s.saving > 0);
  // Cap
  const big = L.settlementFee(200000000, 'personal');  // AED 2,000,000 outstanding
  assert.deepEqual([big.fee, big.vat, big.total, big.capped], [1000000, 50000, 1050000, true]);
  const car = L.settlementFee(200000000, 'car');
  assert.deepEqual([car.fee, car.capped], [2000000, false]);
});

test('warnings: over 48 months for personal, 50% of salary, 20x salary', () => {
  assert.deepEqual(L.calculate({ ...base, months: '60' }).notes, ['over48']);
  assert.deepEqual(L.calculate({ ...base, months: '60', kind: 'car' }).notes, []);
  const r = L.calculate({ ...base, salary: '4,000' });
  assert.ok(r.notes.includes('dbr'));
  assert.ok(r.notes.includes('20x'));
  near(r.salaryShare, 58.701, 0.001, 'share');
  assert.deepEqual(L.calculate({ ...base, salary: '10000' }).notes, []);
});

test('input validation', () => {
  const bad = (over, field, text) => {
    const r = L.calculate({ ...base, ...over });
    assert.equal(r.ok, false);
    assert.match(r.errors[field], text);
  };
  bad({ amount: '' }, 'amount', /loan amount/);
  bad({ amount: '500' }, 'amount', /at least AED 1,000/);
  bad({ amount: '20,000,000' }, 'amount', /10,000,000 or less/);
  bad({ amount: '1,00,000' }, 'amount', /commas/);
  bad({ amount: 'abc' }, 'amount', /numbers only/);
  bad({ rate: '' }, 'rate', /interest rate/);
  bad({ rate: '-2' }, 'rate', /negative/);
  bad({ rate: '51' }, 'rate', /50%/);
  bad({ rate: '3.1234' }, 'rate', /3 decimal/);
  bad({ months: '0' }, 'months', /at least 1/);
  bad({ months: '61' }, 'months', /60 months or fewer/);
  bad({ months: '12.5' }, 'months', /whole months/);
  bad({ fee: '200%' }, 'fee', /percent|10%/);
  bad({ fee: '100000' }, 'fee', /less than the loan/);
  bad({ settleAfter: '48' }, 'settleAfter', /1 to 47/);
  bad({ settleAfter: 'x' }, 'settleAfter', /whole number/);
  bad({ salary: 'abc' }, 'salary', /numbers only/);
  assert.ok(L.calculate({ ...base, amount: 'AED 100000', rate: '5.99%', months: '48 months' }).ok);
});

test('page: scripts, sources, checked date and site links', () => {
  const root = path.join(__dirname, '..', 'site');
  const html = fs.readFileSync(path.join(root, 'uae-loan-emi-calculator', 'index.html'), 'utf8');
  assert.ok(html.includes('../uae-overtime-calculator/overtime.js'));
  assert.ok(html.indexOf('overtime.js') < html.indexOf('loan.js'));
  assert.ok(html.includes('Rules checked on ' + L.CHECKED));
  assert.ok(html.includes('rulebook.centralbank.ae'));
  assert.ok(!html.includes('uae-final-settlement-calculator'), 'no link to the unpublished Week 7 page');
  assert.ok(fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8').includes('uae-loan-emi-calculator/'));
  assert.ok(fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('href="uae-loan-emi-calculator/"'));
  for (const p of ['uae-gratuity-calculator', 'uae-working-days-calculator', 'uae-vat-calculator', 'uae-overtime-calculator', 'uae-leave-salary-calculator']) {
    assert.ok(fs.readFileSync(path.join(root, p, 'index.html'), 'utf8').includes('../uae-loan-emi-calculator/'), p);
  }
});
