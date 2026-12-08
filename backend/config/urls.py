from django.contrib import admin
from django.db import connection
from django.http import JsonResponse
from django.urls import include, path


def health(request):
    """Liveness check that also proves the database answers."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health", health),
    path("api/", include("booking.urls")),
]

# JSON instead of Django's HTML error pages.
handler404 = "booking.errors.json_404"
handler500 = "booking.errors.json_500"
