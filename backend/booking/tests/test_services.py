"""Booking rules, tested at the service layer (single-threaded)."""
from datetime import timedelta

import pytest
import time_machine
from django.db import IntegrityError, transaction
from django.utils import timezone

from booking import services
from booking.errors import ApiError
from booking.models import Booking, BookingSeat, Show, Theatre

from .conftest import PHONE


def hold(show, *seats, phone=PHONE):
    return services.hold_seats(show.id, [s.id for s in seats], "Asha", phone)


def active_seat_ids(show):
    return set(BookingSeat.objects.filter(show=show, is_active=True).values_list("seat_id", flat=True))


def expect_error(status, code, fn, *args):
    with pytest.raises(ApiError) as caught:
        fn(*args)
    assert (caught.value.status_code, caught.value.code) == (status, code)
    return caught.value


# ---- hold ---------------------------------------------------------------------

def test_hold_reserves_seats_for_five_minutes(show, seat):
    booking = hold(show, seat("A1"), seat("A2"))

    assert booking.status == Booking.Status.HELD
    remaining = booking.hold_expires_at - timezone.now()
    assert timedelta(minutes=4, seconds=50) < remaining <= timedelta(minutes=5)
    assert active_seat_ids(show) == {seat("A1").id, seat("A2").id}


def test_hold_on_taken_seat_names_the_seat(show, seat):
    hold(show, seat("A1"))

    error = expect_error(409, "SEATS_UNAVAILABLE", hold, show, seat("A1"), seat("A2"))
    assert error.details == {"seats": ["A1"]}


def test_hold_is_all_or_nothing(show, seat):
    hold(show, seat("A2"))
    expect_error(409, "SEATS_UNAVAILABLE", hold, show, seat("A1"), seat("A2"), seat("A3"))

    # A1 and A3 were free but must not have been taken by the failed request.
    assert active_seat_ids(show) == {seat("A2").id}


def test_same_seat_in_different_shows_is_independent(show, seat):
    other = Show.objects.create(
        theatre=show.theatre, movie_title="Later", starts_at=show.ends_at, duration_minutes=90
    )
    hold(show, seat("A1"))
    hold(other, seat("A1"))


def test_hold_rejects_seat_from_another_theatre(show):
    elsewhere = Theatre.objects.create(name="Other", city="X")
    foreign = elsewhere.seats.create(row_label="A", number=1)

    expect_error(400, "INVALID_SEATS", hold, show, foreign)


def test_hold_rejects_show_that_started(show, seat):
    with time_machine.travel(show.starts_at + timedelta(minutes=1)):
        expect_error(409, "SHOW_STARTED", hold, show, seat("A1"))


def test_expired_hold_frees_seat_for_the_next_person(show, seat):
    first = hold(show, seat("A1"))

    with time_machine.travel(timezone.now() + timedelta(minutes=6)):
        second = hold(show, seat("A1"), phone="9000000001")

    first.refresh_from_db()
    assert first.status == Booking.Status.EXPIRED
    assert second.status == Booking.Status.HELD
    assert active_seat_ids(show) == {seat("A1").id}


# ---- confirm ------------------------------------------------------------------

def test_confirm_then_confirm_again_is_idempotent(show, seat):
    booking = hold(show, seat("A1"))

    services.confirm_booking(booking.id)
    again = services.confirm_booking(booking.id)

    assert again.status == Booking.Status.CONFIRMED
    assert Booking.objects.filter(status=Booking.Status.CONFIRMED).count() == 1


def test_late_confirm_is_410_and_expiry_is_saved(show, seat):
    booking = hold(show, seat("A1"))

    with time_machine.travel(timezone.now() + timedelta(minutes=6)):
        expect_error(410, "HOLD_EXPIRED", services.confirm_booking, booking.id)

    booking.refresh_from_db()
    assert booking.status == Booking.Status.EXPIRED
    assert active_seat_ids(show) == set()


def test_confirm_cancelled_booking_is_refused(show, seat):
    booking = hold(show, seat("A1"))
    services.confirm_booking(booking.id)
    services.cancel_booking(booking.id, PHONE)

    expect_error(409, "BOOKING_CANCELLED", services.confirm_booking, booking.id)


# ---- release ------------------------------------------------------------------

def test_release_frees_seats_and_is_safe_to_repeat(show, seat):
    booking = hold(show, seat("A1"))

    services.release_hold(booking.id)
    services.release_hold(booking.id)

    booking.refresh_from_db()
    assert booking.status == Booking.Status.CANCELLED
    assert active_seat_ids(show) == set()


def test_release_of_confirmed_booking_is_refused(show, seat):
    booking = hold(show, seat("A1"))
    services.confirm_booking(booking.id)

    expect_error(409, "NOT_HELD", services.release_hold, booking.id)


# ---- cancel -------------------------------------------------------------------

def test_cancel_frees_seats(show, seat):
    booking = hold(show, seat("A1"), seat("A2"))
    services.confirm_booking(booking.id)

    services.cancel_booking(booking.id, PHONE)

    booking.refresh_from_db()
    assert booking.status == Booking.Status.CANCELLED
    assert booking.cancelled_at is not None
    assert active_seat_ids(show) == set()
    hold(show, seat("A1"), phone="9000000001")  # bookable again


def test_cancel_with_wrong_phone_looks_like_missing_booking(show, seat):
    booking = hold(show, seat("A1"))
    services.confirm_booking(booking.id)

    expect_error(404, "NOT_FOUND", services.cancel_booking, booking.id, "9999999999")


def test_cancel_twice_is_refused(show, seat):
    booking = hold(show, seat("A1"))
    services.confirm_booking(booking.id)
    services.cancel_booking(booking.id, PHONE)

    expect_error(409, "ALREADY_CANCELLED", services.cancel_booking, booking.id, PHONE)


def test_cancel_after_show_start_is_refused(show, seat):
    booking = hold(show, seat("A1"))
    services.confirm_booking(booking.id)

    with time_machine.travel(show.starts_at + timedelta(minutes=1)):
        expect_error(409, "SHOW_STARTED", services.cancel_booking, booking.id, PHONE)


# ---- database guarantees ------------------------------------------------------

def test_unique_index_blocks_double_booking_even_without_service_checks(show, seat):
    """Bypass services entirely: Postgres itself must refuse the second active row."""
    first = Booking.objects.create(show=show, customer_name="a", phone=PHONE, hold_expires_at=show.starts_at)
    second = Booking.objects.create(show=show, customer_name="b", phone=PHONE, hold_expires_at=show.starts_at)
    BookingSeat.objects.create(booking=first, show=show, seat=seat("A1"))

    with pytest.raises(IntegrityError), transaction.atomic():
        BookingSeat.objects.create(booking=second, show=show, seat=seat("A1"))


# ---- admin --------------------------------------------------------------------

def test_create_show_rejects_overlap_but_allows_back_to_back(show):
    expect_error(
        409, "SHOW_OVERLAP", services.create_show, show.theatre_id, "Clash", show.starts_at + timedelta(minutes=30), 60
    )
    services.create_show(show.theatre_id, "Next", show.ends_at, 60)


def test_create_show_in_the_past_is_422(theatre):
    expect_error(422, "SHOW_IN_PAST", services.create_show, theatre.id, "Old", timezone.now() - timedelta(hours=1), 90)


def test_show_with_bookings_cannot_be_deleted(show, seat):
    hold(show, seat("A1"))

    expect_error(409, "SHOW_HAS_BOOKINGS", services.delete_show, show.id)
