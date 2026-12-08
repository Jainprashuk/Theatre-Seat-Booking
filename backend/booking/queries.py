"""
Read-side queries. A seat is occupied for a show when an active BookingSeat
row exists whose booking is CONFIRMED, or HELD with an unexpired hold.

Expired holds count as free here even before anything marks them EXPIRED,
so the seat map is never wrong because a cleanup has not run yet.
"""
from django.db.models import Count, Exists, OuterRef, Q
from django.utils import timezone

from .models import Booking, BookingSeat, Show


def occupying_q(now, prefix: str = "") -> Q:
    """Q for BookingSeat rows that currently take their seat. prefix lets Show annotate through the relation."""
    p = prefix
    return Q(**{f"{p}is_active": True}) & (
        Q(**{f"{p}booking__status": Booking.Status.CONFIRMED})
        | Q(**{f"{p}booking__status": Booking.Status.HELD, f"{p}booking__hold_expires_at__gt": now})
    )


def seat_statuses(show: Show, now=None) -> dict[int, str]:
    """seat_id -> 'booked' | 'held' for every occupied seat of a show; missing ids are available."""
    now = now or timezone.now()
    rows = (
        BookingSeat.objects.filter(occupying_q(now), show=show)
        .values_list("seat_id", "booking__status")
    )
    return {seat_id: ("booked" if status == Booking.Status.CONFIRMED else "held") for seat_id, status in rows}


def shows_with_occupancy(queryset, now=None):
    """Annotate shows with total_seats and occupied_seats for 'Housefull' / 'Filling fast' badges."""
    now = now or timezone.now()
    return queryset.annotate(
        total_seats=Count("theatre__seats", distinct=True),
        occupied_seats=Count("booking_seats", filter=occupying_q(now, "booking_seats__"), distinct=True),
    )


def shows_with_admin_stats(queryset, now=None):
    """Annotate shows with booked (confirmed) and held seat counts for the admin list."""
    now = now or timezone.now()
    active = Q(booking_seats__is_active=True)
    return queryset.annotate(
        total_seats=Count("theatre__seats", distinct=True),
        booked_seats=Count(
            "booking_seats",
            filter=active & Q(booking_seats__booking__status=Booking.Status.CONFIRMED),
            distinct=True,
        ),
        held_seats=Count(
            "booking_seats",
            filter=active
            & Q(booking_seats__booking__status=Booking.Status.HELD, booking_seats__booking__hold_expires_at__gt=now),
            distinct=True,
        ),
        # Any booking at all, even cancelled, blocks deleting the show.
        has_bookings=Exists(Booking.objects.filter(show=OuterRef("pk"))),
    )
