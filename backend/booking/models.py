"""
Data model for theatre seat booking.

The rule "a seat can be taken by at most one booking per show" is enforced by
the database (a partial unique index on BookingSeat), not only by Python code,
so it holds even under concurrent requests.
"""
import uuid
from datetime import timedelta

from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateTimeRangeField, RangeBoundary, RangeOperators
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models
from django.db.models import Func, Q

PHONE_VALIDATOR = RegexValidator(
    regex=r"^[6-9]\d{9}$",
    message="Enter a 10-digit mobile number starting with 6, 7, 8 or 9.",
)


class TsTzRange(Func):
    """SQL tstzrange(start, end, '[)') so shows can be compared as time ranges."""

    function = "TSTZRANGE"
    output_field = DateTimeRangeField()


class Theatre(models.Model):
    name = models.CharField(max_length=120)
    city = models.CharField(max_length=80)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["name", "city"], name="uniq_theatre_name_city"),
        ]

    def __str__(self):
        return f"{self.name}, {self.city}"


class Seat(models.Model):
    """One physical seat. A theatre's layout is simply the set of its seats."""

    class SeatType(models.TextChoices):
        REGULAR = "REGULAR", "Regular"
        RECLINER = "RECLINER", "Recliner"

    theatre = models.ForeignKey(Theatre, on_delete=models.CASCADE, related_name="seats")
    row_label = models.CharField(max_length=2)
    number = models.PositiveSmallIntegerField(validators=[MinValueValidator(1)])
    seat_type = models.CharField(max_length=10, choices=SeatType.choices, default=SeatType.REGULAR)

    class Meta:
        ordering = ["theatre_id", "row_label", "number"]
        constraints = [
            models.UniqueConstraint(
                fields=["theatre", "row_label", "number"], name="uniq_seat_position"
            ),
        ]

    @property
    def label(self) -> str:
        return f"{self.row_label}{self.number}"

    def __str__(self):
        return self.label


class Show(models.Model):
    theatre = models.ForeignKey(Theatre, on_delete=models.PROTECT, related_name="shows")
    movie_title = models.CharField(max_length=200)
    starts_at = models.DateTimeField()
    duration_minutes = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(30), MaxValueValidator(300)]
    )
    # Stored rather than generated: Postgres rejects a generated column of
    # timestamptz + interval because that expression is not immutable.
    ends_at = models.DateTimeField(editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["starts_at"]
        indexes = [models.Index(fields=["theatre", "starts_at"], name="show_theatre_start_idx")]
        constraints = [
            models.CheckConstraint(
                condition=Q(duration_minutes__gte=30) & Q(duration_minutes__lte=300),
                name="show_duration_range",
            ),
            models.CheckConstraint(condition=Q(ends_at__gt=models.F("starts_at")), name="show_ends_after_start"),
            # One screen per theatre: two shows in the same theatre may not overlap.
            # '[)' means a show may start exactly when the previous one ends.
            ExclusionConstraint(
                name="show_no_overlap",
                expressions=[
                    (TsTzRange("starts_at", "ends_at", RangeBoundary()), RangeOperators.OVERLAPS),
                    ("theatre", RangeOperators.EQUAL),
                ],
            ),
        ]

    def save(self, *args, **kwargs):
        self.ends_at = self.starts_at + timedelta(minutes=self.duration_minutes)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.movie_title} @ {self.theatre.name} {self.starts_at:%Y-%m-%d %H:%M}"


class Booking(models.Model):
    """A hold (HELD) that becomes a booking when confirmed."""

    class Status(models.TextChoices):
        HELD = "HELD", "Held"
        CONFIRMED = "CONFIRMED", "Confirmed"
        CANCELLED = "CANCELLED", "Cancelled"
        EXPIRED = "EXPIRED", "Expired"

    # UUID so nobody can find someone else's booking by counting up.
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    show = models.ForeignKey(Show, on_delete=models.PROTECT, related_name="bookings")
    customer_name = models.CharField(max_length=100)
    phone = models.CharField(max_length=10, validators=[PHONE_VALIDATOR])
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.HELD)
    hold_expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["phone"], name="booking_phone_idx"),
            models.Index(fields=["status", "hold_expires_at"], name="booking_status_expiry_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=["HELD", "CONFIRMED", "CANCELLED", "EXPIRED"]),
                name="booking_status_valid",
            ),
            models.CheckConstraint(
                condition=~Q(status="HELD") | Q(hold_expires_at__isnull=False),
                name="booking_hold_has_expiry",
            ),
        ]

    def __str__(self):
        return f"{self.id} ({self.status})"


class BookingSeat(models.Model):
    """
    One seat inside one booking. show is copied from the booking on purpose:
    the unique index below needs show and seat in the same table.
    """

    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="booking_seats")
    show = models.ForeignKey(Show, on_delete=models.PROTECT, related_name="booking_seats")
    seat = models.ForeignKey(Seat, on_delete=models.PROTECT, related_name="booking_seats")
    # Set to False when the booking is cancelled or its hold expires,
    # which frees the seat without deleting history.
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            # The double-booking guard: per show, a seat can appear in only one active row.
            models.UniqueConstraint(
                fields=["show", "seat"],
                condition=Q(is_active=True),
                name="uniq_active_seat_per_show",
            ),
        ]
        indexes = [models.Index(fields=["booking"], name="bookingseat_booking_idx")]

    def __str__(self):
        return f"{self.seat} for {self.booking_id}"
