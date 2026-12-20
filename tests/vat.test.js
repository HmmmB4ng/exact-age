// Unit tests for site/uae-vat-calculator/vat.js. Run: npm test
// Expected numbers are worked out by hand (5% of the price; VAT inside a total = total x 5 / 105),
// rounded to the nearest fils with halves up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const V = require(path.join(__dirname, '..', 'site', 'uae-vat-calculator', 'vat.js'));

const add = (a, t = 'standard') => V.calculate('add', a, t);
const rem = (a, t = 'standard') => V.calculate('remove', a, t);
const money = (r) => [V.formatFils(r.net), V.formatFils(r.vat), V.formatFils(r.gross)];

test('add 5% VAT: worked examples', () => {
  assert.deepEqual(money(add('100')), ['100.00', '5.00', '105.00']);
  assert.deepEqual(money(add('1,250')), ['1,250.00', '62.50', '1,312.50']);
  assert.deepEqual(money(add('375,000')), ['375,000.00', '18,750.00', '393,750.00']);
  assert.deepEqual(money(add('99.99')), ['99.99', '5.00', '104.99']); // 4.9995 -> 5.00
  assert.deepEqual(money(add('0')), ['0.00', '0.00', '0.00']);
});

test('remove VAT from a VAT-inclusive total: worked examples', () => {
  assert.deepEqual(money(rem('105')), ['100.00', '5.00', '105.00']);
  assert.deepEqual(money(rem('1,050')), ['1,000.00', '50.00', '1,050.00']);
  assert.deepEqual(money(rem('100')), ['95.24', '4.76', '100.00']); // 4.7619...
  assert.deepEqual(money(rem('1')), ['0.95', '0.05', '1.00']); // 0.047619 -> 0.05
  assert.deepEqual(money(rem('393,750')), ['375,000.00', '18,750.00', '393,750.00']);
  // Not 5% of the total: 5% of 1,050 would be 52.50
  assert.notEqual(rem('1050').vat, 5250);
});

test('rounding to the nearest fils, halves up', () => {
  assert.equal(add('2.35').vat, 12);   // 0.1175 -> 0.12
  assert.equal(add('0.10').vat, 1);    // 0.005 exactly -> 0.01 (half up)
  assert.equal(add('0.30').vat, 2);    // 0.015 -> 0.02
  assert.equal(add('0.09').vat, 0);    // 0.0045 -> 0.00
  assert.equal(add('0.11').vat, 1);    // 0.0055 -> 0.01
  assert.equal(rem('0.21').vat, 1);    // 0.21 x 5/105 = 0.01 exactly
  assert.equal(rem('0.31').vat, 1);    // 0.01476 -> 0.01
  assert.equal(rem('0.32').vat, 2);    // 0.01524 -> 0.02
  assert.equal(rem('0.10').vat, 0);    // 0.00476 -> 0.00
});

test('parts always add up: net + VAT = total', () => {
  for (let f = 0; f <= 50000; f += 7) {
    const a = V.addVat(f, 5); const r = V.removeVat(f, 5);
    assert.equal(a.net + a.vat, a.gross);
    assert.equal(r.net + r.vat, r.gross);
    // Removing VAT is never off by more than 1 fils from adding it back
    assert.ok(Math.abs(V.addVat(r.net, 5).gross - f) <= 1, 'round trip ' + f);
  }
});

test('matches exact fraction maths (BigInt) for 20,000 random amounts', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const halfUp = (num, den) => (2n * num + den) / (2n * den);
  for (let i = 0; i < 20000; i++) {
    const f = Math.floor(rnd() * 10 ** Math.floor(rnd() * 14));
    const b = BigInt(f);
    assert.equal(BigInt(V.addVat(f, 5).vat), halfUp(b * 5n, 100n), 'add ' + f);
    assert.equal(BigInt(V.removeVat(f, 5).vat), halfUp(b * 5n, 105n), 'remove ' + f);
  }
  // Largest allowed amount stays exact
  assert.deepEqual(money(add('999,999,999,999.99')), ['999,999,999,999.99', '50,000,000,000.00', '1,049,999,999,999.99']);
  assert.deepEqual(money(rem('999,999,999,999.99')), ['952,380,952,380.94', '47,619,047,619.05', '999,999,999,999.99']);
});

test('zero-rated and exempt: no VAT either way', () => {
  for (const t of ['zero', 'exempt']) {
    assert.deepEqual(money(add('1,000', t)), ['1,000.00', '0.00', '1,000.00']);
    assert.deepEqual(money(rem('1,000', t)), ['1,000.00', '0.00', '1,000.00']);
  }
});

test('reading what people type', () => {
  const ok = (s, fils) => assert.equal(V.parseAmount(s).fils, fils, s);
  ok('1250', 125000); ok('1,250', 125000); ok('1,250.5', 125050); ok('12,500,000.75', 1250000075);
  ok('AED 99.95', 9995); ok('99.95 AED', 9995); ok(' 50 dhs ', 5000); ok('.5', 50); ok('7.', 700); ok('0007', 700);
  ok('1 250', 125000); ok('+20', 2000);
  const bad = (s, word) => { const r = V.parseAmount(s); assert.equal(r.ok, false, s); assert.match(r.message, word, s); };
  bad('', /Enter an amount/); bad('   ', /Enter an amount/);
  bad('-5', /zero or more/); bad('-1,000', /zero or more/);
  bad('1.234', /2 decimal/); bad('abc', /numbers only/); bad('1e5', /numbers only/); bad('5%', /numbers only/);
  bad('1,2', /dot for decimals/); bad('1,25', /dot for decimals/); bad('12,50.00', /dot for decimals/);
  bad('1000000000000', /1 trillion/); bad('1,000,000,000,000', /1 trillion/);
  bad('Infinity', /numbers only/); bad('NaN', /numbers only/); bad('0x10', /numbers only/);
});

test('calculate() rejects unknown modes and treatments', () => {
  assert.equal(V.calculate('double', '10', 'standard').field, 'mode');
  assert.equal(V.calculate('add', '10', 'luxury').field, 'treatment');
  assert.equal(add('').field, 'amount');
});

test('formatFils', () => {
  assert.equal(V.formatFils(0), '0.00');
  assert.equal(V.formatFils(5), '0.05');
  assert.equal(V.formatFils(123456789), '1,234,567.89');
});

test('page shows the same rate and thresholds as the sources', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'uae-vat-calculator', 'index.html'), 'utf8');
  assert.equal(V.RATE_PERCENT, 5);
  assert.match(html, /AED 375,000/);
  assert.match(html, /AED 187,500/);
  assert.match(html, /Rules checked on 20 December 2026/);
});
