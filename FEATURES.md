# Features and rules

| Feature | Detail |
|---|---|
| Date of birth input | Native date picker (best on phones). Cannot pick a future date. |
| Exact age | Whole years, then whole months, then leftover days |
| Next birthday | Days until, the date, its weekday, and the age you will turn. "Happy birthday" on the day. |
| Age on another date | Optional. Any date on or after birth, past or future |
| Extra facts | Weekday of birth, total days, weeks, months |
| Hijri age | Completed Hijri years and Hijri birth date (Umm al-Qura). May differ by a day from moon-sighting dates. Hidden if the browser lacks support. |
| Privacy | Runs only in the browser. Nothing is sent or stored. |
| Accessibility | Labels on every field, errors read out by screen readers, keyboard usable, 44 px+ tap targets, respects "reduce motion" |
| Security | No user text is inserted as HTML; strict Content-Security-Policy; no third-party scripts |

## Calculation rules (decisions)
1. **Month-ends:** born on the 31st, a short month uses its last day (31 Jan + 1 month = 28/29 Feb).
2. **29 February birthdays:** 28 February is used in non-leap years. Some countries legally use 1 March; the page says so.
3. **"Today"** is the date on the visitor's own device (their time zone). A visitor in Dubai at 00:30 sees the new day even though it is still yesterday in UTC.
4. **Earliest year:** 1900, to avoid typing mistakes such as year 0199.

## Not included (on purpose)
Accounts, saving history, sharing images, Arabic language version. Possible later upgrades; an Arabic version is the most promising for the UAE.
