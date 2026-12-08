"""
Seed demo data: theatres with different layouts, shows for the next 7 days,
and a few confirmed bookings so seat maps are not empty.

Safe to run on every container start: it only adds what is missing. Shows are
created relative to today, so a database seeded last week gets topped up with
this week's shows instead of going stale.
"""
import os
from datetime import datetime, time, timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from booking.models import Booking, BookingSeat, Seat, Show, Theatre

# name, city, rows, seats per row, rows that are recliners
THEATRES = [
    ("Starlight Cinema", "Bengaluru", "ABCDEFGHIJ", 10, ""),
    ("Orchid Talkies", "Mumbai", "ABCDEFGH", 12, ""),
    ("Riverside Screens", "Pune", "ABCDEF", 8, "F"),
]

# title, duration in minutes (all <= 180 so the slots below never overlap)
MOVIES = [
    ("The Last Monsoon", 150),
    ("Neon Horizon", 135),
    ("Paper Kites", 110),
    ("Orbit Zero", 165),
    ("Chai and Chaos", 125),
    ("Ghosts of the Ganga", 140),
]

# Local (Asia/Kolkata) start times, 3.5 h apart.
SLOTS = [time(10, 0), time(13, 30), time(17, 0), time(20, 30)]
DAYS_AHEAD = 7

# A few confirmed bookings on the first show of each theatre: (name, phone, seats)
SAMPLE_BOOKINGS = [
    ("Asha Rao", "9876500001", ["D5", "D6"]),
    ("Vikram Shah", "9876500002", ["E3", "E4", "E5"]),
]


class Command(BaseCommand):
    help = "Create demo theatres, seats, upcoming shows and sample bookings (idempotent)."

    @transaction.atomic
    def handle(self, *args, **options):
        theatres = [self._theatre(*spec) for spec in THEATRES]
        new_shows = sum(self._shows(theatre, index) for index, theatre in enumerate(theatres))
        new_bookings = self._sample_bookings(theatres)
        self._admin_user()
        self.stdout.write(
            self.style.SUCCESS(
                f"Seed done: {len(theatres)} theatres, {new_shows} new shows, "
                f"{new_bookings} new sample bookings."
            )
        )

    def _theatre(self, name, city, rows, per_row, recliner_rows):
        theatre, created = Theatre.objects.get_or_create(name=name, city=city)
        if created:
            Seat.objects.bulk_create(
                Seat(
                    theatre=theatre,
                    row_label=row,
                    number=number,
                    seat_type=Seat.SeatType.RECLINER if row in recliner_rows else Seat.SeatType.REGULAR,
                )
                for row in rows
                for number in range(1, per_row + 1)
            )
        return theatre

    def _shows(self, theatre, theatre_index):
        """Add any missing show in the next DAYS_AHEAD days. Returns how many were added."""
        now = timezone.now()
        today = timezone.localdate()
        added = 0
        for day in range(DAYS_AHEAD):
            date = today + timedelta(days=day)
            for slot_index, slot in enumerate(SLOTS):
                starts_at = timezone.make_aware(datetime.combine(date, slot))
                if starts_at <= now:
                    continue
                # Rotate movies so each theatre and day has a different line-up.
                title, duration = MOVIES[(theatre_index + day + slot_index) % len(MOVIES)]
                if not Show.objects.filter(theatre=theatre, starts_at=starts_at).exists():
                    # save() fills ends_at, so no bulk_create here.
                    Show.objects.create(
                        theatre=theatre,
                        movie_title=title,
                        starts_at=starts_at,
                        duration_minutes=duration,
                    )
                    added += 1
        return added

    def _sample_bookings(self, theatres):
        if Booking.objects.exists():
            return 0
        added = 0
        for theatre in theatres:
            show = Show.objects.filter(theatre=theatre, starts_at__gt=timezone.now()).first()
            if show is None:
                continue
            for name, phone, labels in SAMPLE_BOOKINGS:
                seats = [
                    Seat.objects.get(theatre=theatre, row_label=label[0], number=int(label[1:]))
                    for label in labels
                ]
                booking = Booking.objects.create(
                    show=show,
                    customer_name=name,
                    phone=phone,
                    status=Booking.Status.CONFIRMED,
                    confirmed_at=timezone.now(),
                )
                BookingSeat.objects.bulk_create(
                    BookingSeat(booking=booking, show=show, seat=seat) for seat in seats
                )
                added += 1
        return added

    def _admin_user(self):
        """Dev-only Django admin login so /admin is usable out of the box."""
        username = os.environ.get("DJANGO_ADMIN_USER", "admin")
        password = os.environ.get("DJANGO_ADMIN_PASSWORD", "admin")
        User = get_user_model()
        if not User.objects.filter(username=username).exists():
            User.objects.create_superuser(username=username, email="", password=password)
