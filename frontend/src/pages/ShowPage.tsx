import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";

import { useShow } from "../api/queries";
import type { Seat } from "../api/types";
import { SeatLegend, SeatMap } from "../components/SeatMap";
import { ErrorState, Spinner } from "../components/States";
import { useToast } from "../components/Toast";
import { formatDuration, formatLongDay, formatTime } from "../lib/format";

/** Same cap as the API (MAX_SEATS_PER_BOOKING); the server enforces it too. */
export const MAX_SEATS = 10;

export function ShowPage() {
  const showId = Number(useParams().showId);
  const show = useShow(showId);
  const toast = useToast();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const notified = useRef<Set<number>>(new Set());

  // Every poll: if someone else took a seat we had selected, drop it and say so.
  useEffect(() => {
    if (!show.data) return;
    const lost = show.data.seats.filter((s) => selected.has(s.id) && s.status !== "available");
    if (lost.length === 0) return;
    setSelected((current) => {
      const next = new Set(current);
      lost.forEach((s) => next.delete(s.id));
      return next;
    });
    const fresh = lost.filter((s) => !notified.current.has(s.id));
    fresh.forEach((s) => notified.current.add(s.id));
    if (fresh.length) {
      const labels = fresh.map((s) => s.label).join(", ");
      toast(`${labels} ${fresh.length === 1 ? "was" : "were"} just taken by someone else.`, "error");
    }
  }, [show.data, selected, toast]);

  if (show.isPending) return <Spinner label="Loading seats" />;
  if (show.isError) return <ErrorState error={show.error} onRetry={() => show.refetch()} />;

  const data = show.data;
  const closed = data.has_started;
  const selectedSeats = data.seats.filter((s) => selected.has(s.id));

  function toggle(seat: Seat) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(seat.id)) {
        next.delete(seat.id);
      } else if (next.size >= MAX_SEATS) {
        toast(`You can book up to ${MAX_SEATS} seats at a time.`);
        return current;
      } else {
        next.add(seat.id);
      }
      return next;
    });
  }

  return (
    <section className="pb-28">
      <Link to={`/theatres/${data.theatre.id}`} className="text-sm text-stone-400 hover:text-white">
        ← {data.theatre.name} shows
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{data.movie_title}</h1>
          <p className="mt-1 text-stone-400">
            {data.theatre.name}, {data.theatre.city} · {formatLongDay(data.starts_at)} ·{" "}
            <span className="text-stone-200">{formatTime(data.starts_at)}</span> ·{" "}
            {formatDuration(data.duration_minutes)}
          </p>
        </div>
        <p className="text-sm text-stone-400">
          <span className="font-semibold text-emerald-400">{data.available_seats}</span> of {data.total_seats} seats
          free
        </p>
      </div>

      {closed && (
        <p role="alert" className="mt-6 rounded-xl border border-red-900/60 bg-red-950/30 px-4 py-3 text-red-200">
          This show has already started, so booking is closed.
        </p>
      )}

      <div className="mt-8 rounded-3xl border border-stone-800/80 bg-gradient-to-b from-stone-900/80 to-stone-950 px-1 py-8 sm:px-8">
        <SeatMap seats={data.seats} selected={selected} onToggle={toggle} disabled={closed} />
        <div className="mt-8">
          <SeatLegend />
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-stone-500">Seat availability refreshes every few seconds.</p>

      <SelectionBar seats={selectedSeats} onClear={() => setSelected(new Set())} />
    </section>
  );
}

function SelectionBar({ seats, onClear }: { seats: Seat[]; onClear: () => void }) {
  if (seats.length === 0) return null;
  const labels = [...seats].sort((a, b) => a.row.localeCompare(b.row) || a.number - b.number).map((s) => s.label);
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-800 bg-stone-950/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <div className="min-w-0">
          <p className="text-sm text-stone-400">
            {seats.length} {seats.length === 1 ? "seat" : "seats"} selected
          </p>
          <p className="truncate font-semibold">{labels.join(", ")}</p>
        </div>
        <button onClick={onClear} className="shrink-0 text-sm text-stone-400 hover:text-white">
          Clear
        </button>
      </div>
    </div>
  );
}
