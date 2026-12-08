import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./client";
import type { AdminShow, Booking, ShowDetail, Theatre, TheatreShows } from "./types";

/** How often an open seat map re-checks which seats others have taken. */
export const SEAT_MAP_POLL_MS = 5000;

export const keys = {
  theatres: ["theatres"] as const,
  theatreShows: (theatreId: number) => ["theatres", theatreId, "shows"] as const,
  show: (showId: number) => ["shows", showId] as const,
  booking: (bookingId: string) => ["bookings", bookingId] as const,
};

export function useTheatres() {
  return useQuery({ queryKey: keys.theatres, queryFn: () => api<Theatre[]>("/theatres") });
}

export function useTheatreShows(theatreId: number) {
  return useQuery({
    queryKey: keys.theatreShows(theatreId),
    queryFn: () => api<TheatreShows>(`/theatres/${theatreId}/shows`),
    refetchInterval: 30_000,
  });
}

export function useShow(showId: number) {
  return useQuery({
    queryKey: keys.show(showId),
    queryFn: () => api<ShowDetail>(`/shows/${showId}`),
    refetchInterval: SEAT_MAP_POLL_MS,
    refetchOnWindowFocus: true,
  });
}

export function useBooking(bookingId: string) {
  return useQuery({ queryKey: keys.booking(bookingId), queryFn: () => api<Booking>(`/bookings/${bookingId}`) });
}

// ---- Mutations ------------------------------------------------------------------

export interface HoldInput {
  showId: number;
  seatIds: number[];
  name: string;
  phone: string;
}

export function useHoldSeats() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ showId, seatIds, name, phone }: HoldInput) =>
      api<Booking>(`/shows/${showId}/holds`, {
        method: "POST",
        body: { seat_ids: seatIds, customer_name: name, phone },
      }),
    onSuccess: (booking) => client.setQueryData(keys.booking(booking.id), booking),
    // Win or lose, the seat map has changed.
    onSettled: (_data, _error, input) => client.invalidateQueries({ queryKey: keys.show(input.showId) }),
  });
}

/** confirm returns the updated booking; release returns nothing (204). */
function useBookingAction(action: "confirm" | "release") {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) => api<Booking | undefined>(`/bookings/${bookingId}/${action}`, { method: "POST" }),
    onSettled: (_data, _error, bookingId) => {
      client.invalidateQueries({ queryKey: keys.booking(bookingId) });
      client.invalidateQueries({ queryKey: ["shows"] });
      client.invalidateQueries({ queryKey: ["theatres"] });
    },
  });
}

export const useConfirmBooking = () => useBookingAction("confirm");
export const useReleaseHold = () => useBookingAction("release");

export function useBookingsByPhone(phone: string | null) {
  return useQuery({
    queryKey: ["bookings", "by-phone", phone],
    queryFn: () => api<Booking[]>(`/bookings?phone=${encodeURIComponent(phone!)}`),
    enabled: !!phone,
  });
}

export function useCancelBooking() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, phone }: { bookingId: string; phone: string }) =>
      api<Booking>(`/bookings/${bookingId}/cancel`, { method: "POST", body: { phone } }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: ["bookings"] });
      client.invalidateQueries({ queryKey: ["shows"] });
      client.invalidateQueries({ queryKey: ["theatres"] });
    },
  });
}

// ---- Admin ----------------------------------------------------------------------

export function useAdminShows(theatreId: number | null) {
  return useQuery({
    queryKey: ["admin", "shows", theatreId],
    queryFn: () => api<AdminShow[]>(`/admin/shows${theatreId ? `?theatre=${theatreId}` : ""}`),
    refetchInterval: 15_000,
  });
}

export interface NewShow {
  theatreId: number;
  movieTitle: string;
  /** Local IST wall-clock time without offset, e.g. "2026-12-20T18:30"; the API reads it as IST. */
  startsAt: string;
  durationMinutes: number;
}

function invalidateShows(client: ReturnType<typeof useQueryClient>) {
  client.invalidateQueries({ queryKey: ["admin"] });
  client.invalidateQueries({ queryKey: ["theatres"] });
  client.invalidateQueries({ queryKey: ["shows"] });
}

export function useCreateShow() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (show: NewShow) =>
      api<AdminShow>(`/admin/theatres/${show.theatreId}/shows`, {
        method: "POST",
        body: { movie_title: show.movieTitle, starts_at: show.startsAt, duration_minutes: show.durationMinutes },
      }),
    onSuccess: () => invalidateShows(client),
  });
}

export function useDeleteShow() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (showId: number) => api<void>(`/admin/shows/${showId}`, { method: "DELETE" }),
    onSettled: () => invalidateShows(client),
  });
}
