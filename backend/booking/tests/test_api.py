"""HTTP layer: status codes, validation messages and the error shape."""
from datetime import timedelta

import pytest
import time_machine
from django.utils import timezone

from .conftest import PHONE

pytestmark = pytest.mark.django_db


def post_hold(api, show, seat_ids, name="Asha", phone=PHONE):
    return api.post(
        f"/api/shows/{show.id}/holds",
        {"seat_ids": seat_ids, "customer_name": name, "phone": phone},
        format="json",
    )


def statuses(api, show):
    return {s["label"]: s["status"] for s in api.get(f"/api/shows/{show.id}").json()["seats"]}


def test_seat_map_shows_held_then_booked(api, show, seat):
    assert set(statuses(api, show).values()) == {"available"}

    booking = post_hold(api, show, [seat("A1").id]).json()
    assert statuses(api, show)["A1"] == "held"

    api.post(f"/api/bookings/{booking['id']}/confirm")
    assert statuses(api, show)["A1"] == "booked"


def test_expired_hold_reads_as_available_before_any_cleanup(api, show, seat):
    post_hold(api, show, [seat("A1").id])

    with time_machine.travel(timezone.now() + timedelta(minutes=6)):
        assert statuses(api, show)["A1"] == "available"


def test_full_flow_status_codes(api, show, seat):
    created = post_hold(api, show, [seat("A1").id, seat("A2").id])
    assert created.status_code == 201
    booking = created.json()
    assert booking["seats"] == ["A1", "A2"]
    assert 295 <= booking["hold_seconds_left"] <= 300

    assert post_hold(api, show, [seat("A2").id]).status_code == 409
    assert api.post(f"/api/bookings/{booking['id']}/confirm").status_code == 200

    cancelled = api.post(f"/api/bookings/{booking['id']}/cancel", {"phone": PHONE}, format="json")
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"
    assert cancelled.json()["hold_seconds_left"] is None


@pytest.mark.parametrize(
    "seat_labels, extra, message",
    [
        ([], {}, "Select at least one seat."),
        (["A1", "A1"], {}, "The same seat was selected twice."),
        (["A1"], {"name": "  "}, "Enter your name."),
        (["A1"], {"phone": "12345"}, "Enter a valid 10-digit mobile number."),
    ],
)
def test_hold_validation_messages(api, show, seat, seat_labels, extra, message):
    response = post_hold(api, show, [seat(label).id for label in seat_labels], **extra)

    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert body["message"] == message


def test_more_than_ten_seats_is_refused(api, show, theatre):
    eleven = list(theatre.seats.values_list("id", flat=True)[:11])

    response = post_hold(api, show, eleven)

    assert response.status_code == 400
    assert response.json()["message"] == "You can book at most 10 seats at a time."


def test_phone_formats_are_normalised(api, show, seat):
    booking = post_hold(api, show, [seat("A1").id], phone="+91 98765-43210").json()

    assert booking["phone"] == PHONE
    assert len(api.get(f"/api/bookings?phone=0{PHONE}").json()) == 1


def test_lookup_hides_expired_holds(api, show, seat):
    post_hold(api, show, [seat("A1").id])

    with time_machine.travel(timezone.now() + timedelta(minutes=6)):
        assert api.get(f"/api/bookings?phone={PHONE}").json() == []


def test_errors_share_one_shape(api, show):
    missing_show = api.get("/api/shows/999999")
    missing_booking = api.post("/api/bookings/00000000-0000-0000-0000-000000000000/confirm")
    unknown_url = api.get("/api/nope")

    for response in (missing_show, missing_booking, unknown_url):
        assert response.status_code == 404
        assert set(response.json()) == {"code", "message", "details"}


def test_admin_create_show_reports_overlap(api, show):
    response = api.post(
        f"/api/admin/theatres/{show.theatre_id}/shows",
        {
            "movie_title": "Clash",
            "starts_at": (show.starts_at + timedelta(minutes=30)).isoformat(),
            "duration_minutes": 90,
        },
        format="json",
    )

    assert response.status_code == 409
    assert "Test Movie" in response.json()["message"]
