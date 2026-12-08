from django.utils import timezone
from rest_framework import serializers

from .models import Booking, Show, Theatre


class TheatreSerializer(serializers.ModelSerializer):
    seat_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Theatre
        fields = ["id", "name", "city", "seat_count"]


class TheatreBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Theatre
        fields = ["id", "name", "city"]


class ShowSerializer(serializers.ModelSerializer):
    """A show in a list, with how full it is."""

    total_seats = serializers.IntegerField(read_only=True)
    available_seats = serializers.SerializerMethodField()

    class Meta:
        model = Show
        fields = [
            "id",
            "movie_title",
            "starts_at",
            "ends_at",
            "duration_minutes",
            "total_seats",
            "available_seats",
        ]

    def get_available_seats(self, show) -> int:
        return show.total_seats - show.occupied_seats


# ---- Booking requests ---------------------------------------------------------

MAX_SEATS_PER_BOOKING = 10


def normalize_phone(raw: str) -> str:
    """Accept '98765 43210', '+91-9876543210' or '09876543210'; store 10 digits."""
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits


class PhoneField(serializers.CharField):
    default_error_messages = {
        "invalid_phone": "Enter a valid 10-digit mobile number.",
        "blank": "Enter your mobile number.",
        "required": "Enter your mobile number.",
    }

    def to_internal_value(self, data):
        phone = normalize_phone(super().to_internal_value(data))
        if len(phone) != 10 or phone[0] not in "6789":
            self.fail("invalid_phone")
        return phone


class HoldRequestSerializer(serializers.Serializer):
    seat_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
        max_length=MAX_SEATS_PER_BOOKING,
        error_messages={
            "empty": "Select at least one seat.",
            "required": "Select at least one seat.",
            "max_length": f"You can book at most {MAX_SEATS_PER_BOOKING} seats at a time.",
        },
    )
    customer_name = serializers.CharField(
        max_length=100,
        error_messages={
            "blank": "Enter your name.",
            "required": "Enter your name.",
            "max_length": "Name must be at most 100 characters.",
        },
    )
    phone = PhoneField()

    def validate_seat_ids(self, value):
        if len(set(value)) != len(value):
            raise serializers.ValidationError("The same seat was selected twice.")
        return value


class CancelRequestSerializer(serializers.Serializer):
    phone = PhoneField()


class PhoneQuerySerializer(serializers.Serializer):
    phone = PhoneField()


# ---- Booking responses --------------------------------------------------------

class BookingShowSerializer(serializers.ModelSerializer):
    theatre = TheatreBriefSerializer()

    class Meta:
        model = Show
        fields = ["id", "movie_title", "starts_at", "ends_at", "theatre"]


class BookingSerializer(serializers.ModelSerializer):
    show = BookingShowSerializer()
    seats = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()
    hold_seconds_left = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            "id",
            "status",
            "customer_name",
            "phone",
            "show",
            "seats",
            "hold_expires_at",
            "hold_seconds_left",
            "created_at",
            "confirmed_at",
            "cancelled_at",
            "can_cancel",
        ]

    def _now(self):
        return self.context.get("now") or timezone.now()

    def get_status(self, booking) -> str:
        """A HELD booking past its expiry is reported as EXPIRED even before cleanup marks it."""
        if booking.status == Booking.Status.HELD and booking.hold_expires_at <= self._now():
            return Booking.Status.EXPIRED
        return booking.status

    def get_seats(self, booking) -> list[str]:
        seats = sorted((bs.seat for bs in booking.booking_seats.all()), key=lambda s: (s.row_label, s.number))
        return [s.label for s in seats]

    def get_hold_seconds_left(self, booking) -> int | None:
        """Countdown measured on the server's clock, so a wrong clock on the user's device does not matter."""
        if booking.status != Booking.Status.HELD:
            return None
        return max(0, int((booking.hold_expires_at - self._now()).total_seconds()))

    def get_can_cancel(self, booking) -> bool:
        return self.get_status(booking) == Booking.Status.CONFIRMED and booking.show.starts_at > self._now()


# ---- Admin --------------------------------------------------------------------

class ShowCreateSerializer(serializers.Serializer):
    movie_title = serializers.CharField(
        max_length=200,
        error_messages={"blank": "Enter the movie name.", "required": "Enter the movie name."},
    )
    # A time without an offset ("2026-12-20T18:30") is read as Indian time.
    starts_at = serializers.DateTimeField(
        error_messages={"invalid": "Enter a valid date and time.", "required": "Enter the start date and time."},
    )
    duration_minutes = serializers.IntegerField(
        min_value=30,
        max_value=300,
        error_messages={
            "min_value": "Duration must be at least 30 minutes.",
            "max_value": "Duration must be at most 300 minutes.",
            "invalid": "Duration must be a whole number of minutes.",
            "required": "Enter the duration in minutes.",
        },
    )


class AdminShowSerializer(serializers.ModelSerializer):
    theatre = TheatreBriefSerializer()
    total_seats = serializers.IntegerField(read_only=True)
    booked_seats = serializers.IntegerField(read_only=True)
    held_seats = serializers.IntegerField(read_only=True)
    has_bookings = serializers.BooleanField(read_only=True)

    class Meta:
        model = Show
        fields = [
            "id",
            "movie_title",
            "starts_at",
            "ends_at",
            "duration_minutes",
            "theatre",
            "total_seats",
            "booked_seats",
            "held_seats",
            "has_bookings",
        ]
