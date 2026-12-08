from datetime import date

from django.db.models import Count
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from .errors import ApiError
from .models import Show, Theatre
from .queries import seat_statuses, shows_with_occupancy
from .serializers import ShowSerializer, TheatreBriefSerializer, TheatreSerializer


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
