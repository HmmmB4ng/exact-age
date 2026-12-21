// Unit tests for the Dubai parking fee calculator: node --test tests/parking.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../site/dubai-parking-fee-calculator/parking.js');

const calc = (o) => P.calculate(Object.assign({ day: 'weekday' }, o));

test('page example: zone C, 11 AM, 2 h -> non-peak 2 h ticket AED 5.25', () => {
  const r = calc({ zone: 'C', start: '11:00', duration: 120 });
  assert.equal(r.ok, true);
  assert.equal(r.total, 525);
  assert.deepEqual(r.rows[0].tickets, [120]);
  assert.equal(r.rows[0].band, 'nonpeak');
  assert.equal(r.mixed, false);
});

test('page example: zone C at 9 AM is peak (8.40), CP at 9 AM 12.60, both flagged as crossing 10 AM', () => {
  const c = calc({ zone: 'C', start: '09:00', duration: 120 });
  assert.equal(c.total, 840);
  assert.equal(c.mixed, true);
  assert.equal(c.low, 525);
  assert.equal(c.high, 840);
  const cp = calc({ zone: 'CP', start: '09:00', duration: 120 });
  assert.equal(cp.total, 1260);
});

test('page example: zone A 9 PM for 3 h -> pay 1 h (4.20), 2 h free after 10 PM', () => {
  const r = calc({ zone: 'A', start: '21:00', duration: 180 });
  assert.equal(r.total, 420);
  assert.equal(r.paidMinutes, 60);
  assert.equal(r.freeMinutes, 120);
});

test('Sunday and public holiday: street zones free; multi-storey still charges', () => {
  for (const day of ['sunday', 'holiday']) {
    for (const zone of ['A', 'BP', 'C', 'DP', 'E', 'X']) assert.equal(calc({ zone, start: '10:00', duration: 120, day }).total, 0, zone + ' ' + day);
    assert.equal(calc({ zone: 'MSCP', start: '10:00', duration: 120, day }).total, 1050);
  }
});

test('24-hour zones charge on Sunday and at night; Business Bay GP charges every day to midnight', () => {
  assert.equal(calc({ zone: 'M', start: '02:00', duration: 60, day: 'sunday' }).total, 420);
  assert.equal(calc({ zone: 'W', start: '23:00', duration: 120 }).total, 840);
  const bb = calc({ zone: 'GP-BB', start: '22:00', duration: 120, day: 'sunday' });
  assert.equal(bb.paidMinutes, 120);
  assert.equal(bb.total, 840);
  assert.equal(calc({ zone: 'GP', start: '22:00', duration: 120 }).total, 0);
  const h = calc({ zone: 'M', start: '10:00', duration: 60, day: 'holiday' });
  assert.equal(h.total, 0);
  assert.ok(h.warnings.includes('holiday24h'));
});

test('peak bands: 8-10 AM and 4-8 PM', () => {
  assert.equal(P.isPeak(479), false);
  assert.equal(P.isPeak(480), true);
  assert.equal(P.isPeak(599), true);
  assert.equal(P.isPeak(600), false);
  assert.equal(P.isPeak(959), false);
  assert.equal(P.isPeak(960), true);
  assert.equal(P.isPeak(1199), true);
  assert.equal(P.isPeak(1200), false);
});

test('rounds up to the next ticket: zone D 2.5 h non-peak -> 3 h ticket 5.25; 5 h -> 14 h day ticket 21.00', () => {
  assert.equal(calc({ zone: 'D', start: '10:00', duration: 150 }).total, 525);
  const r = calc({ zone: 'D', start: '10:00', duration: 300 });
  assert.deepEqual(r.rows[0].tickets, [840]);
  assert.equal(r.total, 2100);
});

test('cheapest covering ticket wins: zone B peak 6 h -> 14 h ticket (31.50) not 5 h (21.00) + more', () => {
  const r = calc({ zone: 'B', start: '08:00', duration: 360 });
  assert.deepEqual(r.rows[0].tickets, [840]);
  assert.equal(r.total, 3150);
  assert.equal(r.mixed, false);  // both rates give 31.50
});

test('roadside over 4 h: renew tickets and warn', () => {
  const r = calc({ zone: 'A', start: '10:00', duration: 360 });
  assert.deepEqual(r.rows[0].tickets, [240, 120]);
  assert.equal(r.total, 1680 + 840);
  assert.ok(r.warnings.includes('roadside4h'));
  assert.ok(!calc({ zone: 'B', start: '10:00', duration: 360 }).warnings.includes('roadside4h'));
});

