// Unit tests for the UAE home loan calculator: node --test tests/mortgage.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../site/uae-home-loan-calculator/mortgage.js');

const base = { residency: 'expat', home: 'first', stage: 'ready', transfer: 'buyer', price: '1,500,000', income: '30,000', debts: '', rate: '4.5', years: '25', loan: '', age: '', agent: '2', bankFee: '1', valuation: '3,000' };
const calc = (over) => M.calculate(Object.assign({}, base, over));

test('loan-to-value limits follow CBUAE Regulation 31/2013 Article 3.2', () => {
  const five = 500000000; // AED 5m in fils
  assert.equal(M.ltvPercent('expat', 'first', 'ready', five), 80);
  assert.equal(M.ltvPercent('expat', 'first', 'ready', five + 1), 70);
  assert.equal(M.ltvPercent('national', 'first', 'ready', five), 85);
  assert.equal(M.ltvPercent('national', 'first', 'ready', five + 1), 75);
  assert.equal(M.ltvPercent('expat', 'second', 'ready', 100000000), 60);
  assert.equal(M.ltvPercent('national', 'second', 'ready', 100000000), 65);
  assert.equal(M.ltvPercent('expat', 'first', 'offplan', 100000000), 50);
  assert.equal(M.ltvPercent('national', 'first', 'offplan', 100000000), 50);
});

test('EMI matches the standard annuity formula (1,000,000 at 4.5% for 25 years = 5,558.32)', () => {
  // P i / (1 - (1+i)^-n) = 5558.3247...
  assert.equal(M.emiFor(100000000, 4.5, 300), 555832);
  assert.equal(M.emiFor(120000000, 4.5, 300), 666999);
  assert.equal(M.emiFor(120000000, 0, 300), 400000); // zero rate: straight division
});

test('worked example on the page: expat, AED 1.5m, AED 30,000 a month, 4.5%, 25 years', () => {
  const r = calc({});
  assert.equal(r.ok, true);
  assert.equal(r.limits.ltv, 120000000);
  assert.equal(r.limits.dbr, 269865400);    // AED 2,698,654
  assert.equal(r.limits.income, 252000000); // 7 x 360,000
  assert.equal(r.binding, 'ltv');
  assert.equal(r.loan, 120000000);
  assert.equal(r.downPayment, 30000000);
  assert.equal(r.emi, 666999);
  assert.equal(Math.round(r.dbr * 10) / 10, 22.2);
  const byKey = Object.fromEntries(r.costs.rows.map((x) => [x[0], x[2]]));
  assert.deepEqual(byKey, {
    down: 30000000, transfer: 6000000, trustee: 420000, deed: 27000, agent: 3150000,
    mreg: 327000, mtrustee: 420000, bank: 1260000, valuation: 315000
  });
  assert.equal(r.cashNeeded, 41919000); // AED 419,190
  assert.equal(r.settleFeeNow, 1000000); // 1% of 1.2m = 12,000, capped at 10,000
});

test('debt burden limit binds when income is low or other payments are high', () => {
  const r = calc({ income: '15,000', debts: '3,000' });
  // room = 7,500 - 3,000 = 4,500 a month
  assert.equal(r.binding, 'dbr');
  assert.equal(r.dbrRoom, 450000);
  assert.ok(Math.abs(r.dbr - 50) < 0.01, 'payments use the full 50%');
  const none = calc({ income: '10,000', debts: '5,000' });
  assert.equal(none.maxLoan, 0);
  assert.equal(none.loan, 0);
});

test('income multiple binds for a national with a big LTV and low rate', () => {
  const r = calc({ residency: 'national', price: '3,000,000', income: '25,000', rate: '1' });
  // LTV 85% = 2.55m; income 8 x 300,000 = 2.4m; DBR 12,500/month at 1% = 3.3m
  assert.equal(r.limits.income, 240000000);
  assert.equal(r.binding, 'income');
  assert.equal(r.loan, 240000000);
});

test('above AED 5m an expat may borrow only 70%; second home 60%; off-plan 50%', () => {
  assert.equal(calc({ price: '6,000,000', income: '200,000' }).loan, 420000000);
  assert.equal(calc({ home: 'second', income: '200,000' }).loan, 90000000);
  assert.equal(calc({ stage: 'offplan', income: '200,000' }).loan, 75000000);
});

test('a chosen loan is used, a loan above the maximum is refused, 0 means cash', () => {
  const r = calc({ loan: '1,000,000' });
  assert.equal(r.loan, 100000000);
  assert.equal(r.chosenLoan, true);
  assert.equal(r.downPayment, 50000000);
  const tooMuch = calc({ loan: '1,300,000' });
  assert.equal(tooMuch.ok, false);
  assert.match(tooMuch.errors.loan, /AED 1,200,000.*80% loan-to-value/);
  const cash = calc({ loan: '0' });
  assert.equal(cash.loan, 0);
  assert.equal(cash.emi, 0);
  assert.ok(!cash.costs.rows.some((x) => ['mreg', 'mtrustee', 'bank', 'valuation'].includes(x[0])), 'no mortgage fees for cash');
  assert.equal(cash.cashNeeded, 150000000 + 6000000 + 420000 + 27000 + 3150000);
});

test('split transfer fee, no agent, cheaper trustee below AED 500,000', () => {
  const r = calc({ price: '450,000', transfer: 'split', agent: '0', income: '20,000' });
  const byKey = Object.fromEntries(r.costs.rows.map((x) => [x[0], x[2]]));
  assert.equal(byKey.transfer, 900000);  // 2% of 450,000
  assert.equal(byKey.trustee, 210000);   // 2,000 + VAT
  assert.equal(byKey.agent, undefined);
});

test('input validation gives clear messages', () => {
  const e = M.calculate({}).errors;
  assert.match(e.price, /property price/);
  assert.match(e.income, /monthly income/);
  assert.match(e.rate, /percentage/);
  assert.match(e.years, /years/);
  assert.match(calc({ years: '30' }).errors.years, /at most 25 years/);
  assert.match(calc({ price: '50,000' }).errors.price, /at least AED 100,000/);
  assert.match(calc({ price: '1,50,000' }).errors.price, /commas/);
  assert.match(calc({ rate: '-1' }).errors.rate, /negative/);
  assert.match(calc({ rate: '25' }).errors.rate, /20% or less/);
  assert.match(calc({ loan: '2,000,000' }).errors.loan, /more than the price/);
  assert.match(calc({ age: '90' }).errors.age, /80 or less/);
  assert.equal(calc({ price: 'AED 1500000.50' }).price, 150000050);
});

test('stress test and age at the end', () => {
  const r = calc({ age: '45' });
  assert.equal(r.stressRate, 6.5);
  assert.equal(r.stressEmi, M.emiFor(120000000, 6.5, 300));
  assert.equal(r.ageAtEnd, 70);
});
