// Unit tests for the DEWA bill calculator: node --test tests/dewa.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../site/dubai-dewa-bill-calculator/dewa.js');

const base = { housing: 'tenant', year: '2026', sewer: 'yes' };
const calc = (o) => D.calculate(Object.assign({}, base, o));

test('worked example on the page: 2,400 kWh, 30 m3, rent 60,000 -> AED 1,424.95', () => {
  const r = calc({ kwh: '2,400', water: '30', rent: '60,000' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, { electricity: 57200, efuel: 14400, emeter: 500, water: 23430, wfuel: 3300, wmeter: 500, vat: 4967, sewerage: 13198, housing: 25000 });
  assert.equal(r.dewaSubtotal, 99330);
  assert.equal(r.total, 142495);
});

// Independent worked examples published by two bill guides (same rates), used as cross-checks.
test('guide example: 6,500 kWh, 60 m3, rent 180,000 -> AED 3,977.29 (all four electricity slabs)', () => {
  const r = calc({ kwh: '6500', water: '60', rent: '180000' });
  assert.equal(r.lines.electricity, 185000);
  assert.equal(r.lines.water, 50622);
  assert.equal(r.total, 397729);
  assert.equal(r.elecSlab, 4);
  assert.equal(r.kwhToNextSlab, null);
});
test('guide example: winter 800 kWh, 20 m3, rent 80,000 -> AED 860.22', () => {
  assert.equal(calc({ kwh: '800', water: '20', rent: '80000' }).total, 86022);
});
test('guide example: summer 3,000 kWh, 25 m3, rent 80,000 -> AED 1,650.81', () => {
  assert.equal(calc({ kwh: '3000', water: '25', rent: '80000' }).total, 165081);
});

test('slab edges: 2,000 kWh all at 23 fils, 2,001 puts 1 kWh at 28 fils', () => {
  assert.equal(calc({ kwh: '2000', water: '0', rent: '50000' }).lines.electricity, 46000);
  assert.equal(calc({ kwh: '2001', water: '0', rent: '50000' }).lines.electricity, 46028);
  assert.equal(calc({ kwh: '2000', water: '0', rent: '50000' }).kwhToNextSlab, 0);
  assert.equal(calc({ kwh: '1500', water: '0', rent: '50000' }).kwhToNextSlab, 500);
  assert.equal(calc({ kwh: '4000', water: '0', rent: '50000' }).lines.electricity, 46000 + 56000);
  assert.equal(calc({ kwh: '6000', water: '0', rent: '50000' }).lines.electricity, 46000 + 56000 + 64000);
});

test('water slab edges and decimals: 27 m3, 54 m3, 27.5 m3', () => {
  assert.equal(calc({ kwh: '0', water: '27', rent: '50000' }).lines.water, 20790);
  assert.equal(calc({ kwh: '0', water: '54', rent: '50000' }).lines.water, 20790 + 23760);
  assert.equal(calc({ kwh: '0', water: '27.5', rent: '50000' }).lines.water, 20790 + 440);
});

test('sewerage: 2 fils/gallon in 2026, 2.8 in 2027, none when off the network', () => {
  assert.equal(calc({ kwh: '0', water: '10', rent: '50000' }).lines.sewerage, 4399);  // 10 x 219.9692 x 0.02
  assert.equal(calc({ kwh: '0', water: '10', rent: '50000', year: '2027' }).lines.sewerage, 6159);
  assert.equal(calc({ kwh: '0', water: '10', rent: '50000', sewer: 'no' }).lines.sewerage, 0);
});

test('VAT only on DEWA charges, not on sewerage or housing fee', () => {
  const r = calc({ kwh: '0', water: '0', rent: '120000' });
  assert.equal(r.dewaSubtotal, 1000);       // two type-1 meters
  assert.equal(r.vat, 50);
  assert.equal(r.housingFee, 50000);
  assert.equal(r.total, 1000 + 50 + 50000);
});

test('housing fee: none needs no rent; owner uses rental value; rent required for tenants', () => {
  const none = calc({ kwh: '100', water: '1', housing: 'none', rent: '' });
  assert.equal(none.ok, true);
  assert.equal(none.housingFee, 0);
  assert.equal(calc({ kwh: '100', water: '1', housing: 'owner', rent: '96,000' }).housingFee, 40000);
  const missing = calc({ kwh: '100', water: '1', rent: '' });
  assert.equal(missing.ok, false);
  assert.match(missing.errors.rent, /yearly rent/);
});

test('custom fuel surcharges and meter types', () => {
  const r = calc({ kwh: '1000', water: '10', rent: '60000', efuel: '0.065', wfuel: '0.88', emeter: '3', wmeter: '2' });
  assert.equal(r.lines.efuel, 6500);
  assert.equal(r.lines.wfuel, 880);
  assert.equal(r.lines.emeter, 3500);
  assert.equal(r.lines.wmeter, 700);
  assert.equal(calc({ kwh: '1000', water: '10', rent: '60000', efuel: '', wfuel: '' }).lines.efuel, 6000);
  assert.equal(calc({ kwh: '1000', water: '10', rent: '60000', emeter: 'x' }).emeter, '1');
});

test('validation messages', () => {
  const e = calc({ kwh: '', water: '', rent: '60000' }).errors;
  assert.match(e.kwh, /kWh/);
  assert.match(e.water, /cubic metres/);
  assert.match(calc({ kwh: '12.5', water: '1', rent: '60000' }).errors.kwh, /whole kWh/);
  assert.match(calc({ kwh: '-5', water: '1', rent: '60000' }).errors.kwh, /negative/);
  assert.match(calc({ kwh: '1,20', water: '1', rent: '60000' }).errors.kwh, /commas/);
  assert.match(calc({ kwh: '300000', water: '1', rent: '60000' }).errors.kwh, /200,000 kWh or less/);
  assert.match(calc({ kwh: '10', water: '1.234', rent: '60000' }).errors.water, /2 decimal/);
  assert.match(calc({ kwh: '10', water: 'abc', rent: '60000' }).errors.water, /numbers only/);
  assert.match(calc({ kwh: '10', water: '1', rent: '500' }).errors.rent, /at least/);
  assert.match(calc({ kwh: '10', water: '1', rent: '60000', efuel: '9' }).errors.efuel, /too high/);
  assert.equal(calc({ kwh: '1,200 kWh', water: '20 m3', rent: 'AED 80,000' }).ok, true);
});

test('formatting helpers', () => {
  assert.equal(D.formatUnits(275050), '2,750.5');
  assert.equal(D.formatUnits(2700), '27');
  assert.equal(D.formatRate(7700), '7.70');
  assert.equal(D.formatRate(60), '0.06');
});
