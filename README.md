# Seatwise: theatre seat booking

A web app for booking seats at theatres. Each theatre has one screen with its own seat layout. An admin schedules shows. A user picks a show, picks seats on a live seat map, holds them for 5 minutes and confirms. Later the user can look up bookings by mobile number and cancel them.

Stack: Django 5.2 + Django REST Framework, PostgreSQL 16, React 19 + TypeScript + Vite + Tailwind + TanStack Query. Everything runs in Docker Compose.

Design choices, assumptions, edge cases and known gaps are in [DECISIONS.md](DECISIONS.md).

**Demo video (3–4 min):** https://drive.google.com/file/d/1lQB3TDVRUPullvdt_O02r7wwiBuXqy9u/view?usp=sharing

## Run it

You need Docker with Compose v2. No `.env` file is needed: every setting has a default in `docker-compose.yml` (listed in [.env.example](.env.example)).

```bash
docker compose up --build
```

The first build takes 2–3 minutes. On start, the backend waits for Postgres, applies the migrations and loads the seed data. After that, open:

| What | URL |
| --- | --- |
| App | http://localhost:5173 |
| Admin page in the app (schedule and delete shows) | http://localhost:5173/admin |
| REST API | http://localhost:8000/api (also proxied at http://localhost:5173/api) |
| Django admin (theatres, seats, all data) | http://localhost:8000/admin, user `admin`, password `admin` |

The admin page in the app has no login (see DECISIONS.md, section d). The Django admin login is a development default; change it with `DJANGO_ADMIN_USER` and `DJANGO_ADMIN_PASSWORD`.

If port 5173 or 8000 is already in use, copy `.env.example` to `.env` and change `FRONTEND_PORT` or `BACKEND_PORT`.

To start over with a fresh database:

```bash
docker compose down -v && docker compose up --build
```

## Seed data

The seed runs on every start and only adds what is missing, so restarting never duplicates data.

- 3 theatres with different layouts:
  - Starlight Cinema, Bengaluru: 10 rows × 10 seats.
  - Orchid Talkies, Mumbai: 8 rows × 12 seats.
  - Riverside Screens, Pune: 6 rows × 8 seats; row F has recliners.
- Shows at 10:00, 13:30, 17:00 and 20:30 IST for the next 7 days. Slots already in the past are skipped.
- A few confirmed bookings on the first show of each theatre, so the seat maps are not empty. Seats D5–D6 are booked by phone 9876500001, and E3–E5 by phone 9876500002. Look those numbers up on **My bookings** to see them.

## Try it

1. Open http://localhost:5173, pick a theatre, a day and a show.
2. Select up to 10 seats and press **Continue**. Enter a name and a 10-digit mobile number. The seats are held for 5 minutes.
3. Press **Confirm booking** before the countdown ends.
4. Open **My bookings**, enter the same number, and cancel the booking.

To see two users compete for the same seat, open the same show in two browser windows. Select the same seat in both, then hold it in one window and then the other. The second gets a clear "just taken" message, and the seat map updates by itself within 5 seconds.

## Tests

The backend has 35 pytest tests. They cover the booking rules, the API status codes and real concurrency: 20 threads racing for one seat against Postgres.

```bash
docker compose exec backend pytest
```

The tests use their own test database, so they do not touch the app data.

## API

All responses are JSON. Errors always have the same shape:

```json
{ "code": "SEATS_UNAVAILABLE", "message": "Seat D5 was just taken by someone else. Please choose again.", "details": { "seats": ["D5"] } }
```

| Method | Path | Purpose | Success |
| --- | --- | --- | --- |
| GET | `/api/theatres` | List theatres | 200 |
| GET | `/api/theatres/{id}/shows?date=YYYY-MM-DD` | Upcoming shows of a theatre, with free-seat counts | 200 |
| GET | `/api/shows/{id}` | Show details and the seat map with each seat's status | 200 |
| POST | `/api/shows/{id}/holds` | Hold seats for 5 minutes: `{seat_ids, customer_name, phone}` | 201 |
| GET | `/api/bookings/{id}` | One booking, with the seconds left on a hold | 200 |
| POST | `/api/bookings/{id}/confirm` | Confirm a hold (safe to repeat) | 200 |
| POST | `/api/bookings/{id}/release` | Give a hold back early (safe to repeat) | 204 |
| POST | `/api/bookings/{id}/cancel` | Cancel a confirmed booking: `{phone}` | 200 |
| GET | `/api/bookings?phone=…` | Look up bookings by mobile number | 200 |
| GET | `/api/admin/shows?theatre={id}` | Upcoming shows with booked and held counts | 200 |
| POST | `/api/admin/theatres/{id}/shows` | Schedule a show: `{movie_title, starts_at, duration_minutes}` | 201 |
| DELETE | `/api/admin/shows/{id}` | Delete a show that has no bookings | 204 |
| GET | `/api/health` | Health check | 200 |

Error statuses used: 400 (invalid input), 404 (not found), 409 (conflict, such as a seat already taken, overlapping shows or a show that has started), 410 (hold expired), 422 (show in the past) and 500 (JSON body, no stack trace).

## Project layout

```
docker-compose.yml        db, backend, frontend
backend/
  config/                 Django settings and URLs
  booking/
    models.py             schema and database constraints
    services.py           every operation that changes seat ownership, with locking
    queries.py            read queries (seat status, occupancy)
    views.py, urls.py     REST endpoints
    serializers.py        input validation and response shapes
    errors.py             one error format for the whole API
    management/commands/seed.py
    tests/                pytest suite
  entrypoint.sh           wait for db → migrate → seed → gunicorn
frontend/
  src/pages/              one file per screen
  src/components/         seat map, dialogs, toasts
  src/api/                fetch client, types, TanStack Query hooks
  nginx.conf              serves the build and proxies /api to the backend
```

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOLD_MINUTES` | 5 | How long a hold lasts |
| `FRONTEND_PORT` | 5173 | Host port for the app |
| `BACKEND_PORT` | 8000 | Host port for the API and Django admin |
| `DJANGO_ADMIN_USER` / `DJANGO_ADMIN_PASSWORD` | admin / admin | Django admin login created by the seed |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | seatbooking | Database |
| `DJANGO_SECRET_KEY` | dev-only value | Change it for anything beyond local use |
