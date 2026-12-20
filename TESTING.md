# Testing checklist and results

Tested on 2026-12-20 in Claude's cloud environment (Linux, Node 22, headless Chrome).
**Not yet tested on your Windows PC or on a real phone.**

## Automatic date-logic tests (`npm test`): 12/12 groups pass
Run in 7 time zones: UTC, Asia/Dubai, America/Los_Angeles, America/New_York, Europe/London,
Pacific/Kiritimati (UTC+14), Pacific/Pago_Pago (UTC-11). All passed in every zone.

- [x] Leap-year rules (2000 yes, 1900 no, 2100 no)
- [x] Impossible dates rejected (30 Feb, 31 Apr, month 13, bad format)
- [x] Normal ages (e.g. 15 Mar 2000 -> 20 Dec 2025 = 25y 9m 5d)
- [x] Month-end birthdays (31 Jan -> 28 Feb = 1 month; -> 30 Mar = 1m 30d; -> 31 Mar = 2 months)
- [x] 29 Feb birthdays (birthday on 28 Feb in non-leap years, real birthday in leap years)
- [x] Birthday today, tomorrow, yesterday; 31 Dec birthday seen on 1 Jan; born today
- [x] Totals (366 days in 2000; 36,524 days 1900-2000)
- [x] Weekday of birth
- [x] 5,000 random date pairs: result always rebuilds the exact target date, no month skipped
- [x] Validation messages: empty, impossible, future, before 1900, "age on" before birth
- [x] Hijri conversion (1 Jan 2000 = 24 Ramadan 1420) and Hijri age
- [x] Device-local "today" (Dubai sees 21 Dec at 00:30 local) and daylight-saving changes never shift day counts

## Browser checks (`npm run test:ui`): 104/104 pass
Screen sizes: 360x740 phone, 412x915 phone, 768x1024 tablet, 1366x768 desktop. Fake "today" = 20 Dec 2026, Dubai time.
- [x] No sideways scrolling, before and after a result
- [x] Empty state, error on empty submit, field marked invalid, focus moves to the field
- [x] Future date, "age on" before birth: clear errors, old result hidden
- [x] Feb 29 birth shows 26y 9m 21d and "Next birthday in 70 days"
- [x] Birthday-today message; singular words ("1 year, 1 month, 1 day")
- [x] Custom "age on" date, Clear button, Enter key submits
- [x] All controls at least 44 px tall on phones
- [x] No console errors; privacy page loads
- [x] Works when opened directly from a file (no web server)

## Security (basic)
- [x] No user input written as HTML (only `textContent`)
- [x] Content-Security-Policy allows only the site's own files
- [x] No cookies, storage, analytics, third-party scripts or network requests

## Still to do
- [ ] Open on your Android phone after deployment (real device check)
- [ ] Open on your Windows PC in Edge and Chrome
- [ ] Screen-reader spot check (TalkBack on Android)
