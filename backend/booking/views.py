from datetime import date

from django.db.models import Count
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .errors import ApiError
from .models import Booking, Show, Theatre
from .queries import seat_statuses, shows_with_occupancy
from .serializers import (
    BookingSerializer,
    CancelRequestSerializer,
    HoldRequestSerializer,
    PhoneQuerySerializer,
    ShowSerializer,
    TheatreBriefSerializer,
    TheatreSerializer,
)


def get_or_404(queryset, label: str, **lookup):
    try:
        return queryset.get(**lookup)
    except queryset.model.DoesNotExist:
        raise ApiError(404, "NOT_FOUND", f"{label} not found.")


class TheatreListView(APIView):
    def get(self, request):
        theatres = Theatre.objects.annotate(seat_count=Count("seats"))
        return Response(TheatreSerializer(theatres, many=True).data)


class TheatreShowsView(APIView):
    """Upcoming shows of one theatre, optionally for one date (?date=YYYY-MM-DD, local time)."""

    def get(self, request, theatre_id: int):
        theatre = get_or_404(Theatre.objects.all(), "Theatre", pk=theatre_id)
        shows = Show.objects.filter(theatre=theatre, starts_at__gt=timezone.now())

        raw_date = request.query_params.get("date")
        if raw_date:
            try:
                day = date.fromisoformat(raw_date)
            except ValueError:
                raise ApiError(400, "INVALID_DATE", "Date must look like 2026-12-31.")
            shows = shows.filter(starts_at__date=day)

        shows = shows_with_occupancy(shows).order_by("starts_at")
        return Response(
            {
                "theatre": TheatreBriefSerializer(theatre).data,
                "shows": ShowSerializer(shows, many=True).data,
            }
        )


class ShowDetailView(APIView):
    """One show with its full seat map."""

    def get(self, request, show_id: int):
        show = get_or_404(Show.objects.select_related("theatre"), "Show", pk=show_id)
        now = timezone.now()
        statuses = seat_statuses(show, now)
        seats = [
            {
                "id": seat.id,
                "row": seat.row_label,
                "number": seat.number,
                "label": seat.label,
                "seat_type": seat.seat_type,
                "status": statuses.get(seat.id, "available"),
            }
            for seat in show.theatre.seats.order_by("row_label", "number")
        ]
        return Response(
            {
                "id": show.id,
                "movie_title": show.movie_title,
                "starts_at": timezone.localtime(show.starts_at),
                "ends_at": timezone.localtime(show.ends_at),
                "duration_minutes": show.duration_minutes,
                "has_started": show.starts_at <= now,
                "theatre": TheatreBriefSerializer(show.theatre).data,
                "total_seats": len(seats),
                "available_seats": sum(1 for s in seats if s["status"] == "available"),
                "seats": seats,
            }
        )


# ---- Booking flow -------------------------------------------------------------

def _booking_queryset():
    return Booking.objects.select_related("show__theatre").prefetch_related("booking_seats__seat")


def _booking_response(booking_id, status=200):
    booking = _booking_queryset().get(pk=booking_id)
    return Response(BookingSerializer(booking).data, status=status)


class HoldView(APIView):
    """Hold seats for a few minutes while the user confirms."""

    def post(self, request, show_id: int):
        data = HoldRequestSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        booking = services.hold_seats(show_id, **data.validated_data)
        return _booking_response(booking.id, status=201)


class BookingLookupView(APIView):
    """GET /api/bookings?phone=... -> that phone's bookings, newest first. Expired holds are left out."""

    def get(self, request):
        query = PhoneQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        now = timezone.now()
        bookings = (
            _booking_queryset()
            .filter(phone=query.validated_data["phone"])
            .exclude(status=Booking.Status.EXPIRED)
            .exclude(status=Booking.Status.HELD, hold_expires_at__lte=now)
            .order_by("-created_at")
        )
        return Response(BookingSerializer(bookings, many=True, context={"now": now}).data)


class BookingDetailView(APIView):
    """Checkout page reloads this to show the countdown and seats."""

    def get(self, request, booking_id):
        booking = get_or_404(_booking_queryset(), "Booking", pk=booking_id)
        return Response(BookingSerializer(booking).data)


class ConfirmView(APIView):
    def post(self, request, booking_id):
        booking = services.confirm_booking(booking_id)
        return _booking_response(booking.id)


class ReleaseView(APIView):
    def post(self, request, booking_id):
        services.release_hold(booking_id)
        return Response(status=204)


class CancelView(APIView):
    def post(self, request, booking_id):
        data = CancelRequestSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        booking = services.cancel_booking(booking_id, data.validated_data["phone"])
        return _booking_response(booking.id)
