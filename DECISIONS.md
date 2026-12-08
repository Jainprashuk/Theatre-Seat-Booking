# Decisions

This file covers the five points the brief asks for:

- (a) the questions I would have asked and the assumptions I made instead
- (b) the database schema and why it looks this way
- (c) the edge cases and how each one is handled
- (d) what is missing or weak
- (e) how I used AI, and what it got wrong

## (a) Questions and assumptions

I did not send clarifying questions. I built on the assumptions below and kept each one easy to change.

| Question | Assumption | Where to change it |
| --- | --- | --- |
| Is there a maximum number of seats per booking? | 10 seats. | `MAX_SEATS_PER_BOOKING` in `serializers.py`, `MAX_SEATS` in `ShowPage.tsx` |
| How long are seats held during checkout? | 5 minutes, then they are released automatically. | `HOLD_MINUTES` env variable |
| Until when can a booking be cancelled? | Until the show starts. No cutoff before that, and no refunds to model. | `cancel_booking` in `services.py` |
| Can two shows on the same screen overlap? | No. A show occupies the screen from its start for its full duration. Back-to-back shows (one starts exactly when the last ends) are allowed. No cleaning buffer. | `show_no_overlap` constraint in `models.py` |
| Does the admin edit or delete shows, or only create them? | Create, plus delete when nobody has booked or held a seat. No editing: moving a show that people have booked needs a policy for those people. | `delete_show` in `services.py` |
| Does the admin manage theatres and seat layouts? | No. They come from the seed data and can be changed in the Django admin. The brief asks for theatres with layouts, not a layout editor. | `seed.py` |
| How is a user identified? | By name and a 10-digit Indian mobile number. No accounts or OTP. The number is the key for "My bookings". | `PHONE_VALIDATOR` in `models.py` |
| Should a hold be released when the user backs out? | Yes. The **Back, change seats** button releases it at once. Closing the tab leaves it to expire after 5 minutes. | `release_hold` in `services.py` |
| Which timezone are show times in? | India Standard Time (Asia/Kolkata) for everything shown. The database stores UTC. | `TIME_ZONE` in `settings.py` |
| Does the admin need a login? | Not for this exercise. The admin page is open and labelled so. The Django admin has a login. | See (d) |
| Should the app stop a booking that leaves a single empty seat between taken ones? | No. Many cinemas have this rule, but it frustrates users with small groups and the brief does not ask for it. | Would go in `hold_seats` |
| Are there seat categories or prices? | Seat types exist (Regular and Recliner, shown on the map) but there are no prices or payment. | `Seat.SeatType` |

## (b) Schema

```
Theatre (id, name, city)                       unique (name, city)
  └─ Seat (theatre, row_label, number, seat_type)    unique (theatre, row_label, number)
  └─ Show (theatre, movie_title, starts_at, duration_minutes, ends_at)
        exclusion: no two shows of one theatre overlap in time
        └─ Booking (uuid id, show, customer_name, phone, status,
                    hold_expires_at, confirmed_at, cancelled_at)
              └─ BookingSeat (booking, show, seat, is_active)
                    unique (show, seat) WHERE is_active   ← the double-booking guard
```

**A layout is just the set of seats.** Each theatre owns its `Seat` rows, so layouts can differ in rows, seats per row and seat type. No separate layout table is needed. The seat map draws rows from `row_label` and positions from `number`.

**A hold and a booking are the same row.** A `Booking` starts as `HELD` with `hold_expires_at`. It then becomes `CONFIRMED`, `CANCELLED` or `EXPIRED`. One table means confirming is a status change, not a copy from one table to another, and the history of every attempt is kept.

**The database, not the Python code, decides who gets a seat.**
- `BookingSeat` has a partial unique index on `(show, seat)` covering only active rows. While a booking is held or confirmed its rows are active. When it is cancelled or expires they become inactive, so the seat is free again and the history stays.
- Postgres therefore refuses a second active row for the same seat in the same show. That holds whatever the application code does.
- `show` is copied onto `BookingSeat` from the booking on purpose: the index needs show and seat in one table.

**No overlapping shows is also a database rule.**
- The exclusion constraint `show_no_overlap` compares `tstzrange(starts_at, ends_at, '[)')` per theatre. It needs the `btree_gist` extension, which the first migration installs.
- `[)` means a range includes its start and excludes its end, so a show may start the minute the previous one ends.
- The service checks for an overlap first to give a friendly message ("This screen already has 'Orbit Zero' on 17 Dec from 6:00 PM to 8:45 PM"). The constraint catches two admins saving at the same moment, which a test covers.

**Other constraints.**
- Check constraints: a duration of 30–300 minutes, `ends_at > starts_at`, a valid status, and a `HELD` booking must have an expiry.
- Shows, seats and bookings use `PROTECT` foreign keys, so history cannot be deleted by accident.

