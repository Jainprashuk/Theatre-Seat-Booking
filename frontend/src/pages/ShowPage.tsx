import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import { useHoldSeats, useShow } from "../api/queries";
import type { Seat } from "../api/types";
import { DetailsDialog } from "../components/DetailsDialog";
import { SeatLegend, SeatMap } from "../components/SeatMap";
import { ErrorState, Spinner } from "../components/States";
import { useToast } from "../components/Toast";
import { saveCustomer, type Customer } from "../lib/customer";
import { formatDuration, formatLongDay, formatTime } from "../lib/format";
import { useTitle } from "../lib/useTitle";
import { NotFoundPage } from "./NotFoundPage";

/** Same cap as the API (MAX_SEATS_PER_BOOKING); the server enforces it too. */
export const MAX_SEATS = 10;

export function ShowPage() {
  const showId = Number(useParams().showId);
  if (!Number.isInteger(showId) || showId < 1) return <NotFoundPage />;
  return <ShowSeats showId={showId} />;
}

function ShowSeats({ showId }: { showId: number }) {
  const show = useShow(showId);
  useTitle(show.data?.movie_title);
  const toast = useToast();
  const navigate = useNavigate();
  const hold = useHoldSeats();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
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

  function startHold(customer: Customer) {
    saveCustomer(customer);
    setDialogError(null);
    hold.mutate(
      { showId, seatIds: [...selected], ...customer },
      {
        onSuccess: (booking) => {
          setSelected(new Set());
          navigate(`/checkout/${booking.id}`);
        },
        onError: (error) => {
          if (!(error instanceof ApiError)) return setDialogError("Something went wrong. Please try again.");
          if (error.code === "SEATS_UNAVAILABLE") {
            // Someone beat us to some seats: drop only those, keep the rest selected.
            const lostLabels = new Set((error.details.seats as string[] | undefined) ?? []);
            const lost = data.seats.filter((s) => lostLabels.has(s.label));
            lost.forEach((s) => notified.current.add(s.id));
            setSelected((current) => new Set([...current].filter((id) => !lost.some((s) => s.id === id))));
            setDialogOpen(false);
            toast(error.message, "error");
          } else if (error.code === "SHOW_STARTED") {
            setDialogOpen(false);
            toast(error.message, "error");
          } else {
            setDialogError(error.message);
          }
        },
      },
    );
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

      <SelectionBar
        seats={selectedSeats}
        onClear={() => setSelected(new Set())}
        onContinue={() => {
          setDialogError(null);
          setDialogOpen(true);
        }}
      />

      {dialogOpen && selectedSeats.length > 0 && (
        <DetailsDialog
          seatLabels={sortedLabels(selectedSeats)}
          busy={hold.isPending}
          error={dialogError}
          onSubmit={startHold}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </section>
  );
}

const sortedLabels = (seats: Seat[]) =>
  [...seats].sort((a, b) => a.row.localeCompare(b.row) || a.number - b.number).map((s) => s.label);

function SelectionBar({ seats, onClear, onContinue }: { seats: Seat[]; onClear: () => void; onContinue: () => void }) {
  if (seats.length === 0) return null;
  const labels = sortedLabels(seats);
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-800 bg-stone-950/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <div className="min-w-0">
          <p className="text-sm text-stone-400">
            {seats.length} {seats.length === 1 ? "seat" : "seats"} selected
          </p>
          <p className="truncate font-semibold">{labels.join(", ")}</p>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <button onClick={onClear} className="text-sm text-stone-400 hover:text-white">
            Clear
          </button>
          <button
            onClick={onContinue}
            className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-stone-950 shadow-lg shadow-brand-500/20 hover:bg-brand-400"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
