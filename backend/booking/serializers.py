from rest_framework import serializers

from .models import Show, Theatre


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
