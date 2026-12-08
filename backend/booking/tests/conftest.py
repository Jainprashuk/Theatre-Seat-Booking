from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from booking.models import Seat, Show, Theatre

PHONE = "9876543210"


@pytest.fixture
def theatre(db):
    """Rows A-C with 5 seats each."""
    theatre = Theatre.objects.create(name="Test Hall", city="Testville")
    Seat.objects.bulk_create(
        Seat(theatre=theatre, row_label=row, number=n) for row in "ABC" for n in range(1, 6)
    )
    return theatre


@pytest.fixture
def show(theatre):
    return Show.objects.create(
        theatre=theatre,
        movie_title="Test Movie",
        starts_at=timezone.now() + timedelta(days=1),
        duration_minutes=120,
    )


@pytest.fixture
def seat(theatre):
    """seat('A1') -> Seat"""

    def get(label: str) -> Seat:
        return Seat.objects.get(theatre=theatre, row_label=label[0], number=int(label[1:]))

    return get


@pytest.fixture
def api():
    return APIClient()
