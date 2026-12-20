/* UI wiring for the age calculator. All user text is written with textContent. */
(function () {
  'use strict';
  var A = window.AgeCalc;
  var form = document.getElementById('age-form');
  var birthInput = document.getElementById('birth');
  var asofInput = document.getElementById('asof');
  var nf = new Intl.NumberFormat('en');
  var longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  function $(id) { return document.getElementById(id); }
  function set(id, text) { $(id).textContent = text; }
  function plural(n, one, many) { return n === 1 ? one : many; }
  function fmtDate(d) {
    var t = new Date(0);
    t.setUTCFullYear(d.y, d.m - 1, d.d);
    return longDate.format(t);
  }

  // The date picker should not offer future birth dates.
  birthInput.max = A.toISO(A.todayLocal());

  function clearErrors() {
    ['birth', 'asof'].forEach(function (f) {
      var input = f === 'birth' ? birthInput : asofInput;
      input.removeAttribute('aria-invalid');
      $(f + '-error').hidden = true;
      $(f + '-error').textContent = '';
    });
  }

  function showError(field, message) {
    var input = field === 'birth' ? birthInput : asofInput;
    if (field === 'asof') input.closest('details').open = true;
    input.setAttribute('aria-invalid', 'true');
    $(field + '-error').textContent = message;
    $(field + '-error').hidden = false;
    input.focus();
  }

  function showEmpty() {
    $('empty').hidden = false;
    $('filled').hidden = true;
  }

  function render(birth, asOf, usingToday) {
    var age = A.ageBetween(birth, asOf);
    var next = A.nextBirthday(birth, asOf);

    set('result-label', usingToday ? 'Your age today' : 'Age on ' + fmtDate(asOf));
    set('r-years', nf.format(age.years));
    set('u-years', plural(age.years, 'year', 'years'));
    set('r-months', age.months);
    set('u-months', plural(age.months, 'month', 'months'));
    set('r-days', age.days);
    set('u-days', plural(age.days, 'day', 'days'));

    var box = $('birthday-box');
    if (next.isToday) {
      box.classList.add('today');
      set('bday-title', usingToday ? 'Happy birthday! 🎉' : 'That date is a birthday 🎉');
      set('bday-sub', 'Turning ' + next.turning + ' on ' + fmtDate(next.date) + '.');
      $('bday-bar').style.width = '100%';
    } else {
      box.classList.remove('today');
      var d = next.daysUntil;
      set('bday-title', d === 1 ? 'Next birthday is tomorrow' : 'Next birthday in ' + nf.format(d) + ' days');
      set('bday-sub', 'Turning ' + next.turning + ' on ' + A.weekday(next.date) + ', ' + fmtDate(next.date) + '.');
      var prev = A.addMonths(birth, (next.turning - 1) * 12);
      var span = A.compare(next.date, prev);
      var done = A.compare(asOf, prev);
      $('bday-bar').style.width = Math.max(2, Math.min(100, (done / span) * 100)).toFixed(1) + '%';
    }

    set('s-weekday', A.weekday(birth));
    set('s-days', nf.format(age.totalDays));
    set('s-weeks', nf.format(age.totalWeeks));
    set('s-months', nf.format(age.totalMonths));

    var h = A.hijriAge(birth, asOf);
    if (h) {
      $('hijri-row').hidden = false;
      set('s-hijri', nf.format(h.years) + ' Hijri ' + plural(h.years, 'year', 'years') + ' (born ' + h.birthLabel + ')');
    } else {
      $('hijri-row').hidden = true;
    }

    $('empty').hidden = true;
    $('filled').hidden = false;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors();
    var today = A.todayLocal();
    birthInput.max = A.toISO(today);
    // A native date input reports an empty value for impossible dates it could not parse.
    if (birthInput.validity && birthInput.validity.badInput) {
      showEmpty();
      return showError('birth', 'That date is incomplete or does not exist. Check the day, month and year.');
    }
    if (asofInput.validity && asofInput.validity.badInput) {
      showEmpty();
      return showError('asof', 'That date is incomplete or does not exist. Check the day, month and year.');
    }
    var res = A.validate(birthInput.value, asofInput.value, today);
    if (!res.ok) {
      showEmpty();
      return showError(res.field, res.message);
    }
    render(res.birth, res.asOf, !asofInput.value);
    if (window.matchMedia('(max-width: 819px)').matches) {
      $('result').scrollIntoView({ block: 'start' });
    }
  });

  form.addEventListener('reset', function () {
    clearErrors();
    showEmpty();
    setTimeout(function () { birthInput.focus(); }, 0);
  });
})();
