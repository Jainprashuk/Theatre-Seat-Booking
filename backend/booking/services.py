"""
Booking write operations. Every function that changes who owns a seat lives here.

Concurrency rules (also in DECISIONS.md):

1. hold_seats locks the Show row (SELECT ... FOR UPDATE). Two holds for the
   same show therefore run one after the other; holds for different shows run
   in parallel. Inside the lock, "check seats are free, then insert" is safe.
2. confirm / release / cancel lock only the Booking row. They never take the
   Show lock, and hold_seats always takes Show before Booking rows, so the
   lock order is fixed and the two paths cannot deadlock.
3. The partial unique index uniq_active_seat_per_show is the last line of
   defence: if any code path ever skipped the lock, Postgres still refuses a
   second active row for the same seat and show, and we answer 409.
"""
from datetime import timedelta
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from .errors import ApiError
from .models import Booking, BookingSeat, Seat, Show, Theatre
from .queries import occupying_q


def _seat_labels(seats) -> list[str]:
    return [s.label for s in sorted(seats, key=lambda s: (s.row_label, s.number))]


def release_expired_holds(show: Show, now) -> int:
    """Mark this show's expired holds EXPIRED and free their seats. Caller holds the show lock."""
    expired_ids = list(
        Booking.objects.filter(
            show=show, status=Booking.Status.HELD, hold_expires_at__lte=now
        ).values_list("id", flat=True)
    )
    if expired_ids:
        BookingSeat.objects.filter(booking_id__in=expired_ids, is_active=True).update(is_active=False)
        Booking.objects.filter(id__in=expired_ids).update(status=Booking.Status.EXPIRED)
    return len(expired_ids)


def hold_seats(show_id: int, seat_ids: list[int], customer_name: str, phone: str) -> Booking:
    """Reserve seats for HOLD_MINUTES. All seats or none. Input is already validated by the serializer."""
    try:
        with transaction.atomic():
            show = Show.objects.select_for_update().filter(pk=show_id).first()
            if show is None:
                raise ApiError(404, "NOT_FOUND", "Show not found.")

            now = timezone.now()
            if show.starts_at <= now:
                raise ApiError(409, "SHOW_STARTED", "This show has already started. Please pick another show.")

            release_expired_holds(show, now)

            seats = list(Seat.objects.filter(id__in=seat_ids, theatre_id=show.theatre_id))
            if len(seats) != len(seat_ids):
                raise ApiError(400, "INVALID_SEATS", "Some selected seats do not exist in this theatre.")

            taken = [
                bs.seat
                for bs in BookingSeat.objects.filter(occupying_q(now), show=show, seat_id__in=seat_ids)
                .select_related("seat")
            ]
            if taken:
                labels = _seat_labels(taken)
                noun = "Seat" if len(labels) == 1 else "Seats"
                verb = "was" if len(labels) == 1 else "were"
                raise ApiError(
                    409,
                    "SEATS_UNAVAILABLE",
                    f"{noun} {', '.join(labels)} {verb} just taken by someone else. Please choose again.",
                    {"seats": labels},
                )

            booking = Booking.objects.create(
                show=show,
                customer_name=customer_name,
                phone=phone,
                status=Booking.Status.HELD,
                hold_expires_at=now + timedelta(minutes=settings.HOLD_MINUTES),
            )
            BookingSeat.objects.bulk_create(
                BookingSeat(booking=booking, show=show, seat=seat) for seat in seats
            )
            return booking
    except IntegrityError:
        # Only reachable if the lock above was bypassed; the unique index still saved us.
        raise ApiError(
            409, "SEATS_UNAVAILABLE", "Some of these seats were just taken by someone else. Please choose again."
        )


def _lock_booking(booking_id: UUID) -> Booking:
    booking = Booking.objects.select_for_update().select_related("show").filter(pk=booking_id).first()
    if booking is None:
        raise ApiError(404, "NOT_FOUND", "Booking not found.")
    return booking


def _end_booking(booking: Booking, status: str, now) -> None:
    """Move a booking to a final state and free its seats in the same transaction."""
    booking.status = status
    if status == Booking.Status.CANCELLED:
        booking.cancelled_at = now
    booking.save(update_fields=["status", "cancelled_at"])
    BookingSeat.objects.filter(booking=booking, is_active=True).update(is_active=False)


