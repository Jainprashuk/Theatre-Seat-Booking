import { useEffect } from "react";

/** Sets the browser tab title, e.g. "Neon Horizon · Seatwise". */
export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · Seatwise` : "Seatwise · Book theatre seats";
  }, [title]);
}