**Booking ids are UUIDs.** They are used in checkout URLs, so nobody can open someone else's booking by counting up.

**Indexes** follow the queries:
- `(theatre, starts_at)` for a theatre's show list.
- `phone` for "My bookings".
- `(status, hold_expires_at)` for finding expired holds.
- `booking` on `BookingSeat`.

### How concurrent bookings are handled

1. **Holding seats** locks the show row (`SELECT … FOR UPDATE`) inside a transaction. Holds for the same show run one at a time; holds for different shows run in parallel. Inside the lock the code clears expired holds, checks that every requested seat is free, and inserts the hold. A request gets all its seats or none.
2. **Confirm, release and cancel** lock only the booking row. They never take the show lock, while holding takes the show lock before any booking row. The lock order is therefore always the same, and the two paths cannot deadlock.
3. **The unique index is the second safeguard.** If any code path ever skipped the lock, Postgres would still reject the duplicate. The `IntegrityError` becomes a 409, not a 500.
4. **Expiry needs no background job.**
   - An expired hold counts as free in every read (`occupying_q` in `queries.py`), the moment its time passes.
   - Its rows are marked `EXPIRED` the next time someone holds seats for that show, inside the show lock.
   - A confirm that arrives after the expiry marks the booking `EXPIRED`, commits, and then answers 410. Raising the error inside the transaction would have rolled the status back.
5. **Countdown.** The API sends `hold_seconds_left`, measured on the server's clock. The browser counts down from that, so a wrong clock on the user's device does not matter.

`test_concurrency.py` tests this against a real Postgres with threads:
- 20 users racing for one seat: exactly one wins.
- Overlapping multi-seat requests: no seat is ever shared.
- Two overlapping shows created at once: only one is saved.

I also checked that the tests catch a broken implementation:
- With the show lock removed, the unique index still stops every double booking and the tests still pass. That is the point of having two safeguards.
- With both the lock and the index removed, the tests fail: 9 of 20 users got the same seat.

## (c) Edge cases

Every case below has a clear message, and most have a test (`booking/tests/`).

| # | Case | What happens | What the user sees |
| --- | --- | --- | --- |
| 1 | Two users hold the same seat at the same moment | Show lock plus unique index: one wins. | The loser gets 409 "Seat A4 was just taken by someone else". Only that seat is dropped from their selection. |
| 2 | Overlapping requests (A1–A3 against A3–A5) | All or nothing per request. | 409 naming only A3. |
| 3 | A seat is taken while the user looks at the map | The map refreshes every 5 seconds. | The seat turns grey. If it was selected, it is removed with a toast. |
| 4 | The hold runs out before Confirm | 410 `HOLD_EXPIRED`; the seats are freed. | The countdown turns red in the last minute, then "Your 5-minute hold ran out… the seats were released." |
| 5 | Confirm pressed twice, or the request is retried | Confirming is idempotent: 200 with the same booking. | One confirmation. |
| 6 | Confirm after the booking was cancelled | 409 `BOOKING_CANCELLED`. | A message saying so. |
| 7 | Cancel twice | 409 `ALREADY_CANCELLED`. | "This booking is already cancelled." |
| 8 | Cancel after the show has started | 409 `SHOW_STARTED`. | The Cancel button is not shown (`can_cancel` is false). The API refuses anyway. |
| 9 | Hold or confirm for a show that has started | 409 `SHOW_STARTED`. | Past shows are not listed. An open seat map says booking is closed. |
| 10 | No seats, or more than 10 | 400. | "Select at least one seat." / "You can book at most 10 seats at a time." The map will not select an 11th seat. |
| 11 | The same seat twice in one request | 400 "The same seat was selected twice." | The UI cannot send this. |
| 12 | A seat id from another theatre, or one that does not exist | 400 `INVALID_SEATS`. | The UI cannot send this. |
| 13 | A show, booking or theatre that does not exist | 404 with a JSON body, such as "Show not found." | An error state. A non-numeric id in the URL shows "Page not found". |
| 14 | Empty name or a bad phone number | 400 with the field's message. Formats such as `98765 43210`, `+91-9876543210` and `09876543210` are accepted and stored as 10 digits. | A message under the field. |
| 15 | Cancel with the wrong phone number | 404 "No booking found for this phone number", the same as a missing booking, so the API does not reveal which bookings exist. | — |
| 16 | The user leaves checkout | **Back, change seats** releases the hold (204, safe to repeat). Closing the tab lets it expire. | The seats are free again at once, or within 5 minutes. |
| 17 | Release a booking that is already confirmed | 409 `NOT_HELD`. | — |
| 18 | A show is full | — | A "Housefull" badge, and the card cannot be clicked. Shows under 25 % free say "Filling fast". |
| 19 | The admin schedules an overlapping show | 409 `SHOW_OVERLAP`, naming the clashing show and its times. Two admins at once are caught by the exclusion constraint. | The message under the time field. |
| 20 | The admin schedules a show in the past | 422 `SHOW_IN_PAST`. | The message under the time field. |
| 21 | The admin deletes a show that has bookings | 409 `SHOW_HAS_BOOKINGS`. | The Delete button is disabled, with a tooltip. |
| 22 | An expired hold that nobody has cleaned up yet | It reads as free at once. | The seat is available. |
| 23 | The user's device clock is wrong | The countdown uses the seconds left measured on the server. | A correct timer. |
| 24 | A bad `?date=` on the shows endpoint | 400 `INVALID_DATE`. | — |
| 25 | An unknown API URL or a server error | 404 or 500 in the same JSON shape. No stack trace, because `DEBUG` is off. | "Something went wrong. Please try again." |

