from django.contrib import admin

from .models import Booking, BookingSeat, Seat, Show, Theatre


class SeatInline(admin.TabularInline):
    model = Seat
    extra = 0


@admin.register(Theatre)
class TheatreAdmin(admin.ModelAdmin):
    list_display = ("name", "city")
    inlines = [SeatInline]


@admin.register(Show)
class ShowAdmin(admin.ModelAdmin):
    list_display = ("movie_title", "theatre", "starts_at", "ends_at")
    list_filter = ("theatre",)


class BookingSeatInline(admin.TabularInline):
    model = BookingSeat
    extra = 0
    readonly_fields = ("seat", "show", "is_active")


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("id", "show", "customer_name", "phone", "status", "created_at")
    list_filter = ("status",)
    search_fields = ("phone", "customer_name")
    inlines = [BookingSeatInline]
