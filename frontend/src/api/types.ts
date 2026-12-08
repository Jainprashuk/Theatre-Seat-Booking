// Shapes returned by the Django API (see backend/booking/serializers.py).

export interface Theatre {
  id: number;
  name: string;
  city: string;
  seat_count: number;
}

export interface TheatreBrief {
  id: number;
  name: string;
  city: string;
}

export interface ShowSummary {
  id: number;
  movie_title: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  total_seats: number;
  available_seats: number;
}

export interface TheatreShows {
  theatre: TheatreBrief;
  shows: ShowSummary[];
}

export type SeatStatus = "available" | "held" | "booked";

export interface Seat {
  id: number;
  row: string;
  number: number;
  label: string;
  seat_type: "REGULAR" | "RECLINER";
  status: SeatStatus;
}

export interface ShowDetail {
  id: number;
  movie_title: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  has_started: boolean;
  theatre: TheatreBrief;
  total_seats: number;
  available_seats: number;
  seats: Seat[];
}

export type BookingStatus = "HELD" | "CONFIRMED" | "CANCELLED" | "EXPIRED";

export interface Booking {
  id: string;
  status: BookingStatus;
  customer_name: string;
  phone: string;
  show: {
    id: number;
    movie_title: string;
    starts_at: string;
    ends_at: string;
    theatre: TheatreBrief;
  };
  seats: string[];
  hold_expires_at: string | null;
  /** Seconds left on the hold by the server's clock; null unless HELD. */
  hold_seconds_left: number | null;
  created_at: string;
  confirmed_at: string | null;
  cancelled_at: string | null;
  can_cancel: boolean;
}

export interface AdminShow {
  id: number;
  movie_title: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  theatre: TheatreBrief;
  total_seats: number;
  booked_seats: number;
  held_seats: number;
  has_bookings: boolean;
}
