import { useQuery } from "@tanstack/react-query";

import { api } from "./client";
import type { Theatre } from "./types";

export const keys = {
  theatres: ["theatres"] as const,
};

export function useTheatres() {
  return useQuery({ queryKey: keys.theatres, queryFn: () => api<Theatre[]>("/theatres") });
}
