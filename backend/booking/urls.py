from django.urls import path

from . import views

urlpatterns = [
    path("theatres", views.TheatreListView.as_view()),
    path("theatres/<int:theatre_id>/shows", views.TheatreShowsView.as_view()),
    path("shows/<int:show_id>", views.ShowDetailView.as_view()),
]
