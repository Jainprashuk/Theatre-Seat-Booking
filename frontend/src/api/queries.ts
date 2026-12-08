import { useQuery } from "@tanstack/react-query";

import { api } from "./client";
import type { ShowDetail, Theatre, TheatreShows } from "./types";

/** How often an open seat map re-checks which seats others have taken. */
export const SEAT_MAP_POLL_MS = 5000;

export const keys = {
  theatres: ["theatres"] as const,
  theatreShows: (theatreId: number) => ["theatres", theatreId, "shows"] as const,
  show: (showId: number) => ["shows", showId] as const,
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