def confirm_booking(booking_id: UUID) -> Booking:
    """HELD -> CONFIRMED. Confirming twice returns the same booking, so retries are harmless."""
    error = None
    with transaction.atomic():
        booking = _lock_booking(booking_id)
        now = timezone.now()

        if booking.status == Booking.Status.CONFIRMED:
            return booking
        if booking.status == Booking.Status.CANCELLED:
            raise ApiError(409, "BOOKING_CANCELLED", "This booking was cancelled, so it cannot be confirmed.")
        if booking.status == Booking.Status.EXPIRED or booking.hold_expires_at <= now:
            # Record the expiry, then report it after commit: raising inside the
            # atomic block would roll the EXPIRED status back.
            if booking.status == Booking.Status.HELD:
                _end_booking(booking, Booking.Status.EXPIRED, now)
            error = ApiError(
                410, "HOLD_EXPIRED", "Your seat hold ran out before you confirmed. Please pick your seats again."
            )
        elif booking.show.starts_at <= now:
            _end_booking(booking, Booking.Status.EXPIRED, now)
            error = ApiError(409, "SHOW_STARTED", "This show has already started, so it cannot be booked.")
        else:
            booking.status = Booking.Status.CONFIRMED
            booking.confirmed_at = now
            booking.save(update_fields=["status", "confirmed_at"])

    if error:
        raise error
    return booking


def release_hold(booking_id: UUID) -> None:
    """User left checkout: give the seats back now instead of after the timer."""
    with transaction.atomic():
        booking = _lock_booking(booking_id)
        now = timezone.now()
        if booking.status == Booking.Status.HELD:
            expired = booking.hold_expires_at <= now
            _end_booking(booking, Booking.Status.EXPIRED if expired else Booking.Status.CANCELLED, now)
        elif booking.status == Booking.Status.CONFIRMED:
            raise ApiError(409, "NOT_HELD", "This booking is already confirmed. Cancel it from My bookings instead.")
        # CANCELLED or EXPIRED: nothing left to release, so succeed quietly.


def cancel_booking(booking_id: UUID, phone: str) -> Booking:
    """Cancel a booking. The phone must match; a mismatch looks exactly like a missing booking."""
    with transaction.atomic():
        booking = _lock_booking(booking_id)
        if booking.phone != phone:
            raise ApiError(404, "NOT_FOUND", "No booking found for this phone number.")

        now = timezone.now()
        if booking.status == Booking.Status.CANCELLED:
            raise ApiError(409, "ALREADY_CANCELLED", "This booking is already cancelled.")
        if booking.status == Booking.Status.EXPIRED or (
            booking.status == Booking.Status.HELD and booking.hold_expires_at <= now
        ):
            raise ApiError(409, "HOLD_EXPIRED", "This hold already expired, so there is nothing to cancel.")
        if booking.show.starts_at <= now:
            raise ApiError(409, "SHOW_STARTED", "This show has already started, so the booking cannot be cancelled.")

        _end_booking(booking, Booking.Status.CANCELLED, now)
        return booking


# ---- Admin --------------------------------------------------------------------

def create_show(theatre_id: int, movie_title: str, starts_at, duration_minutes: int) -> Show:
    theatre = Theatre.objects.filter(pk=theatre_id).first()
    if theatre is None:
        raise ApiError(404, "NOT_FOUND", "Theatre not found.")
    if starts_at <= timezone.now():
        raise ApiError(422, "SHOW_IN_PAST", "A show must start in the future.")

    ends_at = starts_at + timedelta(minutes=duration_minutes)
    clash = (
        Show.objects.filter(theatre=theatre, starts_at__lt=ends_at, ends_at__gt=starts_at)
        .order_by("starts_at")
        .first()
    )
    if clash:
        raise ApiError(409, "SHOW_OVERLAP", _overlap_message(clash), {"conflicting_show_id": clash.id})

    try:
        with transaction.atomic():
            return Show.objects.create(
                theatre=theatre, movie_title=movie_title, starts_at=starts_at, duration_minutes=duration_minutes
            )
    except IntegrityError:
        # Two admins saving overlapping shows at the same moment: the exclusion constraint decides.
        raise ApiError(409, "SHOW_OVERLAP", "Another show was just scheduled at this time on this screen.")


def _overlap_message(clash: Show) -> str:
    start = timezone.localtime(clash.starts_at)
    end = timezone.localtime(clash.ends_at)
    return (
        f"This screen already has '{clash.movie_title}' on {start.day} {start:%b} from "
        f"{_clock(start)} to {_clock(end)}. Pick a time that does not overlap."
    )


def _clock(moment) -> str:
    """6:00 PM, matching how the app shows times."""
    return f"{moment:%I:%M %p}".lstrip("0")


def delete_show(show_id: int) -> None:
    """Only shows nobody has booked or held can be deleted; history is never thrown away."""
    with transaction.atomic():
        show = Show.objects.select_for_update().filter(pk=show_id).first()
        if show is None:
            raise ApiError(404, "NOT_FOUND", "Show not found.")
        if show.bookings.exists():
            raise ApiError(409, "SHOW_HAS_BOOKINGS", "This show has bookings, so it cannot be deleted.")
        show.delete()
