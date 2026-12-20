// Unit tests for the zakat calculator: node --test tests/zakat.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const Z = require('../site/uae-zakat-calculator/zakat.js');

test('worked example on the page: AED 50,000 + 40 g 21K at AED 500 - 5,000 -> AED 1,562.50', () => {
  const r = Z.calculate({ goldPrice: '500', cash: '50,000', g21: '40', debts: '5,000' });
  assert.equal(r.ok, true);
  assert.equal(r.gold, 1750000);
  assert.equal(r.pureGold, 3500);
  assert.equal(r.assets, 6750000);
  assert.equal(r.net, 6250000);
  assert.equal(r.nisab, 4250000);
  assert.equal(r.above, true);
  assert.equal(r.zakat, 156250);
});

test('page example 2: AED 30,000 only -> below gold nisab; silver nisab at AED 6 -> zakat 750', () => {
  const g = Z.calculate({ goldPrice: '500', silverPrice: '6', cash: '30000' });
  assert.equal(g.above, false);
  assert.equal(g.zakat, 0);
  assert.equal(g.gap, 1250000);
  assert.equal(g.nisabSilver, 357000);
  assert.deepEqual(g.other, { standard: 'silver', nisab: 357000, above: true, zakat: 75000 });
  const s = Z.calculate({ goldPrice: '500', silverPrice: '6', cash: '30000', standard: 'silver' });
  assert.equal(s.above, true);
  assert.equal(s.zakat, 75000);
  assert.equal(s.other.above, false);
});

test('nisab edge: exactly 85 g worth is due, one fils less is not', () => {
  assert.equal(Z.calculate({ goldPrice: '400', cash: '34000' }).above, true);
  assert.equal(Z.calculate({ goldPrice: '400', cash: '34000' }).zakat, 85000);
  assert.equal(Z.calculate({ goldPrice: '400', cash: '33999.99' }).above, false);
});

test('85 g of 24K gold alone reaches the nisab at any price; 97.14 g of 21K does not, 97.15 g does', () => {
  for (const p of ['250', '480.50', '612']) {
    const r = Z.calculate({ goldPrice: p, g24: '85' });
    assert.equal(r.above, true, p);
    assert.equal(r.net, r.nisab, p);
  }
  // 85 / (21/24) = 97.142857 g
  assert.equal(Z.calculate({ goldPrice: '500', g21: '97.14' }).above, false);
  assert.equal(Z.calculate({ goldPrice: '500', g21: '97.15' }).above, true);
});

test('karat purity: 22K and 18K by hand', () => {
  // 120 g 22K at 480 = 120 x 22/24 x 480 = 52,800; 60 g 18K at 480 = 21,600
  const r = Z.calculate({ goldPrice: '480', g22: '120', g18: '60' });
  assert.deepEqual(r.goldRows.map((x) => x.fils), [5280000, 2160000]);
  assert.equal(r.net, 7440000);
  assert.equal(r.zakat, 186000);
});

test('worn jewellery: requires a choice; count adds it, exempt leaves it out and reports the difference', () => {
  const none = Z.calculate({ goldPrice: '500', cash: '40000', worn: '50' });
  assert.equal(none.ok, false);
  assert.ok(none.errors.wornRule);
  const count = Z.calculate({ goldPrice: '500', cash: '40000', worn: '50', wornKarat: '21', wornRule: 'count' });
  // 50 x 21/24 x 500 = 21,875 -> 61,875 -> zakat 1,546.875 -> 1,546.88
  assert.equal(count.worn.counted, 2187500);
  assert.equal(count.net, 6187500);
  assert.equal(count.zakat, 154688);
  const exempt = Z.calculate({ goldPrice: '500', cash: '40000', worn: '50', wornKarat: '21', wornRule: 'exempt' });
  assert.equal(exempt.net, 4000000);
  assert.equal(exempt.above, false);
  assert.equal(exempt.zakat, 0);
  assert.equal(exempt.wornDifference, 154688);
});

