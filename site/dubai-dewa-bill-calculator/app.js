/* UI wiring for the DEWA bill calculator. All text is written with textContent. */
(function () {
  'use strict';
  var D = window.Dewa;
  var form = document.getElementById('dewa-form');
  var FIELDS = ['kwh', 'water', 'rent', 'efuel', 'wfuel'];
  var OPTIONAL = ['efuel', 'wfuel'];
  var last = null;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function aed(fils) { return 'AED ' + D.formatFils(fils); }
  function radio(name) { var c = form.querySelector('input[name="' + name + '"]:checked'); return c ? c.value : ''; }

  // Bills dated 2027 or later use the 2027 sewerage rate.
  if (new Date().getFullYear() >= 2027) form.querySelector('input[name="year"][value="2027"]').checked = true;

  function clearErrors() {
    FIELDS.forEach(function (id) {
      $(id + '-error').hidden = true;
      $(id + '-error').textContent = '';
      $(id).removeAttribute('aria-invalid');
    });
  }

  function showErrors(errors) {
    var first = null;
    FIELDS.forEach(function (id) {
      if (!errors[id]) return;
      if (OPTIONAL.indexOf(id) !== -1) $('more').open = true;
      $(id).setAttribute('aria-invalid', 'true');
      set(id + '-error', errors[id]);
      $(id + '-error').hidden = false;
      if (!first) first = id;
    });
    if (first) $(first).focus();
  }

  function syncHousing() {
    var h = radio('housing');
    $('rent-field').hidden = h === 'none';
    set('rent-label', h === 'owner' ? 'Yearly rental value set by the municipality (AED)' : 'Yearly rent on your Ejari (AED)');
    set('rent-hint', h === 'owner' ? 'Owners who live in their home pay 5% of a rental value Dubai Municipality sets. Use your current housing fee \u00d7 240 if you know it.' : 'The annual rent in your tenancy contract.');
  }

  function values() {
    var v = { housing: radio('housing'), year: radio('year'), sewer: radio('sewer'), emeter: $('emeter').value, wmeter: $('wmeter').value };
    FIELDS.forEach(function (id) { v[id] = $(id).value; });
    return v;
  }

  function showEmpty() { last = null; $('empty').hidden = false; $('filled').hidden = true; }

  function fillRows(tbody, rows) {
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      row.forEach(function (cell, k) {
        var el = document.createElement(k === 0 ? 'th' : 'td');
        if (k === 0) el.scope = 'row';
        el.textContent = cell;
        tr.appendChild(el);
      });
      tbody.appendChild(tr);
    });
  }

  function slabText(rows, unit, scale, rateFmt) {
    if (!rows.length) return 'Nothing used';
    return rows.map(function (s) { return D.formatUnits(s.units * (scale === 1 ? 100 : 1)) + ' ' + unit + ' \u00d7 ' + rateFmt(s.rate); }).join(' + ');
  }
  function fils(rate) { return (rate / 10) + ' fils'; }
  function aedRate(rate) { return 'AED ' + D.formatRate(rate).replace(/^(\d+\.\d)$/, '$10'); }

  function render(r) {
    var L = r.lines;
    var rows = [
      ['Electricity', slabText(r.elec.rows, 'kWh', 1, fils), D.formatFils(L.electricity)],
      ['Electricity fuel surcharge', D.formatUnits(r.kwh * 100) + ' kWh \u00d7 AED ' + D.formatRate(r.efuelRate), D.formatFils(L.efuel)],
      ['Electricity meter', 'Type ' + r.emeter, D.formatFils(L.emeter)],
      ['Water', slabText(r.water.rows, 'm\u00b3', 100, aedRate), D.formatFils(L.water)],
      ['Water fuel surcharge', D.formatUnits(r.m3) + ' m\u00b3 \u00d7 ' + aedRate(r.wfuelRate), D.formatFils(L.wfuel)],
      ['Water meter', 'Type ' + r.wmeter, D.formatFils(L.wmeter)],
      ['VAT 5%', 'On DEWA charges ' + aed(r.dewaSubtotal), D.formatFils(L.vat)],
      ['Sewerage', r.sewer === 'yes' ? D.formatUnits(r.m3) + ' m\u00b3 \u00d7 ' + r.sewerRateFils + ' fils a gallon, no VAT' : 'Not charged', D.formatFils(L.sewerage)],
      ['Housing fee', r.housing === 'none' ? 'Not charged' : '5% of ' + aed(r.rent) + ' \u00f7 12, no VAT', D.formatFils(L.housing)]
    ];
    fillRows($('b-rows'), rows);
    set('b-total', D.formatFils(r.total));
    set('r-total', D.formatFils(r.total));
    set('r-elec', aed(r.electricityTotal));
    set('r-water', aed(r.waterTotal));
    set('r-other', aed(r.sewerage + r.vat));
    set('r-housing', r.housing === 'none' ? 'None' : aed(r.housingFee));

    var parts = [r.electricityTotal, r.waterTotal, r.vat + r.sewerage, r.housingFee];
    var spans = $('r-bar').children;
    for (var i = 0; i < spans.length; i++) spans[i].style.width = (r.total ? (parts[i] * 100 / r.total) : 0).toFixed(2) + '%';

    var msg = 'Electricity and water come to ' + aed(r.usageTotal) + ' with VAT and sewerage';
    if (r.housing !== 'none') msg += ', plus ' + aed(r.housingFee) + ' housing fee';
    msg += '. ';
    if (r.kwh === 0) msg += 'No electricity used.';
    else if (r.kwhToNextSlab !== null) msg += 'You are in the ' + ['', '23', '28', '32'][r.elecSlab] + '-fils electricity band; ' + D.formatUnits(r.kwhToNextSlab * 100) + ' kWh more and extra units cost more.';
    else msg += 'Your electricity reached the top 38-fils band.';
    $('r-status').className = 'status ok';
    set('r-status', msg);

    var warn = [];
    if (r.kwh > 10000 || r.m3 > 20000) warn.push('That is a lot for one home in a month. Check the reading, or whether the bill covers more than one month.');
    if (r.housing === 'owner') warn.push('Owners\u2019 housing fee uses the municipality\u2019s rental value, not the price you paid.');
    $('r-warn').hidden = warn.length === 0;
    set('r-warn', warn.join(' '));

    last = { r: r, rows: rows };
    set('copy-msg', '');
    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  function run(strict) {
    clearErrors();
    syncHousing();
    var r = D.calculate(values());
    if (!r.ok) {
      showEmpty();
      if (strict) showErrors(r.errors);
      return false;
    }
    render(r);
    return true;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (run(true) && window.matchMedia('(max-width: 819px)').matches) $('result').scrollIntoView({ block: 'start' });
  });
  form.addEventListener('input', function () { run(false); });
  form.addEventListener('change', function () { run(false); });
  form.addEventListener('reset', function () {
    setTimeout(function () { clearErrors(); syncHousing(); showEmpty(); $('kwh').focus(); }, 0);
  });

  $('copy').addEventListener('click', function () {
    if (!last) return;
    var r = last.r;
    var lines = ['DEWA bill estimate (Dubai home): ' + D.formatUnits(r.kwh * 100) + ' kWh, ' + D.formatUnits(r.m3) + ' m\u00b3'];
    last.rows.forEach(function (row) { lines.push(row[0] + ': AED ' + row[2]); });
    lines.push('Total: ' + aed(r.total));
    lines.push('Estimate only. Your DEWA bill is the authority.');
    var text = lines.join('\n');
    var done = function () { set('copy-msg', 'Copied.'); };
    var fail = function () { set('copy-msg', 'Could not copy. Select the numbers and copy them by hand.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  });

  syncHousing();
  if ($('kwh').value.trim() && $('water').value.trim()) run(false);
})();
