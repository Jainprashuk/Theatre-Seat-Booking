from django.urls import path

from . import views

urlpatterns = [
    path("theatres", views.TheatreListView.as_view()),
    path("theatres/<int:theatre_id>/shows", views.TheatreShowsView.as_view()),
    path("shows/<int:show_id>", views.ShowDetailView.as_view()),
    path("shows/<int:show_id>/holds", views.HoldView.as_view()),
    path("bookings", views.BookingLookupView.as_view()),
    path("bookings/<uuid:booking_id>", views.BookingDetailView.as_view()),
    path("bookings/<uuid:booking_id>/confirm", views.ConfirmView.as_view()),
    path("bookings/<uuid:booking_id>/release", views.ReleaseView.as_view()),
    path("bookings/<uuid:booking_id>/cancel", views.CancelView.as_view()),
    path("admin/shows", views.AdminShowListView.as_view()),
    path("admin/shows/<int:show_id>", views.AdminShowDetailView.as_view()),
    path("admin/theatres/<int:theatre_id>/shows", views.AdminTheatreShowsView.as_view()),
]