test('multi-storey: AED 5.25 per started hour, AED 42 cap for 24 h', () => {
  assert.equal(calc({ zone: 'MSCP', start: '10:00', duration: 90 }).total, 1050);
  assert.equal(calc({ zone: 'MSCP', start: '10:00', duration: 480 }).total, 4200);
  assert.equal(calc({ zone: 'MSCP', start: '10:00', duration: 1440 }).total, 4200);
  assert.equal(calc({ zone: 'MSCP', start: '10:00', duration: 60, sms: true }).total, 525);
});

test('zone X event rate AED 26.25 an hour; SMS adds 30 fils per ticket', () => {
  const r = calc({ zone: 'X', start: '10:00', duration: 180, event: true, sms: true });
  assert.equal(r.total, 3 * 2625 + 30);
  assert.equal(calc({ zone: 'C', start: '10:00', duration: 60, event: true }).total, 210);  // ignored outside X
  assert.ok(calc({ zone: 'X', start: '10:00', duration: 300, event: true }).warnings.includes('event4h'));
});

test('Ramadan timings: 8 AM-6 PM and 8 PM-midnight, two tickets', () => {
  const r = calc({ zone: 'A', start: '17:00', duration: 240, ramadan: true });
  assert.equal(r.rows.length, 2);
  assert.equal(r.paidMinutes, 120);
  assert.equal(r.total, 840);
  assert.ok(r.warnings.includes('ramadan'));
  assert.equal(calc({ zone: 'A', start: '22:00', duration: 120, ramadan: true }).total, 840);
  assert.equal(calc({ zone: 'A', start: '22:00', duration: 120 }).total, 0);
  assert.equal(calc({ zone: 'A', start: '17:00', duration: 60, ramadan: true, day: 'sunday' }).total, 0);
});

test('past midnight: next day treated the same, charging resumes at 8 AM', () => {
  const r = calc({ zone: 'C', start: '21:00', duration: 720 });  // 9 PM to 9 AM
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[1].from, 1440 + 480);
  assert.equal(r.total, 210 + 420);  // 1 h non-peak, then 1 h peak
  assert.ok(r.warnings.includes('midnight'));
});

test('weekly use: monthly = price x trips x 52 / 12', () => {
  const r = calc({ zone: 'C', start: '11:00', duration: 120, trips: '5' });
  assert.equal(r.perMonth, Math.round(525 * 5 * 52 / 12));
  assert.equal(r.perYear, 525 * 5 * 52);
});

test('validation', () => {
  const r = P.calculate({ zone: 'Z', start: '25:00', duration: 45, trips: 'x' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['duration', 'start', 'trips', 'zone']);
  assert.equal(P.calculate({ zone: 'A', start: '8:05', duration: 30 }).ok, true);
  assert.equal(P.calculate({ zone: 'A', start: '08:00', duration: 1470 }).ok, false);
  assert.equal(P.calculate({ zone: 'A', start: '08:00', duration: 60, trips: '15' }).ok, false);
});

test('tariff data: tables sorted, prices non-peak <= peak, premium peak hour AED 6.30', () => {
  P.ZONES.filter((z) => !z.mscp).forEach((z) => {
    for (let i = 0; i < z.t.length; i++) {
      assert.ok(z.t[i][1] <= z.t[i][2], z.code);
      if (i) assert.ok(z.t[i][0] > z.t[i - 1][0], z.code + ' sorted');
    }
  });
  ['AP', 'BP', 'CP', 'DP', 'GP', 'MP', 'WP', 'X'].forEach((c) => {
    const z = P.ZONES.find((x) => x.code === c);
    assert.equal(z.t.find((t) => t[0] === 60)[2], 630, c);
  });
});

test('static tariff table on the page matches the data', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'dubai-parking-fee-calculator', 'index.html'), 'utf8');
  const body = html.split('id="tariff-table"')[1].split('</tbody>')[0];
  const rows = [...body.matchAll(/<tr><th scope="row">(\w+) [^<]+<\/th>(.*?)<\/tr>/g)];
  assert.equal(rows.length, 8);
  rows.forEach((m) => {
    const z = P.ZONES.find((x) => x.code === m[1]);
    const cells = [...m[2].matchAll(/<td>(.*?)<\/td>/g)].map((c) => c[1]);
    [60, 120, 180, 240, 840].forEach((mins, i) => {
      const t = z.t.find((x) => x[0] === mins);
      const f = (v) => P.formatFils(v);
      const want = !t ? '&ndash;' : t[1] === t[2] ? f(t[1]) : f(t[1]) + ' / ' + f(t[2]);
      assert.equal(cells[i], want, m[1] + ' ' + mins);
    });
  });
});
