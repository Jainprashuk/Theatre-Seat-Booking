"""
Real concurrency: each thread gets its own database connection and transaction,
so these tests exercise the row locks and the unique index exactly as
simultaneous HTTP requests would.

transaction=True is required: the default test mode wraps the whole test in one
transaction, where row locks between threads would never be tested.
"""
import threading
from datetime import timedelta

import pytest
from django.db import connection
from django.utils import timezone

from booking import services
from booking.errors import ApiError
from booking.models import BookingSeat, Show

pytestmark = pytest.mark.django_db(transaction=True)

THREADS = 20


def run_at_once(task, count=THREADS):
    """Start `count` threads together; return each thread's result ('ok' or the ApiError code)."""
    barrier = threading.Barrier(count)
    results = [None] * count

    def worker(i):
        try:
            barrier.wait()
            task(i)
            results[i] = "ok"
        except ApiError as error:
            results[i] = error.code
        finally:
            connection.close()  # each thread opened its own connection

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(count)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


def test_twenty_users_one_seat_exactly_one_wins(show, seat):
    target = seat("B3").id

    results = run_at_once(
        lambda i: services.hold_seats(show.id, [target], f"User {i}", f"90000000{i:02d}")
    )

    assert results.count("ok") == 1
    assert results.count("SEATS_UNAVAILABLE") == THREADS - 1
    assert BookingSeat.objects.filter(show=show, seat_id=target, is_active=True).count() == 1


def test_overlapping_multi_seat_requests_never_share_a_seat(show, seat):
    row = [seat(f"A{n}").id for n in range(1, 6)]

    def grab_pair(i):
        start = i % 4  # pairs (A1,A2) (A2,A3) (A3,A4) (A4,A5) overlap each other
        services.hold_seats(show.id, row[start : start + 2], f"User {i}", f"91000000{i:02d}")

    results = run_at_once(grab_pair)

    active = list(BookingSeat.objects.filter(show=show, is_active=True).values_list("seat_id", flat=True))
    assert len(active) == len(set(active)), "a seat is in two active bookings"
    assert len(active) == 2 * results.count("ok")
    assert set(results) <= {"ok", "SEATS_UNAVAILABLE"}


def test_concurrent_overlapping_shows_only_one_is_created(theatre):
    start = timezone.now() + timedelta(days=3)

    results = run_at_once(
        lambda i: services.create_show(theatre.id, f"Race {i}", start + timedelta(minutes=i), 120),
        count=10,
    )

    assert results.count("ok") == 1
    assert Show.objects.filter(theatre=theatre).count() == 1