## (d) Known gaps

- **The admin page has no login.** Anyone who opens `/admin` in the app can schedule or delete shows. In production I would put these endpoints behind Django's session login with a staff check. The Django admin itself does require a login.
- **Bookings are looked up by phone number only.** Anyone who knows a number can see its bookings and cancel them. A real app would verify the number with an OTP.
- **No frontend tests.** I tested the UI flows end to end in a headless browser while building, but those scripts are not part of the repo. The backend has 35 tests.
- **Polling, not push.** The seat map refreshes every 5 seconds, so another user's hold can take up to 5 seconds to appear. The server checks again on every hold, so this costs freshness, never correctness. WebSockets or server-sent events would make it instant.
- **Small seats on phones.** Seats are 24 px on small screens so a typical row fits on a phone without scrolling sideways. Wider layouts scroll. That is below the 44 px usually recommended for touch.
- **The tests do not catch a missing lock on their own.** The unique index masks it, as described in (b). The behaviour stays correct, but a regression in the lock would show up as more 409s rather than as a failed test.
- **Expired rows are cleaned up lazily**, per show, the next time someone holds seats there. Reads are always correct, but a show nobody visits keeps old `HELD` rows in the table. A periodic job could tidy them.
- **No payment, pricing, editing of shows, or layout editor**, by the assumptions in (a).
- **No rate limiting.** One client could hold many seats in a loop, 10 at a time. Production would need a per-phone or per-IP limit.
- **One timezone.** Everything is shown in IST. A multi-region version would store a timezone per theatre.

## (e) How I used AI, and what it got wrong

I used Claude Code throughout:
- To turn the brief into a plan.
- To scaffold the Django and React projects.
- To write most of the code and tests.
- To drive a headless browser for UI checks.


Things the AI got wrong that I caught and fixed:

1. **A generated column for `ends_at`.** It first proposed a Postgres generated column `starts_at + duration`. Postgres rejects that, because adding an interval to a `timestamptz` is not immutable: the result can depend on the session timezone. The fix is a normal column set in `Show.save()`. Shows are only created through that path, and the check constraint guards it.
2. **An N+1 query in the admin show list.** `has_bookings` was computed with one query per show. It is now an `Exists` annotation in the same query.
3. **UTC and IST mixed up.** The seat map endpoint returned times in UTC while the rest of the app used IST. It now converts with `localtime`, and every frontend formatter pins the `Asia/Kolkata` timezone.
4. **A countdown that trusted the device clock.** The first version computed the time left from `hold_expires_at` minus the browser's clock. A phone set a few minutes wrong would show the wrong timer. The server now sends `hold_seconds_left`.
5. **Default Django error text.** 404s first said "No Theatre matches the given query." The API now gives its own messages, such as "Theatre not found.", in the one JSON error shape.
6. **Passing race tests are not proof that the lock works.** It was easy to read the green concurrency tests that way. When I removed the lock to check, they still passed, because the unique index covers for it. I kept both safeguards and wrote this down in (b) and (d) rather than overstate what the tests prove.
7. **A build artefact committed.** `tsconfig.tsbuildinfo` was committed because `.gitignore` did not cover it. It is now ignored and removed from the repo.
8. **Postgres published on host port 5432.** That would clash with a reviewer's own Postgres and was not needed, since only the backend talks to the database. Removed.
9. **Small UI mistakes found by testing:**
   - The mobile nav overflowed the screen.
   - "My bookings" listed bookings in a confusing order. Live ones now come first, soonest show first.
   - The overlap message used 24-hour times while the app shows 12-hour.
   - A newly created show far down the admin list was not scrolled into view.
10. **Its own browser test scripts.** Several times they clicked before React had rendered, or clicked the wrong element. One clicked the "My bookings" nav link instead of the button on the confirmation page. They reported failures that were not real. I checked each failure by hand before changing any app code.