test('silver: pure and sterling, own nisab', () => {
  // 700 g 925 silver at AED 6.50 = 700 x 0.925 x 6.5 = 4,208.75
  const r = Z.calculate({ silverPrice: '6.50', silver: '700', silverFineness: '925', standard: 'silver' });
  assert.equal(r.silver.fils, 420875);
  assert.equal(r.nisab, 386750);
  assert.equal(r.above, true);
  assert.equal(r.zakat, 10522); // 105.21875 -> 105.22
});

test('all asset types add up; debts capped at what you own', () => {
  const r = Z.calculate({ goldPrice: '500', cash: '10,000', investments: '20,000', trade: '15,000', receivables: '5,000', resale: '100,000', debts: '1,500.50' });
  assert.equal(r.assets, 15000000);
  assert.equal(r.net, 15000000 - 150050);
  assert.equal(r.zakat, Z.zakatOn(14849950));
  assert.equal(r.zakat, 371249); // 3,712.49
  const big = Z.calculate({ goldPrice: '500', cash: '10000', debts: '50000' });
  assert.equal(big.debtsUsed, 1000000);
  assert.equal(big.net, 0);
  assert.equal(big.zakat, 0);
});

test('hawl not passed keeps the amount but flags it', () => {
  const r = Z.calculate({ goldPrice: '500', cash: '100000', hawl: 'no' });
  assert.equal(r.hawl, 'no');
  assert.equal(r.zakat, 250000);
});

test('validation messages', () => {
  const e = (o) => Z.calculate(o).errors || {};
  assert.match(e({ cash: '50000' }).goldPrice, /24K gold/);
  assert.match(e({ goldPrice: '500' }).cash, /at least one thing/);
  assert.match(e({ goldPrice: '50000', cash: '1' }).goldPrice, /too high/);
  assert.match(e({ goldPrice: '0', cash: '1' }).goldPrice, /at least/);
  assert.match(e({ goldPrice: '500', cash: '-5' }).cash, /negative/);
  assert.match(e({ goldPrice: '500', cash: '5,00' }).cash, /commas/);
  assert.match(e({ goldPrice: '500', g21: '1.234' }).g21, /2 decimal/);
  assert.match(e({ goldPrice: '500', g21: 'abc' }).g21, /numbers only/);
  assert.match(e({ cash: '1', standard: 'silver' }).silverPrice, /silver/);
  assert.match(e({ goldPrice: '500', silver: '10' }).silverPrice, /silver/);
  // Silver standard alone does not need a gold price
  assert.equal(Z.calculate({ silverPrice: '6', cash: '5000', standard: 'silver' }).ok, true);
  // Inputs with AED prefix, spaces and "g" suffix
  assert.equal(Z.calculate({ goldPrice: 'AED 500', cash: ' 50 000 ', g21: '40g' }).ok, true);
});

test('2.5% rounding to the fils (half up)', () => {
  assert.equal(Z.zakatOn(100), 3);   // 2.5 fils -> 3
  assert.equal(Z.zakatOn(140), 4);   // 3.5 -> 4
  assert.equal(Z.zakatOn(139), 3);   // 3.475 -> 3
  assert.equal(Z.zakatOn(4250000), 106250);
});

test('random cross-check against an independent float formula', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 2000; i++) {
    const price = Math.round(200 + rnd() * 500);
    const cash = Math.round(rnd() * 200000);
    const g21 = Math.round(rnd() * 20000) / 100;
    const debts = Math.round(rnd() * 30000);
    const r = Z.calculate({ goldPrice: String(price), cash: String(cash), g21: String(g21), debts: String(debts) });
    if (cash === 0 && g21 === 0) continue;
    const assets = cash + g21 * 21 / 24 * price;
    const net = Math.max(0, assets - debts);
    const due = net >= 85 * price;
    assert.ok(Math.abs(r.net / 100 - net) < 0.011, `net ${i}`);
    if (Math.abs(net - 85 * price) > 0.02) assert.equal(r.above, due, `above ${i}`);
    if (r.above) assert.ok(Math.abs(r.zakat / 100 - net * 0.025) < 0.011, `zakat ${i}`);
  }
});
